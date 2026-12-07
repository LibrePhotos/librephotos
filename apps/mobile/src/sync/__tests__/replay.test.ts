/**
 * @jest-environment node
 */
import { sql } from "drizzle-orm";
import { ApiError, markNetworkFailure } from "@librephotos/api-client";
import { createTestDb, rawCount, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import { getPhotoDetail, putPhotoDetail, setMetaNumber, upsertRemotePhotos, META_FAVORITE_MIN_RATING } from "@librephotos/local-db";
import {
  favoritePhotos,
  hidePhotos,
  ratePhoto,
  createAlbum,
  addPhotosToAlbum,
  deleteAlbum,
  renameAlbum,
  setAlbumCover,
  archivePhotos,
  captionPhoto,
} from "@/mutations/actions";
import {
  deleteOutboxRow,
  discardParkedOutbox,
  enqueueOutbox,
  outboxSummary,
  pendingOutboxCount,
  retryParkedOutbox,
  BACKOFF_BASE_MS,
  MAX_ATTEMPTS,
  MAX_BACKOFF_MS,
  INFLIGHT_STALE_MS,
} from "@/mutations/outbox";
import { drainOutbox, reconcileTempAlbum, reconcileTempAlbumSql, type OutboxExecutor } from "../outbox/replay";
import { syncAll } from "../orchestrator";
import { FakeSource, emptyStore, photoItem, refusal, userAlbumItem } from "./fake-source";

/** Executor that records calls and can be told to fail specific kinds. */
function makeExecutor(over: Partial<OutboxExecutor> = {}): OutboxExecutor & { calls: string[] } {
  const calls: string[] = [];
  const rec =
    (name: string) =>
    async (): Promise<void> => {
      calls.push(name);
    };
  return {
    calls,
    favorite: rec("favorite"),
    hide: rec("hide"),
    trash: rec("trash"),
    archive: rec("archive"),
    rating: rec("rating"),
    caption: rec("caption"),
    albumAdd: rec("albumAdd"),
    albumRemove: rec("albumRemove"),
    albumCreate: async () => {
      calls.push("albumCreate");
      return { id: 999 };
    },
    albumRename: rec("albumRename"),
    albumDelete: rec("albumDelete"),
    albumCover: rec("albumCover"),
    personRename: rec("personRename"),
    serverAnswers: async () => true,
    ...over,
  };
}

async function mirror(t: TestDb, hash: string): Promise<{ is_favorite: number; rating: number; hidden: number }> {
  return await t.db.get<{ is_favorite: number; rating: number; hidden: number }>(
    sql`SELECT is_favorite, rating, hidden FROM remote_photo WHERE image_hash = ${hash}`
  );
}

describe("drainOutbox", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await setMetaNumber(t.db, META_FAVORITE_MIN_RATING, 4);
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p1", imageHash: "hA" })]);
  });
  afterEach(() => t.close());

  it("success deletes the row and reports replayed", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    const exec = makeExecutor();
    const res = await drainOutbox(t.db, exec, { now: () => 1000 });
    expect(res).toMatchObject({ replayed: 1, dropped: 0, remaining: 0 });
    expect(exec.calls).toEqual(["favorite"]);
    expect(await pendingOutboxCount(t.db)).toBe(0);
  });

  it("replays an archive through the executor", async () => {
    await archivePhotos(t.db, { imageHashes: ["hA"], archived: true });
    const seen: { imageHashes: string[]; archived: boolean }[] = [];
    const exec = makeExecutor({
      archive: async (p) => {
        seen.push(p);
      },
    });
    const res = await drainOutbox(t.db, exec, { now: () => 1000 });
    expect(res).toMatchObject({ replayed: 1, dropped: 0, remaining: 0 });
    expect(seen).toEqual([{ imageHashes: ["hA"], archived: true }]);
  });

  it("drains in FIFO order", async () => {
    await enqueueOutbox(t.db, "hide", { imageHashes: ["hA"], hidden: true });
    await enqueueOutbox(t.db, "trash", { imageHashes: ["hA"], deleted: true });
    const exec = makeExecutor();
    await drainOutbox(t.db, exec);
    expect(exec.calls).toEqual(["hide", "trash"]);
  });

  it("4xx drops the row, logs, and pushes a toast", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    const toasts: unknown[] = [];
    const logs: unknown[] = [];
    const exec = makeExecutor({
      favorite: async () => {
        throw refusal(400, "/photosedit/favorite/", "bad request");
      },
    });
    const res = await drainOutbox(t.db, exec, {
      now: () => 1000,
      onToast: (x) => toasts.push(x),
      log: (x) => logs.push(x),
    });
    expect(res).toMatchObject({ replayed: 0, dropped: 1, remaining: 0 });
    expect(await pendingOutboxCount(t.db)).toBe(0);
    expect(toasts).toHaveLength(1);
  });

  it("network error keeps the row, backs off, and stops the pass", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    await enqueueOutbox(t.db, "hide", { imageHashes: ["hA"], hidden: true });
    const exec = makeExecutor({
      favorite: async () => {
        throw markNetworkFailure(new TypeError("Network request failed"));
      },
    });
    const res = await drainOutbox(t.db, exec, { now: () => 1000 });
    expect(res.replayed).toBe(0);
    // The failed favorite is kept as `failed`; the second row never ran (stop).
    expect(exec.calls).toEqual([]);
    const row = await t.db.get<{ state: string; attempts: number; next_attempt_at: number; }>(sql`SELECT state, attempts, next_attempt_at FROM outbox ORDER BY id LIMIT 1`);
    expect(row.state).toBe("failed");
    expect(row.attempts).toBe(0);
    expect(row.next_attempt_at).toBeGreaterThan(1000);
  });

  it("keeps every row, uncounted, and stops the pass when the session ended with a 401", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: false });
    const toasts: unknown[] = [];
    const ex = makeExecutor({
      favorite: async () => {
        ex.calls.push("favorite");
        throw new ApiError(401, "/photosedit/favorite/", "the session ended", undefined, null, true);
      },
    });

    const res = await drainOutbox(t.db, ex, { onToast: (toast) => toasts.push(toast) });

    expect(res).toEqual({ replayed: 0, dropped: 0, remaining: 2 });
    expect(ex.calls).toEqual(["favorite"]);
    expect(toasts).toEqual([]);
    const rows = await t.db.all<{ state: string; attempts: number }>(sql`SELECT state, attempts FROM outbox ORDER BY id`);
    expect(rows).toEqual([
      { state: "pending", attempts: 0 },
      { state: "pending", attempts: 0 },
    ]);

    const after = makeExecutor();
    expect(await drainOutbox(t.db, after)).toEqual({ replayed: 2, dropped: 0, remaining: 0 });
    expect(after.calls).toEqual(["favorite", "favorite"]);
  });

  it("counts an attempt for a 401 that a fresh token got too, so the row parks instead of looping", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    await enqueueOutbox(t.db, "hide", { imageHashes: ["hA"], hidden: true });
    const exec = makeExecutor({
      favorite: async () => {
        throw new ApiError(401, "/photosedit/favorite/", "refused with a fresh token");
      },
    });

    let clock = 1000;
    for (let pass = 0; pass < MAX_ATTEMPTS; pass += 1) {
      await drainOutbox(t.db, exec, { now: () => clock });
      clock += 10_000_000;
    }
    const parked = await t.db.get<{ state: string; attempts: number }>(sql`SELECT state, attempts FROM outbox ORDER BY id LIMIT 1`);
    expect(parked).toEqual({ state: "failed", attempts: MAX_ATTEMPTS });

    expect((await drainOutbox(t.db, exec, { now: () => clock })).replayed).toBe(1);
    expect(exec.calls).toEqual(["hide"]);
  });

  it("5xx is treated as transient (kept, not dropped)", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    const exec = makeExecutor({
      favorite: async () => {
        throw new ApiError(503, "/x", "unavailable");
      },
    });
    const res = await drainOutbox(t.db, exec, { now: () => 1000 });
    expect(res).toMatchObject({ replayed: 0, dropped: 0 });
    expect(await pendingOutboxCount(t.db)).toBe(1);
  });

  it("a failed row is not retried until its backoff window passes", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    let fail = true;
    const exec = makeExecutor({
      favorite: async () => {
        if (fail) throw markNetworkFailure(new TypeError("down"));
      },
    });
    await drainOutbox(t.db, exec, { now: () => 1000 }); // fails, backoff window set
    fail = false;
    // Still inside the backoff window → nothing eligible.
    const early = await drainOutbox(t.db, exec, { now: () => 1001 });
    expect(early.replayed).toBe(0);
    // After the window → retried and succeeds.
    const late = await drainOutbox(t.db, exec, { now: () => 10_000_000 });
    expect(late.replayed).toBe(1);
  });

  it("reclaims a crashed inflight row and replays it", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    // Simulate a crash mid-flight: row stuck 'inflight' with an old timestamp.
    await t.db.run(sql`UPDATE outbox SET state = 'inflight', inflight_at = ${1000}`);
    const exec = makeExecutor();
    const res = await drainOutbox(t.db, exec, { now: () => 1000 + INFLIGHT_STALE_MS + 1 });
    expect(res.replayed).toBe(1);
    expect(await pendingOutboxCount(t.db)).toBe(0);
  });

  it("never gives up on an edit while the phone is offline, and sends it once it is back online", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true }, 0);
    let online = false;
    const sent: boolean[] = [];
    const exec = makeExecutor({
      favorite: async (p) => {
        if (!online) throw markNetworkFailure(new TypeError("Network request failed"));
        sent.push(p.favorite);
      },
    });
    let now = 0;
    for (let i = 0; i < MAX_ATTEMPTS * 2; i++) {
      await drainOutbox(t.db, exec, { now: () => now });
      now += 3 * 60 * 60_000;
    }
    online = true;
    const res = await drainOutbox(t.db, exec, { now: () => now });
    expect(res).toEqual({ replayed: 1, dropped: 0, remaining: 0 });
    expect(sent).toEqual([true]);
    expect(await mirror(t, "hA")).toMatchObject({ is_favorite: 1 });
  });

  it("never parks an edit during a gateway outage, and waits as long as Retry-After asks", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    let outage = true;
    const statuses = [408, 429, 502, 503, 504, 520, 521, 522, 523, 524, 530];
    let call = 0;
    const exec = makeExecutor({
      favorite: async () => {
        if (!outage) return;
        const status = statuses[call % statuses.length] ?? 503;
        call += 1;
        throw new ApiError(status, "/photosedit/favorite/", "gateway", undefined, null, false, 90_000);
      },
    });
    let now = 1000;
    for (let i = 0; i < MAX_ATTEMPTS * 3; i++) {
      await drainOutbox(t.db, exec, { now: () => now });
      const row = await t.db.get<{ attempts: number; next_attempt_at: number }>(
        sql`SELECT attempts, next_attempt_at FROM outbox LIMIT 1`
      );
      expect(row).toEqual({ attempts: 0, next_attempt_at: now + 90_000 });
      now += 90_000;
    }
    outage = false;
    expect(await drainOutbox(t.db, exec, { now: () => now })).toEqual({ replayed: 1, dropped: 0, remaining: 0 });
    expect(await mirror(t, "hA")).toMatchObject({ is_favorite: 1 });
  });

  it("waits no longer after a gateway error because the phone was offline before it", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    let online = false;
    const exec = makeExecutor({
      favorite: async () => {
        throw online
          ? new ApiError(502, "/photosedit/favorite/", "gateway")
          : markNetworkFailure(new TypeError("Network request failed"));
      },
    });
    let now = 1000;
    for (let i = 0; i < 10; i += 1) {
      expect((await drainOutbox(t.db, exec, { now: () => now })).dueAt).toBe(now + BACKOFF_BASE_MS);
      now += BACKOFF_BASE_MS;
    }
    online = true;
    expect((await drainOutbox(t.db, exec, { now: () => now })).dueAt).toBe(now + 2 * BACKOFF_BASE_MS);
  });

  it("parks an edit after MAX_ATTEMPTS server errors and keeps the phone's value, and Discard puts the server value back", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    const toasts: unknown[] = [];
    const exec = makeExecutor({
      favorite: async () => {
        throw new ApiError(500, "/photosedit/favorite/", "boom");
      },
    });
    let now = 1000;
    for (let i = 0; i < MAX_ATTEMPTS + 2; i++) {
      await drainOutbox(t.db, exec, { now: () => now, onToast: (x) => toasts.push(x) });
      now += 10 ** 12;
    }
    expect(toasts).toEqual([]);
    expect(await outboxSummary(t.db)).toMatchObject({ failed: 1, parked: 1 });
    expect(await mirror(t, "hA")).toMatchObject({ is_favorite: 1, rating: 4 });

    expect(await discardParkedOutbox(t.db)).toBe(1);
    expect(await pendingOutboxCount(t.db)).toBe(0);
    expect(await mirror(t, "hA")).toMatchObject({ is_favorite: 0, rating: 0 });
  });

  it("holds a later edit of the same field behind a parked one, sends edits of other photos, and Retry sends both in order", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p2", imageHash: "hB" })]);
    let failing = true;
    const sent: string[] = [];
    const exec = makeExecutor({
      favorite: async (p) => {
        if (failing) throw new ApiError(500, "/photosedit/favorite/", "boom");
        sent.push(`favorite ${String(p.favorite)}`);
      },
      hide: async (p) => {
        sent.push(`hide ${p.imageHashes.join()}`);
      },
    });
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    let now = 1000;
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await drainOutbox(t.db, exec, { now: () => now });
      now += 10 ** 12;
    }
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: false });
    await hidePhotos(t.db, { imageHashes: ["hB"], hidden: true });
    failing = false;
    expect(await drainOutbox(t.db, exec, { now: () => now })).toEqual({ replayed: 1, dropped: 0, remaining: 2 });
    expect(sent).toEqual(["hide hB"]);

    expect(await retryParkedOutbox(t.db)).toBe(1);
    expect(await drainOutbox(t.db, exec, { now: () => now })).toEqual({ replayed: 2, dropped: 0, remaining: 0 });
    expect(sent).toEqual(["hide hB", "favorite true", "favorite false"]);
  });

  it("Discard puts the server value back on every parked photo", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p2", imageHash: "hB" }), remotePhoto({ id: "p3", imageHash: "hC" })]);
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    await favoritePhotos(t.db, { imageHashes: ["hB"], favorite: true });
    await hidePhotos(t.db, { imageHashes: ["hC"], hidden: true });
    await t.db.run(sql`UPDATE outbox SET state = 'failed', attempts = ${MAX_ATTEMPTS}`);

    expect(await discardParkedOutbox(t.db)).toBe(3);
    for (const hash of ["hA", "hB", "hC"]) {
      expect(await mirror(t, hash)).toEqual({ is_favorite: 0, rating: 0, hidden: 0 });
    }
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM photo_edit_base")).toBe(0);
  });

  it("retries a parked edit once at app start, and parks it again on the next server error", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    await t.db.run(sql`UPDATE outbox SET state = 'failed', attempts = ${MAX_ATTEMPTS}`);
    const exec = makeExecutor({
      favorite: async () => {
        throw new ApiError(500, "/photosedit/favorite/", "boom");
      },
    });
    expect(await retryParkedOutbox(t.db)).toBe(1);
    expect(await outboxSummary(t.db)).toMatchObject({ parked: 0 });
    await drainOutbox(t.db, exec, { now: () => 1000 });
    expect(await outboxSummary(t.db)).toMatchObject({ parked: 1 });
    expect(await mirror(t, "hA")).toMatchObject({ is_favorite: 1 });
  });

  it("counts an error thrown without an HTTP answer that is not a network failure, so the row parks", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    const exec = makeExecutor({
      favorite: async () => {
        throw new TypeError("Cannot read properties of undefined (reading 'id')");
      },
    });
    let now = 1000;
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await drainOutbox(t.db, exec, { now: () => now });
      now += 10 ** 12;
    }
    expect(await outboxSummary(t.db)).toMatchObject({ parked: 1 });
  });

  it.each([
    ["a year", 365 * 24 * 3600 * 1000, MAX_BACKOFF_MS],
    ["Infinity", Infinity, 2 * BACKOFF_BASE_MS],
    ["NaN", NaN, 2 * BACKOFF_BASE_MS],
    ["a past date", -5_000, 0],
  ])("caps a Retry-After of %s at the longest backoff", async (_label, retryAfter, wait) => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    const exec = makeExecutor({
      favorite: async () => {
        throw new ApiError(503, "/photosedit/favorite/", "maintenance", undefined, null, false, retryAfter);
      },
    });
    await drainOutbox(t.db, exec, { now: () => 1000 });
    const row = await t.db.get<{ next_attempt_at: number }>(sql`SELECT next_attempt_at FROM outbox LIMIT 1`);
    expect(row.next_attempt_at).toBe(1000 + wait);
  });

  it("keeps a sent caption against photo details that were asked for before it arrived", async () => {
    await putPhotoDetail(t.db, "p1", JSON.stringify({ captions_json: { user_caption: "Old" } }), 100);
    await captionPhoto(t.db, { imageHash: "hA", caption: "New" }, 200);
    await drainOutbox(t.db, makeExecutor(), { now: () => 400 });
    await putPhotoDetail(t.db, "p1", JSON.stringify({ captions_json: { user_caption: "Old" } }), 300);

    const cached = await getPhotoDetail(t.db, "p1");
    expect(JSON.parse(cached?.payload ?? "null")).toEqual({ captions_json: { user_caption: "New" } });
  });

  it("drops the temporary album when the server refuses an offline album create", async () => {
    const { tempId } = await createAlbum(t.db, { title: "offline", photoIds: ["p1"] });
    const exec = makeExecutor({
      albumCreate: async () => {
        throw refusal(400, "/albums/user/", "bad request");
      },
    });
    expect((await drainOutbox(t.db, exec)).dropped).toBe(1);
    expect(rawCount(t, `SELECT COUNT(*) AS c FROM user_album WHERE id = ${tempId}`)).toBe(0);
    expect(rawCount(t, `SELECT COUNT(*) AS c FROM user_album_photo WHERE album_id = ${tempId}`)).toBe(0);
  });

  it("keeps edits of one photo in order: a later edit waits behind an earlier one in its backoff window", async () => {
    const server = new Map<string, boolean>();
    let calls = 0;
    const exec = makeExecutor({
      favorite: async (p) => {
        calls += 1;
        if (calls === 1) throw markNetworkFailure(new TypeError("Network request failed"));
        server.set("hA", p.favorite);
      },
    });
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true }, 1_000);
    await drainOutbox(t.db, exec, { now: () => 1_000 });
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: false }, 2_000);
    expect(await drainOutbox(t.db, exec, { now: () => 2_000 })).toEqual({ replayed: 0, dropped: 0, remaining: 2, dueAt: 16_000 });
    await drainOutbox(t.db, exec, { now: () => 120_000 });

    expect(server.get("hA")).toBe(false);
    expect(await mirror(t, "hA")).toMatchObject({ is_favorite: 0 });
    expect(await pendingOutboxCount(t.db)).toBe(0);
  });

  it("puts the server's value back in the mirror when the server refuses an edit (4xx)", async () => {
    await ratePhoto(t.db, { imageHash: "hA", rating: 5 });
    await hidePhotos(t.db, { imageHashes: ["hA"], hidden: true });
    const exec = makeExecutor({
      rating: async () => {
        throw refusal(403, "/photosedit/rating/", "forbidden");
      },
    });
    expect(await drainOutbox(t.db, exec)).toEqual({ replayed: 1, dropped: 1, remaining: 0 });
    expect(await mirror(t, "hA")).toEqual({ is_favorite: 0, rating: 0, hidden: 1 });
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM photo_edit_base")).toBe(0);
  });

  it("keeps the photo's server value while an edit waits, so the later refusal restores what the server holds", async () => {
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    await upsertRemotePhotos(t.db, [
      { ...remotePhoto({ id: "p1", imageHash: "hA" }), hidden: true, searchLocation: "Berlin" },
    ]);
    expect(await mirror(t, "hA")).toEqual({ is_favorite: 1, rating: 4, hidden: 1 });
    const located = await t.db.get<{ search_location: string }>(sql`SELECT search_location FROM remote_photo WHERE id = 'p1'`);
    expect(located.search_location).toBe("Berlin");

    const exec = makeExecutor({
      favorite: async () => {
        throw refusal(404, "/photosedit/favorite/", "not found");
      },
    });
    await drainOutbox(t.db, exec);
    expect(await mirror(t, "hA")).toEqual({ is_favorite: 0, rating: 0, hidden: 1 });
  });
});

