import Database from "better-sqlite3";
import { sql } from "drizzle-orm";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createBetterSqliteExecutor } from "../better-sqlite3";
import { trackChanges, writtenTables } from "../change-hub";
import { createDatabase, runWrite } from "../database";
import { createSerialQueue, type SqlExecutor } from "../executor";
import { MIGRATIONS, MIGRATIONS_TABLE, runMigrations, wipeAndRebuild } from "../migrate";
import { localAsset } from "../schema";
import { buildMigrations, render } from "../../scripts/build-migrations.mjs";
import { createTestDb } from "../testing";
import { remotePhoto, seedRemotePhotos } from "../fixtures";

const here = dirname(fileURLToPath(import.meta.url));

describe("AppDatabase over an executor", () => {
  it("returns raw SQL rows as objects and builder rows mapped onto fields", async () => {
    const t = createTestDb();
    try {
      await t.db.run(sql`INSERT INTO local_asset (id, name, width) VALUES ('a', 'one.jpg', 10), ('b', 'two.jpg', 20)`);
      expect(await t.db.all<{ id: string; w: number }>(sql`SELECT id, width AS w FROM local_asset ORDER BY id`)).toEqual([
        { id: "a", w: 10 },
        { id: "b", w: 20 },
      ]);
      expect(await t.db.get<{ id: string }>(sql`SELECT id FROM local_asset WHERE id = 'b'`)).toEqual({ id: "b" });
      expect(await t.db.get(sql`SELECT id FROM local_asset WHERE id = 'zzz'`)).toBeUndefined();
      expect(await t.db.values(sql`SELECT id, width FROM local_asset ORDER BY id`)).toEqual([
        ["a", 10],
        ["b", 20],
      ]);
      const built = await t.db.select({ id: localAsset.id, name: localAsset.name }).from(localAsset).orderBy(localAsset.id);
      expect(built).toEqual([
        { id: "a", name: "one.jpg" },
        { id: "b", name: "two.jpg" },
      ]);
    } finally {
      t.close();
    }
  });

  it("reports changes of a write", async () => {
    const t = createTestDb();
    try {
      await seedRemotePhotos(t.db, [remotePhoto({ id: "a" }), remotePhoto({ id: "b" })]);
      expect((await runWrite(t.db, sql`UPDATE remote_photo SET rating = 5`)).changes).toBe(2);
    } finally {
      t.close();
    }
  });

  it("runs a batch atomically and maps every item", async () => {
    const t = createTestDb();
    try {
      const [, rows, one] = await t.db.batch([
        t.db.run(sql`INSERT INTO app_meta (key, value) VALUES ('k', 'v')`),
        t.db.all<{ key: string }>(sql`SELECT key FROM app_meta`),
        t.db.get<{ value: string }>(sql`SELECT value FROM app_meta WHERE key = 'k'`),
      ]);
      expect(rows).toEqual([{ key: "k" }]);
      expect(one).toEqual({ value: "v" });

      await expect(
        t.db.batch([
          t.db.run(sql`INSERT INTO app_meta (key, value) VALUES ('k2', 'v2')`),
          t.db.run(sql`INSERT INTO no_such_table (x) VALUES (1)`),
        ])
      ).rejects.toThrow();
      expect(await t.db.get(sql`SELECT key FROM app_meta WHERE key = 'k2'`)).toBeUndefined();
    } finally {
      t.close();
    }
  });

  it("refuses interactive transactions", async () => {
    const t = createTestDb();
    try {
      await expect(t.db.transaction(async () => undefined)).rejects.toThrow(/db\.batch/);
    } finally {
      t.close();
    }
  });

  it("binds booleans as 0/1", async () => {
    const t = createTestDb();
    try {
      expect(await t.db.get<{ v: number }>(sql`SELECT ${true} AS v`)).toEqual({ v: 1 });
    } finally {
      t.close();
    }
  });
});

