/**
 * @jest-environment node
 */
import { sql } from "drizzle-orm";
import { createApiClient, type SyncPhotosResponse } from "@librephotos/api-client";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import {
  getMetaNumber,
  getSyncState,
  setMetaNumber,
  META_FAVORITE_MIN_RATING,
  recentSyncLog,
  type AppDatabase,
} from "@librephotos/local-db";
import { limited, REQUEST_LIMIT_MS, runClient } from "@/lib/requests";
import { favoritePhotos, ratePhoto, trashPhotos } from "@/mutations/actions";
import { pendingOutboxCount } from "@/mutations/outbox";
import { drainOutbox, type OutboxExecutor } from "../outbox/replay";
import { resetBootReclaimForTests } from "../jobs/worker";
import { isSyncing, stopSync, syncAll, needsInitialSeed, repairSync } from "../orchestrator";
import { createApiSyncSource, type SyncPullParams } from "../remote/source";
import { createThrottle } from "../throttle";
import { FakeSource, emptyStore, keysetPage, personItem, photoItem } from "./fake-source";

class GatedSource extends FakeSource {
  gate: Promise<void> | null = null;

  override async photos(p: SyncPullParams): Promise<SyncPhotosResponse> {
    this.calls.photo = (this.calls.photo ?? 0) + 1;
    const page = keysetPage(this.store.photo, p);
    if (this.gate) {
      const gate = this.gate;
      this.gate = null;
      await gate;
    }
    return page;
  }
}

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i += 1) await new Promise<void>((r) => setTimeout(r, 0));
}

function favoriteServer(server: Map<string, boolean>): OutboxExecutor & { sent: boolean[] } {
  const sent: boolean[] = [];
  const nothing = async (): Promise<void> => undefined;
  return {
    sent,
    favorite: async (p) => {
      sent.push(p.favorite);
      for (const h of p.imageHashes) server.set(h, p.favorite);
    },
    hide: nothing,
    trash: nothing,
    archive: nothing,
    rating: nothing,
    caption: nothing,
    albumAdd: nothing,
    albumRemove: nothing,
    albumCreate: async () => ({ id: 1 }),
    albumRename: nothing,
    albumDelete: nothing,
    albumCover: nothing,
    personRename: nothing,
    serverAnswers: async () => true,
  };
}

async function favoriteOf(db: AppDatabase, hash: string): Promise<number> {
  return (await db.get<{ f: number }>(sql`SELECT is_favorite AS f FROM remote_photo WHERE image_hash = ${hash}`)).f;
}

