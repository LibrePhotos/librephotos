import { sql } from "drizzle-orm";
import { markNetworkFailure } from "@librephotos/api-client";
import { recentSyncLog, type AppDatabase } from "@librephotos/local-db";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import { createAlbum, deleteAlbum, favoritePhotos, renamePerson } from "@/mutations/actions";
import { BACKOFF_BASE_MS, failOutboxRow, pendingOutboxCount } from "@/mutations/outbox";
import { createDrainWake, OVERDUE_WAKE_MS } from "../drain-wake";
import { resetBootReclaimForTests } from "../jobs/worker";
import { syncAll, syncDueJobs, type SyncAllOptions } from "../orchestrator";
import { drainOutbox, type OutboxExecutor } from "../outbox/replay";
import { FakeSource, emptyStore, personItem, photoItem, refusal, userAlbumItem } from "./fake-source";

type Wire = { online: boolean; refuses?: boolean; sent: string[] };

function executorOver(wire: Wire): OutboxExecutor {
  const send = (kind: string) => async (): Promise<void> => {
    if (!wire.online) throw markNetworkFailure(new TypeError("Network request failed"));
    if (wire.refuses) throw refusal(403, `/${kind}/`, "refused");
    wire.sent.push(kind);
  };
  return {
    favorite: send("favorite"),
    hide: send("hide"),
    trash: send("trash"),
    archive: send("archive"),
    rating: send("rating"),
    caption: send("caption"),
    albumAdd: send("albumAdd"),
    albumRemove: send("albumRemove"),
    albumCreate: async () => {
      await send("albumCreate")();
      return { id: 50 };
    },
    albumRename: send("albumRename"),
    albumDelete: send("albumDelete"),
    albumCover: send("albumCover"),
    personRename: send("personRename"),
    serverAnswers: async () => wire.online,
  };
}

