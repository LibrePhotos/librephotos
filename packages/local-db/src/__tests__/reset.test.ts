import { sql } from "drizzle-orm";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createDatabase } from "../database";
import type { SqlExecutor, SqlValue } from "../executor";
import { createTestDb, rawCount, type TestDb } from "../testing";
import { insertLocalAlbum, insertLocalAsset, remotePhoto, seedRemotePhotos } from "../fixtures";
import {
  clearEntity,
  clearMirror,
  localDataAccount,
  logoutPending,
  markLogoutPending,
  recordSeenSql,
  scheduleReseed,
  sweepUnseen,
  wipeLocalData,
} from "../reset";
import { runBatch } from "../batch";
import { getMeta, setMeta } from "../queries/app-meta";
import { wipeAndRebuild } from "../migrate";

describe("wipeLocalData for an account change", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await seedRemotePhotos(t.db, [remotePhoto({ id: "pA", imageHash: "privateA" })]);
    await insertLocalAsset(t.db, { id: "dev1", hash: "m11" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["dev1"] });
    await t.db.run(
      sql`INSERT INTO upload_queue (asset_id, state, progress, attempts, enqueued_at, server_photo_id)
          VALUES ('dev1', 'done', 1, 0, 1, 'pA')`
    );
    await t.db.run(sql`INSERT INTO outbox (created_at, kind, payload) VALUES (1, 'favorite', '{}')`);
    await setMeta(t.db, "account", "1@https://a.example");
  });
  afterEach(() => t.close());

  it("drops the old account's mirror, outbox, upload queue and user-suffixed hashes", async () => {
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM upload_queue")).toBe(1);
    await wipeLocalData(t.db);

    for (const table of ["remote_photo", "outbox", "upload_queue", "local_asset", "local_album", "app_meta"]) {
      expect(rawCount(t, `SELECT COUNT(*) AS c FROM ${table}`)).toBe(0);
    }
    expect(await localDataAccount(t.db)).toBeNull();
  });

  it("leaves out search indexes by the end of their name only", async () => {
    t.sqlite.exec("CREATE TABLE gifts (id INTEGER); INSERT INTO gifts VALUES (1)");
    await wipeLocalData(t.db);
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM gifts")).toBe(0);
  });

  it("ends a pending logout with the wipe", async () => {
    await markLogoutPending(t.db);
    expect(await logoutPending(t.db)).toBe(true);

    await wipeLocalData(t.db);

    expect(await logoutPending(t.db)).toBe(false);
  });

  it("keeps the logout pending in the same batch when an earlier logout step failed", async () => {
    await markLogoutPending(t.db);

    await wipeLocalData(t.db, { keepLogoutPending: true });

    expect(await logoutPending(t.db)).toBe(true);
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM outbox")).toBe(0);
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM app_meta")).toBe(1);
  });

  it("records the new account in the same batch", async () => {
    await wipeLocalData(t.db, { account: "2@https://b.example", now: 5 });

    expect(await localDataAccount(t.db)).toBe("2@https://b.example");
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM app_meta")).toBe(1);
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM upload_queue")).toBe(0);
  });

  it("keeps the account record and a pending logout through a rebuild after a failed migration", async () => {
    await markLogoutPending(t.db, 7);
    await setMeta(t.db, "last_integrity", "x");

    await wipeAndRebuild(t.executor);

    expect(await localDataAccount(t.db)).toBe("1@https://a.example");
    expect(await logoutPending(t.db)).toBe(true);
    expect(await getMeta(t.db, "last_integrity")).toBeNull();
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM outbox")).toBe(1);
  });
});

describe("table-wide deletes reach the update hook", () => {
  const here = dirname(fileURLToPath(import.meta.url));

  function statementsOf(t: TestDb): { executor: SqlExecutor; deletes: { text: string; params: SqlValue[] }[] } {
    const deletes: { text: string; params: SqlValue[] }[] = [];
    const note = (text: string, params: SqlValue[]) => {
      if (/^\s*DELETE FROM/i.test(text)) deletes.push({ text, params });
    };
    return {
      deletes,
      executor: {
        exec: (text, params, method) => {
          note(text, params);
          return t.executor.exec(text, params, method);
        },
        batch: (statements) => {
          statements.forEach((s) => note(s.sql, s.params));
          return t.executor.batch(statements);
        },
      },
    };
  }

  it("never lets SQLite take the truncate shortcut, which skips the update hook", async () => {
    const t = createTestDb();
    try {
      const { executor, deletes } = statementsOf(t);
      const db = createDatabase(executor);
      await clearMirror(db);
      await clearEntity(db, "photo");
      await wipeLocalData(db);
      expect(deletes.length).toBeGreaterThan(10);
      for (const { text, params } of deletes) {
        const opcodes = t.sqlite
          .prepare(`EXPLAIN ${text}`)
          .all(...params)
          .map((row) => (typeof row === "object" && row !== null && "opcode" in row ? row.opcode : null));
        expect({ text, truncates: opcodes.includes("Clear") }).toEqual({ text, truncates: false });
      }
    } finally {
      t.close();
    }
  });

  it("writes no table-wide DELETE without a WHERE anywhere in the package", () => {
    const src = join(here, "..");
    const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter(
      (f) => f.endsWith(".ts") && !f.includes("__tests__")
    );
    const bare: string[] = [];
    for (const file of files) {
      const text = readFileSync(join(src, file), "utf8");
      for (const match of text.matchAll(/DELETE FROM\s+[^\s`]+([^`]*)`/g)) {
        if (!/WHERE/i.test(match[1] ?? "")) bare.push(`${file}: ${match[0]}`);
      }
    }
    expect(bare).toEqual([]);
  });
});

describe("the sweep of an integrity reseed", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    for (const id of [5, 6, -1]) {
      await t.db.run(sql`INSERT INTO user_album (id, title, photo_count) VALUES (${id}, 'a', 1)`);
      await t.db.run(sql`INSERT INTO user_album_photo (album_id, photo_id, ordering) VALUES (${id}, 'p1', 0)`);
    }
    await t.db.run(sql`INSERT INTO sync_state (entity, cursor_id, status) VALUES ('user_album', 'c', 'done')`);
  });
  afterEach(() => t.close());

  it("removes the rows the reseed did not see and keeps albums made offline", async () => {
    await scheduleReseed(t.db, "user_album");
    await runBatch(t.db, recordSeenSql("user_album", [5]));
    await sweepUnseen(t.db, "user_album");

    expect(rawCount(t, "SELECT COUNT(*) AS c FROM user_album WHERE id IN (5, -1)")).toBe(2);
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM user_album")).toBe(2);
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM user_album_photo WHERE album_id = 6")).toBe(0);
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM sync_seen")).toBe(0);
  });

  it("deletes nothing at the end of an ordinary pass", async () => {
    await runBatch(t.db, recordSeenSql("user_album", [5]));
    await sweepUnseen(t.db, "user_album");

    expect(rawCount(t, "SELECT COUNT(*) AS c FROM user_album")).toBe(3);
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM sync_seen")).toBe(0);
  });
});