async function photoCount(t: TestDb): Promise<number> {
  return (await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM remote_photo`)).c;
}

describe("orchestrator", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("needsInitialSeed is true until the photo entity completes", async () => {
    expect(await needsInitialSeed(t.db)).toBe(true);
    const store = emptyStore();
    store.photo = [photoItem("p1")];
    await syncAll(t.db, new FakeSource(store));
    expect(await needsInitialSeed(t.db)).toBe(false);
  });

  it("runs the full pull and reports applied counts", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1"), photoItem("p2")];
    const res = await syncAll(t.db, new FakeSource(store));
    expect(res.applied).toBe(2);
    expect(await photoCount(t)).toBe(2);
    expect(res.integrity?.ok).toBe(true);
  });

  it("is single-flight: concurrent calls share one in-flight run", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1")];
    const source = new FakeSource(store);
    const p1 = syncAll(t.db, source);
    const p2 = syncAll(t.db, source);
    expect(p1).toBe(p2); // same promise — no second run started
    await Promise.all([p1, p2]);
    expect(source.calls.photo).toBe(1);
  });

  it("reseeds when favorite_min_rating changes", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1", { rating: 4 })];
    const source = new FakeSource(store);

    // First run stores the current threshold; no reseed.
    const r1 = await syncAll(t.db, source, { getFavoriteMinRating: async () => 3 });
    expect(r1.reseeded).toBe(false);
    expect(await getMetaNumber(t.db, META_FAVORITE_MIN_RATING)).toBe(3);

    await ratePhoto(t.db, { imageHash: "hash-p1", rating: 3 });
    expect(await favoriteOf(t.db, "hash-p1")).toBe(1);

    // Threshold changes → reseed.
    const r2 = await syncAll(t.db, source, { getFavoriteMinRating: async () => 5 });
    expect(r2.reseeded).toBe(true);
    expect(await getMetaNumber(t.db, META_FAVORITE_MIN_RATING)).toBe(5);
    expect(await t.db.get(sql`SELECT rating, is_favorite FROM remote_photo WHERE id = 'p1'`)).toEqual({
      rating: 3,
      is_favorite: 0,
    });
    expect((await recentSyncLog(t.db)).some((l) => l.op === "reseed")).toBe(true);
  });

  it("detects integrity drift and re-seeds the drifted entity in the same run", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1")];
    // Server claims 99 photos but the mirror only has 1 → drift.
    const source = new FakeSource(store, { counts: { photos: 99 } });
    const res = await syncAll(t.db, source);

    expect(res.integrity?.ok).toBe(false);
    expect(res.integrity?.drifts.some((d) => d.entity === "photo")).toBe(true);
    expect((await recentSyncLog(t.db)).some((l) => l.op === "integrity" && l.level === "error")).toBe(true);

    // Drift clears the cursor AND enqueues a fresh `remote_delta` for the
    // entity, so the repair happens now rather than "next time something runs".
    // Under the old sequential driver the reseed was merely *scheduled* and the
    // mirror stayed wrong until some later sync happened to fire — the same
    // "progress deferred indefinitely" failure the job queue exists to end.
    expect(source.calls.photo).toBe(2);
    expect((await getSyncState(t.db, "photo"))?.status).toBe("done");
  });

  it("replays an edit made while the drain runs before that drain ends, and the pull does not undo it", async () => {
    await setMetaNumber(t.db, META_FAVORITE_MIN_RATING, 4);
    const store = emptyStore();
    store.photo = [photoItem("p1", { image_hash: "h1", last_modified: 1000 })];
    const source = new GatedSource(store);
    const server = new Map<string, boolean>([["h1", false]]);
    const exec = favoriteServer(server);
    const replayOutbox = (ctx: { db: AppDatabase }, budget: number) => drainOutbox(ctx.db, exec, { maxRows: budget });
    await syncAll(t.db, source, { replayOutbox, skipIntegrity: true });

    store.photo = [photoItem("p1", { image_hash: "h1", last_modified: 3000, search_location: "Berlin" })];
    const gate = deferred();
    source.gate = gate.promise;
    const first = syncAll(t.db, source, { replayOutbox, skipIntegrity: true });
    await settle();

    await favoritePhotos(t.db, { imageHashes: ["h1"], favorite: true });
    const second = syncAll(t.db, source, { replayOutbox, skipIntegrity: true });
    expect(second).toBe(first);

    gate.resolve();
    await first;

    expect(exec.sent).toEqual([true]);
    expect(server.get("h1")).toBe(true);
    expect(await favoriteOf(t.db, "h1")).toBe(1);
    expect(await pendingOutboxCount(t.db)).toBe(0);
  });

  it("keeps a request made during a run that stops on its job budget for the next run", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1")];
    const source = new FakeSource(store);
    let asked = false;
    const first = syncAll(t.db, source, {
      skipIntegrity: true,
      maxJobs: 1,
      yield: () => {
        if (!asked) {
          asked = true;
          expect(syncAll(t.db, source, { skipIntegrity: true })).toBe(first);
        }
        return Promise.resolve();
      },
    });
    const result = await first;

    expect(result.jobs.stoppedReason).toBe("budget");
    expect(
      (await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM job_queue WHERE kind = 'outbox_replay' AND state = 'pending'`)).c
    ).toBe(1);
  });

  it("removes the rows the server no longer has when integrity drift reseeds an entity", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1"), photoItem("p2")];
    const source = new FakeSource(store);
    await syncAll(t.db, source);
    expect(await photoCount(t)).toBe(2);

    store.photo = [photoItem("p1")];
    const r1 = await syncAll(t.db, source);
    expect(r1.integrity?.drifts.map((d) => d.entity)).toEqual(["photo"]);
    expect(await photoCount(t)).toBe(1);

    const r2 = await syncAll(t.db, source);
    expect(r2.integrity?.ok).toBe(true);
    expect(await photoCount(t)).toBe(1);
  });

  it("repairs the mirror in full when Repair sync is asked for during a running sync", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1")];
    store.person = [personItem(1)];
    const source = new GatedSource(store);
    await syncAll(t.db, source, { skipIntegrity: true });

    const gate = deferred();
    source.gate = gate.promise;
    const running = syncAll(t.db, source, { skipIntegrity: true });
    await settle();
    const repaired = repairSync(t.db, source, { skipIntegrity: true });
    await settle();
    gate.resolve();
    await expect(running).rejects.toThrow("sync aborted");
    await repaired;

    expect((await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM person`)).c).toBe(1);
    expect((await getSyncState(t.db, "person"))?.status).toBe("done");
  });

  it("repairSync wipes the mirror and re-seeds", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1"), photoItem("p2")];
    const source = new FakeSource(store);
    await syncAll(t.db, source);
    expect(await photoCount(t)).toBe(2);

    await trashPhotos(t.db, { imageHashes: ["hash-p1"], deleted: true });
    store.photo = [photoItem("p1")]; // server now has fewer
    const res = await repairSync(t.db, source);
    expect(res.reason).toBe("manual");
    expect(await photoCount(t)).toBe(1);
    expect(await t.db.get(sql`SELECT in_trashcan FROM remote_photo WHERE id = 'p1'`)).toEqual({ in_trashcan: 1 });
  });
});

describe("foreground throttle", () => {
  it("blocks a second run inside the throttle window and allows it after", async () => {
    const throttle = createThrottle(60_000);
    expect(throttle.tryRun(1_000)).toBe(true); // first run
    expect(throttle.tryRun(30_000)).toBe(false); // 29s later — throttled
    expect(throttle.tryRun(61_001)).toBe(true); // >60s after first — allowed
  });
});

describe("a request that is never answered", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
    resetBootReclaimForTests();
  });
  afterEach(() => {
    jest.restoreAllMocks();
    t.close();
  });

  function silentServer() {
    const state = { silent: true, asked: 0 };
    const client = createApiClient({
      baseUrl: "https://a.example",
      tokens: { getAccessToken: () => null, getRefreshToken: () => null, setAccessToken: () => {}, clearTokens: () => {} },
      fetch: () => {
        state.asked += 1;
        if (state.silent) return new Promise<Response>(() => undefined);
        return Promise.resolve(new Response("{}", { status: 500 }));
      },
    });
    return { state, source: (signal: AbortSignal) => createApiSyncSource(runClient(client, signal)) };
  }

  it("does not keep a logout or a sign-in waiting", async () => {
    const { state, source } = silentServer();
    const run = syncAll(t.db, source, { skipIntegrity: true });
    run.catch(() => undefined);
    await settle();
    expect(state.asked).toBe(1);

    await stopSync();

    await expect(run).rejects.toThrow();
    expect(isSyncing()).toBe(false);
  });

  it("does not keep the next sync waiting once it is over its limit, also where no timer fires", async () => {
    const { state, source } = silentServer();
    const run = syncAll(t.db, source, { skipIntegrity: true });
    run.catch(() => undefined);
    await settle();
    state.silent = false;

    const started = Date.now();
    jest.spyOn(Date, "now").mockImplementation(() => started + REQUEST_LIMIT_MS);
    await syncAll(t.db, source, { skipIntegrity: true });

    expect(state.asked).toBeGreaterThan(1);
    expect(isSyncing()).toBe(false);
  });

  it("puts the edit it was sending back in line without a wait", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p1", imageHash: "hA" })]);
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    const server = favoriteServer(new Map());
    const stopped = new AbortController();
    const hung = { ...server, favorite: () => limited(stopped.signal, () => new Promise<void>(() => undefined)) };

    const drain = drainOutbox(t.db, hung, { signal: stopped.signal, now: () => 1000 });
    await settle();
    stopped.abort();

    expect(await drain).toMatchObject({ replayed: 0, dropped: 0, remaining: 1 });
    expect(await drainOutbox(t.db, server, { now: () => 1000 })).toMatchObject({ replayed: 1 });
  });
});