describe("edits that wait for the server", () => {
  let t: TestDb;
  let wire: Wire;
  beforeEach(() => {
    t = createTestDb();
    resetBootReclaimForTests();
    wire = { online: true, sent: [] };
  });
  afterEach(() => t.close());

  const seams = (): SyncAllOptions => {
    const executor = executorOver(wire);
    return {
      yield: () => Promise.resolve(),
      replayOutbox: (ctx, budget) => drainOutbox(ctx.db, executor, { maxRows: budget, log: ctx.log }),
    };
  };

  const albumIds = async (db: AppDatabase) =>
    (await db.all<{ id: number }>(sql`SELECT id FROM user_album ORDER BY id`)).map((r) => r.id);

  const firstOutboxRow = async () => (await t.db.get<{ id: number }>(sql`SELECT id FROM outbox ORDER BY id LIMIT 1`)).id;

  it("does not bring back an album whose deletion could not be sent yet", async () => {
    const store = emptyStore();
    store.user_album = [userAlbumItem(1), userAlbumItem(2)];
    const source = new FakeSource(store);
    await syncAll(t.db, source, seams());

    wire.online = false;
    await deleteAlbum(t.db, { albumId: 1 });
    const result = await syncAll(t.db, source, seams());

    expect(await pendingOutboxCount(t.db)).toBe(1);
    expect(result.integrity?.drifts).toEqual([]);
    expect(await albumIds(t.db)).toEqual([2]);
  });

  it("does not read every album again because one was made offline", async () => {
    const store = emptyStore();
    store.user_album = [userAlbumItem(1)];
    const source = new FakeSource(store);
    await syncAll(t.db, source, seams());
    const pulls = source.calls.user_album ?? 0;

    wire.online = false;
    await createAlbum(t.db, { title: "Made offline", photoIds: [] });
    const result = await syncAll(t.db, source, seams());

    expect(result.integrity?.drifts).toEqual([]);
    expect(source.calls.user_album).toBe(pulls + 1);
    expect(await albumIds(t.db)).toEqual([-1, 1]);
  });

  it("keeps a person's new name when the server changed that person meanwhile", async () => {
    const store = emptyStore();
    store.person = [personItem(1, { name: "Unknown" })];
    const source = new FakeSource(store);
    await syncAll(t.db, source, seams());

    wire.online = false;
    await renamePerson(t.db, { personId: 1, name: "Ada" });
    store.person = [personItem(1, { name: "Unknown", face_count: 9, last_modified: 2000 })];
    await syncAll(t.db, source, seams());

    expect(await t.db.get(sql`SELECT name, face_count FROM person WHERE id = 1`)).toEqual({ name: "Ada", face_count: 9 });
  });

  it("sends an edit made during a long backup before the rest of that backup", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1", { image_hash: "h1" })];
    const source = new FakeSource(store);
    let batches = 0;
    let batchesWhenSent: number | null = null;
    const base = seams();
    const options: SyncAllOptions = {
      ...base,
      skipIntegrity: true,
      backupEnabled: () => Promise.resolve(true),
      hashBatch: async () => {
        batches += 1;
        if (batches === 2) {
          await favoritePhotos(t.db, { imageHashes: ["h1"], favorite: true });
          void syncAll(t.db, source, options);
        }
        if (batchesWhenSent === null && wire.sent.includes("favorite")) batchesWhenSent = batches;
        return { hashed: 1, failed: 0, deferred: 0, more: batches < 20 };
      },
    };
    await syncAll(t.db, source, options);

    expect(batches).toBeGreaterThanOrEqual(20);
    expect(batchesWhenSent).toBe(3);
  });

  it("tries an edit again by itself after the phone was offline, however often that failed", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1", { image_hash: "h1" })];
    const source = new FakeSource(store);
    await syncAll(t.db, source, seams());
    await favoritePhotos(t.db, { imageHashes: ["h1"], favorite: true });
    const row = await firstOutboxRow();
    for (let i = 0; i < 6; i += 1) await failOutboxRow(t.db, row, "offline", { counted: false, unreachable: true, now: 0 });
    await t.db.run(sql`UPDATE outbox SET next_attempt_at = 0 WHERE id = ${row}`);

    wire.online = false;
    const before = Date.now();
    await syncAll(t.db, source, seams());
    const after = Date.now();

    const started: AppDatabase[] = [];
    const timers: { ms: number; fire: () => void }[] = [];
    const wake = createDrainWake((db) => started.push(db), {
      now: () => after,
      setTimeout: (fire, ms) => timers.push({ fire, ms }),
      clearTimeout: () => undefined,
    });
    const dueAt = await wake.arm(t.db);
    expect(dueAt).toBeGreaterThanOrEqual(before + BACKOFF_BASE_MS);
    expect(dueAt).toBeLessThanOrEqual(after + BACKOFF_BASE_MS);
    timers[0]?.fire();
    expect(started).toEqual([t.db]);

    wire.online = true;
    await t.db.run(sql`UPDATE outbox SET next_attempt_at = 0 WHERE true`);
    await t.db.run(sql`UPDATE job_queue SET next_attempt_at = 0 WHERE state = 'pending'`);
    await syncDueJobs(t.db, source, seams());
    expect(wire.sent).toEqual(["favorite"]);
    expect(await pendingOutboxCount(t.db)).toBe(0);
  });

  const wakeNow = async (source: FakeSource) => {
    await t.db.run(sql`UPDATE outbox SET next_attempt_at = 0 WHERE true`);
    await t.db.run(sql`UPDATE job_queue SET next_attempt_at = 0 WHERE state = 'pending'`);
    await syncDueJobs(t.db, source, { ...seams(), reason: "wake" });
  };

  it.each([
    { edit: "a deleted album", table: sql`user_album`, make: () => deleteAlbum(t.db, { albumId: 1 }) },
    { edit: "a person's name", table: sql`person`, make: () => renamePerson(t.db, { personId: 1, name: "Ada" }) },
  ])("shows what the server has again as soon as it refuses $edit", async ({ table, make }) => {
    const store = emptyStore();
    store.user_album = [userAlbumItem(1)];
    store.person = [personItem(1, { name: "Unknown" })];
    const source = new FakeSource(store);
    await syncAll(t.db, source, seams());
    const before = await t.db.all(sql`SELECT * FROM ${table}`);
    wire.online = false;
    await make();
    await syncAll(t.db, source, seams());
    expect(await t.db.all(sql`SELECT * FROM ${table}`)).not.toEqual(before);

    wire.online = true;
    wire.refuses = true;
    await wakeNow(source);

    expect(await pendingOutboxCount(t.db)).toBe(0);
    expect(await t.db.all(sql`SELECT * FROM ${table}`)).toEqual(before);
  });

  it("writes one log row for a whole outage, however many tries it takes", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1", { image_hash: "h1" })];
    const source = new FakeSource(store);
    await syncAll(t.db, source, seams());
    wire.online = false;
    await favoritePhotos(t.db, { imageHashes: ["h1"], favorite: true });
    await syncAll(t.db, source, seams());
    const rows = (await recentSyncLog(t.db, 500)).length;

    for (let i = 0; i < 20; i += 1) await wakeNow(source);

    const logged = await recentSyncLog(t.db, 500);
    expect(logged.filter((entry) => entry.message?.startsWith("retry: "))).toHaveLength(1);
    expect(logged).toHaveLength(rows);

    wire.online = true;
    await wakeNow(source);
    expect((await recentSyncLog(t.db, 500)).length).toBeGreaterThan(rows);
    expect(wire.sent).toEqual(["favorite"]);
  });

  it("starts soon when a job became due between the end of the run and arming the wake", async () => {
    await t.db.run(
      sql`INSERT INTO job_queue (kind, dedupe_key, state, priority, attempts, next_attempt_at, created_at)
          VALUES ('outbox_replay', 'outbox_replay@900', 'pending', 10, 0, 900, 0)`
    );
    const waits: number[] = [];
    const wake = createDrainWake(() => undefined, {
      now: () => 1_000,
      setTimeout: (_fire, ms) => waits.push(ms),
      clearTimeout: () => undefined,
    });

    expect(await wake.arm(t.db)).toBeNull();
    expect(await wake.arm(t.db, { overdue: true })).toBe(1_000 + OVERDUE_WAKE_MS);
    expect(waits).toEqual([OVERDUE_WAKE_MS]);
  });
});