describe("a refused album or person edit", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("re-pulls the albums from the server, so the refused change leaves the phone", async () => {
    const store = emptyStore();
    store.photo = [photoItem("p1", { image_hash: "hA" })];
    store.user_album = [userAlbumItem(5, { photo_ids: [] })];
    const source = new FakeSource(store);
    await syncAll(t.db, source, { skipIntegrity: true });

    await addPhotosToAlbum(t.db, { albumId: 5, title: "album 5", photoIds: ["p1"], imageHashes: ["hA"] });
    const { tempId } = await createAlbum(t.db, { title: "offline", photoIds: ["p1"] });
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM user_album_photo")).toBe(2);

    const refused = makeExecutor({
      albumAdd: async () => {
        throw refusal(403, "/albums/user/edit/5/", "forbidden");
      },
      albumCreate: async () => {
        throw refusal(400, "/albums/user/", "bad request");
      },
    });
    await syncAll(t.db, source, {
      skipIntegrity: true,
      replayOutbox: (ctx) => drainOutbox(ctx.db, refused, { now: () => ctx.now }),
    });

    expect(rawCount(t, "SELECT COUNT(*) AS c FROM user_album_photo")).toBe(0);
    expect(rawCount(t, `SELECT COUNT(*) AS c FROM user_album WHERE id = ${tempId}`)).toBe(0);
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM user_album WHERE id = 5")).toBe(1);
  });
});