describe("serial queue", () => {
  it("runs tasks one at a time in call order, a failure not stopping the rest", async () => {
    const serial = createSerialQueue();
    const log: string[] = [];
    const slow = serial(async () => {
      log.push("a:start");
      await new Promise((r) => setTimeout(r, 5));
      log.push("a:end");
    });
    const failing = serial(() => Promise.reject(new Error("boom")));
    const fast = serial(async () => {
      log.push("c");
    });
    await slow;
    await expect(failing).rejects.toThrow("boom");
    await fast;
    expect(log).toEqual(["a:start", "a:end", "c"]);
  });
});

describe("migrations", () => {
  it("migrations.json is what the SQL files say", () => {
    const onDisk = readFileSync(join(here, "..", "..", "migrations", "migrations.json"), "utf8").replace(/\r\n/g, "\n");
    expect(onDisk).toBe(render(buildMigrations()));
  });

  it("applies every migration once and records it", async () => {
    const sqlite = new Database(":memory:");
    try {
      const executor = createBetterSqliteExecutor(sqlite);
      const first = await runMigrations(executor, { now: 42 });
      expect(first).toEqual({ applied: MIGRATIONS.map((m) => m.tag), wiped: false });
      expect(sqlite.prepare(`SELECT tag, applied_at FROM ${MIGRATIONS_TABLE} ORDER BY tag`).all()).toEqual(
        MIGRATIONS.map((m) => ({ tag: m.tag, applied_at: 42 }))
      );
      expect(await runMigrations(executor)).toEqual({ applied: [], wiped: false });
    } finally {
      sqlite.close();
    }
  });

  it("wipes and rebuilds a database it cannot migrate, keeping outbox and upload_queue", async () => {
    const sqlite = new Database(":memory:");
    try {
      sqlite.exec(`CREATE TABLE remote_photo (id TEXT PRIMARY KEY, stale INTEGER)`);
      sqlite.exec(`INSERT INTO remote_photo VALUES ('old', 1)`);
      sqlite.exec(`CREATE TABLE outbox (id INTEGER PRIMARY KEY AUTOINCREMENT, created_at INTEGER NOT NULL,
                   kind TEXT NOT NULL, payload TEXT, state TEXT NOT NULL DEFAULT 'pending', gone_column TEXT)`);
      sqlite.exec(`INSERT INTO outbox (created_at, kind, payload, gone_column) VALUES (1, 'favorite', '{}', 'x')`);
      sqlite.exec(`CREATE TABLE __drizzle_migrations (id INTEGER, hash TEXT)`);
      const executor = createBetterSqliteExecutor(sqlite);
      let reported: unknown = null;
      const result = await runMigrations(executor, { onWipe: (e) => (reported = e) });
      expect(result.wiped).toBe(true);
      expect(reported).toBeInstanceOf(Error);
      expect(sqlite.prepare("SELECT COUNT(*) AS c FROM remote_photo").get()).toEqual({ c: 0 });
      expect(sqlite.prepare("SELECT kind, payload, attempts FROM outbox").all()).toEqual([
        { kind: "favorite", payload: "{}", attempts: 0 },
      ]);
      expect(sqlite.prepare("SELECT name FROM sqlite_master WHERE name = '__drizzle_migrations'").get()).toBeUndefined();
      expect(sqlite.prepare("SELECT COUNT(*) AS c FROM local_asset_fts").get()).toEqual({ c: 0 });
      expect(await runMigrations(executor)).toEqual({ applied: [], wiped: false });
    } finally {
      sqlite.close();
    }
  });
});