describe("temp-id reconciliation", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await seedRemotePhotos(t.db, [remotePhoto({ id: "pa", imageHash: "hA" })]);
  });
  afterEach(() => t.close());

  it("swaps the temp album id for the server id on album_create replay", async () => {
    const { tempId } = await createAlbum(t.db, { title: "New", photoIds: ["pa"], ownerId: 1 });
    // A chained add against the same temp album (still pending).
    await addPhotosToAlbum(t.db, { albumId: tempId, title: "New", photoIds: ["pa"], imageHashes: ["hA"] });

    const exec = makeExecutor({ albumCreate: async () => ({ id: 42 }) });
    await drainOutbox(t.db, exec);

    // Mirror row remapped to the server id.
    expect(await t.db.get(sql`SELECT id FROM user_album WHERE id = ${tempId}`)).toBeUndefined();
    expect(await t.db.get(sql`SELECT title FROM user_album WHERE id = 42`)).toMatchObject({ title: "New" });
    expect(await t.db.all(sql`SELECT album_id FROM user_album_photo WHERE album_id = 42`)).toHaveLength(1);
    // The chained add succeeded too (both rows drained).
    expect(await pendingOutboxCount(t.db)).toBe(0);
  });

  it("reconcileTempAlbum rewrites pending outbox payloads referencing the temp id", async () => {
    const { tempId } = await createAlbum(t.db, { title: "X", photoIds: [] });
    await addPhotosToAlbum(t.db, { albumId: tempId, title: "X", photoIds: ["pa"], imageHashes: ["hA"] });
    await reconcileTempAlbum(t.db, tempId, 77);
    const add = await t.db.get<{ payload: string }>(sql`SELECT payload FROM outbox WHERE kind = 'album_add'`);
    expect(JSON.parse(add.payload)).toHaveProperty("albumId", 77);
  });

  it("a create whose settle fails keeps its row, the temp album and every queued edit on the temp id", async () => {
    const { tempId } = await createAlbum(t.db, { title: "New", photoIds: ["pa"], ownerId: 1 });
    await addPhotosToAlbum(t.db, { albumId: tempId, title: "New", photoIds: ["pa"], imageHashes: ["hA"] });
    const create = await t.db.get<{ id: number }>(sql`SELECT id FROM outbox WHERE kind = 'album_create'`);
    await t.db.run(
      sql`CREATE TRIGGER killed BEFORE DELETE ON outbox WHEN old.kind = 'album_create' BEGIN SELECT RAISE(ABORT, 'killed'); END`
    );
    await expect(deleteOutboxRow(t.db, create.id, 1000, reconcileTempAlbumSql(tempId, 42))).rejects.toThrow("killed");
    expect(rawCount(t, `SELECT COUNT(*) AS c FROM user_album WHERE id = ${tempId}`)).toBe(1);
    expect(rawCount(t, "SELECT COUNT(*) AS c FROM user_album WHERE id = 42")).toBe(0);
    const add = await t.db.get<{ payload: string }>(sql`SELECT payload FROM outbox WHERE kind = 'album_add'`);
    expect(JSON.parse(add.payload)).toHaveProperty("albumId", tempId);
  });

  it("a refused create drops the edits queued on its temp album with it, in one toast", async () => {
    const { tempId } = await createAlbum(t.db, { title: "New", photoIds: ["pa"], ownerId: 1 });
    await addPhotosToAlbum(t.db, { albumId: tempId, title: "New", photoIds: ["pa"], imageHashes: ["hA"] });
    await renameAlbum(t.db, { albumId: tempId, title: "Renamed" });
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });
    const toasts: unknown[] = [];
    const exec = makeExecutor({
      albumCreate: async () => {
        throw refusal(400, "/albums/user/edit/", "bad request");
      },
    });
    const res = await drainOutbox(t.db, exec, { onToast: (x) => toasts.push(x) });
    expect(res).toMatchObject({ replayed: 1, dropped: 1, remaining: 0 });
    expect(toasts).toHaveLength(1);
    expect(exec.calls).toEqual(["favorite"]);
    expect(rawCount(t, `SELECT COUNT(*) AS c FROM user_album WHERE id = ${tempId}`)).toBe(0);
  });

  it("an album created and deleted offline is deleted under its server id", async () => {
    const { tempId } = await createAlbum(t.db, { title: "Gone", photoIds: ["pa"], ownerId: 1 });
    await deleteAlbum(t.db, { albumId: tempId });
    const deleted: number[] = [];
    const exec = makeExecutor({
      albumCreate: async () => ({ id: 55 }),
      albumDelete: async (p) => {
        deleted.push(p.albumId);
      },
    });
    await drainOutbox(t.db, exec);
    expect(deleted).toEqual([55]);
    // The create's reconcile did not resurrect the deleted album.
    expect(await t.db.all(sql`SELECT id FROM user_album`)).toEqual([]);
    expect(await t.db.all(sql`SELECT album_id FROM user_album_photo`)).toEqual([]);
    expect(await pendingOutboxCount(t.db)).toBe(0);
  });

  it("a cover set on a temp album replays against the server id", async () => {
    const { tempId } = await createAlbum(t.db, { title: "New", photoIds: ["pa"], ownerId: 1 });
    await setAlbumCover(t.db, { albumId: tempId, photoId: "pa", imageHash: "hA" });
    const covers: { albumId: number; photoId: string | null }[] = [];
    const exec = makeExecutor({
      albumCreate: async () => ({ id: 56 }),
      albumCover: async (p) => {
        covers.push(p);
      },
    });
    await drainOutbox(t.db, exec);
    expect(covers).toEqual([{ albumId: 56, photoId: "pa" }]);
    expect(await t.db.get(sql`SELECT cover_hash FROM user_album WHERE id = 56`)).toEqual({ cover_hash: "hA" });
  });
});

describe("album delete + cover replay", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await seedRemotePhotos(t.db, [remotePhoto({ id: "pa", imageHash: "hA" })]);
    await t.db.run(
      sql`INSERT INTO user_album (id, title, owner_id, shared, favorited, cover_hash, photo_count, created_on, last_modified)
          VALUES (9, 'Trip', 1, 0, 0, NULL, 1, 1, 1)`
    );
    await t.db.run(sql`INSERT INTO user_album_photo (album_id, photo_id, ordering) VALUES (9, 'pa', 0)`);
  });
  afterEach(() => t.close());

  it("replays album_delete and album_cover through the executor", async () => {
    await setAlbumCover(t.db, { albumId: 9, photoId: null, imageHash: null });
    await deleteAlbum(t.db, { albumId: 9 });
    const exec = makeExecutor();
    const res = await drainOutbox(t.db, exec);
    expect(res).toMatchObject({ replayed: 2, dropped: 0, remaining: 0 });
    expect(exec.calls).toEqual(["albumCover", "albumDelete"]);
  });

  it("drops a delete the server refuses (4xx) with a toast", async () => {
    await deleteAlbum(t.db, { albumId: 9 });
    const toasts: { kind: string }[] = [];
    const exec = makeExecutor({
      albumDelete: async () => {
        throw refusal(404, "/albums/user/9/", "not found");
      },
    });
    const res = await drainOutbox(t.db, exec, { onToast: (x) => toasts.push(x) });
    expect(res).toMatchObject({ replayed: 0, dropped: 1, remaining: 0 });
    expect(toasts).toEqual([expect.objectContaining({ kind: "album_delete" })]);
  });
});