describe("migrations at boot", () => {
  async function oneMigrationBehind(): Promise<{ sqlite: Database.Database; executor: SqlExecutor }> {
    const sqlite = new Database(":memory:");
    const executor = createBetterSqliteExecutor(sqlite);
    await runMigrations(executor, { migrations: MIGRATIONS.slice(0, -1) });
    sqlite.exec(`INSERT INTO remote_photo_detail (photo_id, payload, fetched_at) VALUES ('p1', '{}', 1)`);
    sqlite.exec(`INSERT INTO outbox (created_at, kind, payload, state, attempts) VALUES (1, 'favorite', '{}', 'pending', 0)`);
    return { sqlite, executor };
  }

  it("lets two callers on one executor share one run instead of wiping a healthy database", async () => {
    const { sqlite, executor } = await oneMigrationBehind();
    try {
      const wipes: unknown[] = [];
      const results = await Promise.all([
        runMigrations(executor, { onWipe: (e) => wipes.push(e) }),
        runMigrations(executor, { onWipe: (e) => wipes.push(e) }),
      ]);
      expect(results.map((r) => r.wiped)).toEqual([false, false]);
      expect(wipes).toEqual([]);
      expect(sqlite.prepare("SELECT COUNT(*) AS c FROM remote_photo_detail").get()).toEqual({ c: 1 });
    } finally {
      sqlite.close();
    }
  });

  it("does not wipe when another connection applied the same migration first", async () => {
    const { sqlite, executor } = await oneMigrationBehind();
    try {
      const last = MIGRATIONS[MIGRATIONS.length - 1];
      const racing: SqlExecutor = {
        exec: (text, params, method) => executor.exec(text, params, method),
        batch: async (statements) => {
          if (last && statements.some((s) => s.params.includes(last.tag))) {
            await executor.batch(statements);
            throw new Error("table already exists");
          }
          return executor.batch(statements);
        },
      };
      const result = await runMigrations(racing);
      expect(result).toEqual({ applied: [], wiped: false });
      expect(sqlite.prepare("SELECT COUNT(*) AS c FROM remote_photo_detail").get()).toEqual({ c: 1 });
    } finally {
      sqlite.close();
    }
  });

  it("restores the outbox in the rebuild's own batch, so a kill cannot lose it", async () => {
    const { sqlite, executor } = await oneMigrationBehind();
    try {
      let batches = 0;
      const killedAfterOneBatch: SqlExecutor = {
        exec: (text, params, method) => executor.exec(text, params, method),
        batch: (statements) => {
          batches += 1;
          return batches === 1 ? executor.batch(statements) : Promise.reject(new Error("process killed"));
        },
      };
      await wipeAndRebuild(killedAfterOneBatch).catch(() => undefined);
      expect(batches).toBe(1);
      expect(sqlite.prepare("SELECT kind, payload FROM outbox").all()).toEqual([{ kind: "favorite", payload: "{}" }]);
    } finally {
      sqlite.close();
    }
  });
});

describe("0011 exposure columns", () => {
  it("re-reads the metadata of read photos with a camera or lens and of videos without a position, keeping their hash", async () => {
    const sqlite = new Database(":memory:");
    try {
      const executor = createBetterSqliteExecutor(sqlite);
      const upTo = MIGRATIONS.findIndex((m) => m.tag === "0011_local_asset_exposure");
      await runMigrations(executor, { migrations: MIGRATIONS.slice(0, upTo) });
      const insert = sqlite.prepare(
        "INSERT INTO local_asset (id, uri, type, hash, meta_state, camera, lens, latitude, longitude) VALUES (?, ?, ?, 'h', ?, ?, ?, ?, ?)"
      );
      insert.run("camera", "/a.jpg", "image", "done", "Canon EOS R5", null, null, null);
      insert.run("lens", "/b.jpg", null, "done", null, "XF23mm", null, null);
      insert.run("raw", "/c.cr3", "raw", "done", "Canon EOS R5", null, null, null);
      insert.run("plain", "/d.png", "image", "done", null, null, null, null);
      insert.run("video", "/e.mp4", "video", "done", "iPhone 15", null, null, null);
      insert.run("placed", "/g.mov", "video", "done", null, null, 48.85, 2.29);
      insert.run("failed", "/f.jpg", "image", "failed", "Canon EOS R5", null, null, null);
      insert.run("device", null, "image", "done", "Canon EOS R5", null, null, null);
      await runMigrations(executor);
      expect(sqlite.prepare("SELECT id, meta_state, hash, iso, shutter_seconds FROM local_asset ORDER BY id").all()).toEqual([
        { id: "camera", meta_state: "pending", hash: "h", iso: null, shutter_seconds: null },
        { id: "device", meta_state: "done", hash: "h", iso: null, shutter_seconds: null },
        { id: "failed", meta_state: "failed", hash: "h", iso: null, shutter_seconds: null },
        { id: "lens", meta_state: "pending", hash: "h", iso: null, shutter_seconds: null },
        { id: "placed", meta_state: "done", hash: "h", iso: null, shutter_seconds: null },
        { id: "plain", meta_state: "done", hash: "h", iso: null, shutter_seconds: null },
        { id: "raw", meta_state: "pending", hash: "h", iso: null, shutter_seconds: null },
        { id: "video", meta_state: "pending", hash: "h", iso: null, shutter_seconds: null },
      ]);
    } finally {
      sqlite.close();
    }
  });
});