describe("replay-first ordering (integration)", () => {
  it("replay pushes the local change before the pull, so the pull confirms it", async () => {
    const t = createTestDb();
    await setMetaNumber(t.db, META_FAVORITE_MIN_RATING, 4);

    // Seed a photo, unfavorited on the server.
    const store = emptyStore();
    store.photo = [photoItem("p1", { image_hash: "hA", is_favorite: false, rating: 0, last_modified: 1000 })];
    const source = new FakeSource(store);
    await syncAll(t.db, source);
    expect((await t.db.get<{ is_favorite: number }>(sql`SELECT is_favorite FROM remote_photo WHERE id = 'p1'`)).is_favorite).toBe(0);

    // Offline: favorite it (optimistic mirror flip + outbox row).
    await favoritePhotos(t.db, { imageHashes: ["hA"], favorite: true });

    // Executor = "the server applies it": mutate the fake store so the ensuing
    // delta returns the favorited row (newer last_modified).
    const exec: OutboxExecutor = {
      ...makeExecutor(),
      favorite: async () => {
        store.photo = [photoItem("p1", { image_hash: "hA", is_favorite: true, rating: 4, last_modified: 5000 })];
      },
    };

    // Next sync: replay-first drains the outbox (server now favorited), THEN the
    // delta pull confirms — the optimistic flip is never clobbered.
    const res = await syncAll(t.db, source, {
      replayOutbox: (ctx) => drainOutbox(ctx.db, exec, { now: () => ctx.now }),
    });
    expect(res.outbox).toMatchObject({ replayed: 1, remaining: 0 });
    expect((await t.db.get<{ is_favorite: number }>(sql`SELECT is_favorite FROM remote_photo WHERE id = 'p1'`)).is_favorite).toBe(1);
    expect(await pendingOutboxCount(t.db)).toBe(0);
    t.close();
  });
});