describe("change tracking", () => {
  it("names the tables a statement writes", () => {
    expect(writtenTables("SELECT * FROM remote_photo")).toEqual([]);
    expect(writtenTables("INSERT INTO `remote_photo` (id) VALUES (?)")).toEqual(["remote_photo"]);
    expect(writtenTables("insert or ignore into user_album_photo (a) values (1)")).toEqual(["user_album_photo"]);
    expect(writtenTables("UPDATE upload_queue SET state = 'x' WHERE asset_id = (SELECT id FROM local_asset)")).toEqual([
      "upload_queue",
    ]);
    expect(writtenTables("DELETE FROM sync_log WHERE id <= 3")).toEqual(["sync_log"]);
    expect(writtenTables("CREATE TABLE x (a)")).toBeNull();
  });

  it("reports each written table once per statement, batches included", async () => {
    const sqlite = new Database(":memory:");
    try {
      sqlite.exec("CREATE TABLE a (x); CREATE TABLE b (x)");
      const tracked = trackChanges(createBetterSqliteExecutor(sqlite));
      const seen: (string | undefined)[] = [];
      const stop = tracked.subscribe((table) => seen.push(table));
      const db = createDatabase(tracked.executor);
      await db.run(sql`INSERT INTO a VALUES (1), (2), (3)`);
      await db.all(sql`SELECT * FROM a`);
      await db.batch([db.run(sql`INSERT INTO b VALUES (1)`), db.run(sql`DELETE FROM a`)]);
      stop();
      await db.run(sql`INSERT INTO a VALUES (4)`);
      expect(seen).toEqual(["a", "b", "a"]);
    } finally {
      sqlite.close();
    }
  });
});

describe("0017 duplicates and stacks", () => {
  it("keeps the MD5 of hashed files and re-reads only photos of cameras with burst maker notes", async () => {
    const sqlite = new Database(":memory:");
    try {
      const executor = createBetterSqliteExecutor(sqlite);
      const upTo = MIGRATIONS.findIndex((m) => m.tag === "0017_duplicates_stacks");
      await runMigrations(executor, { migrations: MIGRATIONS.slice(0, upTo) });
      const insert = sqlite.prepare("INSERT INTO local_asset (id, uri, type, hash, meta_state, camera_make) VALUES (?, ?, ?, ?, ?, ?)");
      const md5 = "0123456789abcdef0123456789abcdef";
      insert.run("canon", "/a.jpg", "image", `${md5}12`, "done", "Canon");
      insert.run("fuji", "/f.raf", "raw", null, "done", "FUJIFILM");
      insert.run("sony", "/s.arw", "raw", null, "done", "SONY");
      insert.run("phone", "/b.jpg", "image", null, "done", "Apple");
      insert.run("video", "/c.mp4", "video", `${md5}x`, "done", "Panasonic");
      insert.run("device", null, "image", `${md5}12`, "done", "Canon");
      await runMigrations(executor);
      expect(sqlite.prepare("SELECT id, md5, meta_state, phash FROM local_asset ORDER BY id").all()).toEqual([
        { id: "canon", md5, meta_state: "pending", phash: null },
        { id: "device", md5: null, meta_state: "done", phash: null },
        { id: "fuji", md5: null, meta_state: "pending", phash: null },
        { id: "phone", md5: null, meta_state: "done", phash: null },
        { id: "sony", md5: null, meta_state: "pending", phash: null },
        { id: "video", md5: null, meta_state: "done", phash: null },
      ]);
    } finally {
      sqlite.close();
    }
  });
});
