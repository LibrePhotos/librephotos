import { sql } from "drizzle-orm";
import { MAX_ATTEMPTS } from "@librephotos/local-db";
import { createTestDb, remotePhoto, seedRemotePhotos, type TestDb } from "@librephotos/local-db/testing";
import { enqueueSharedUploads } from "@/sync/upload/shared";
import {
  FILING_MAX_AGE_MS,
  fileSharedUploads,
  filingSignal,
  outcomeOf,
  rememberAlbumFiling,
  type AlbumFiler,
} from "./albumFiling";

const NOW = Date.UTC(2026, 11, 7);

function recordingFiler() {
  const calls: { kind: string; albumId?: number; title: string; photoIds: string[]; imageHashes?: string[] }[] = [];
  const filer: AlbumFiler = {
    async addToAlbum(albumId, title, photoIds, imageHashes) {
      calls.push({ kind: "add", albumId, title, photoIds, imageHashes });
    },
    async createAlbum(title, photoIds) {
      calls.push({ kind: "create", title, photoIds });
    },
  };
  return { filer, calls };
}

describe("fileSharedUploads", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await enqueueSharedUploads(t.db, [
      { id: "s1", uri: "content://a" },
      { id: "s2", uri: "content://b" },
    ]);
  });
  afterEach(() => t.close());

  async function settle(assetId: string, state: string, photoId: string | null = null, attempts = 0) {
    await t.db.run(
      sql`UPDATE upload_queue SET state = ${state}, server_photo_id = ${photoId}, attempts = ${attempts} WHERE asset_id = ${assetId}`
    );
  }

  async function filings(): Promise<number> {
    const row = await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM app_meta WHERE key LIKE 'share_album_filing:%'`);
    return row.c;
  }

  it("waits while an upload is still running", async () => {
    await rememberAlbumFiling(t.db, { id: 7, title: "Trip" }, ["s1", "s2"], NOW);
    await settle("s1", "done", "p1");
    const { filer, calls } = recordingFiler();

    expect(await fileSharedUploads(t.db, filer, NOW)).toBe(0);
    expect(calls).toEqual([]);
    expect(await filings()).toBe(1);
  });

  it("adds every uploaded photo to the chosen album once all are settled", async () => {
    await rememberAlbumFiling(t.db, { id: 7, title: "Trip" }, ["s1", "s2"], NOW);
    await t.db.run(sql`UPDATE local_asset SET hash = 'h2' WHERE id = 's2'`);
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p2", imageHash: "h2" })]);
    await settle("s1", "done", "p1");
    await settle("s2", "skipped_exists");
    const { filer, calls } = recordingFiler();

    expect(await fileSharedUploads(t.db, filer, NOW)).toBe(1);
    expect(calls).toEqual([{ kind: "add", albumId: 7, title: "Trip", photoIds: ["p1", "p2"], imageHashes: ["", "h2"] }]);
    expect(await filings()).toBe(0);
    expect(await fileSharedUploads(t.db, filer, NOW)).toBe(0);
    expect(calls).toHaveLength(1);
  });

  it("waits for a photo that was already on the server until the sync brings it", async () => {
    await rememberAlbumFiling(t.db, { id: 7, title: "Trip" }, ["s1"], NOW);
    await t.db.run(sql`UPDATE local_asset SET hash = 'h1' WHERE id = 's1'`);
    await settle("s1", "skipped_exists");
    const { filer, calls } = recordingFiler();

    expect(await fileSharedUploads(t.db, filer, NOW)).toBe(0);
    await seedRemotePhotos(t.db, [remotePhoto({ id: "p1", imageHash: "h1" })]);
    expect(await fileSharedUploads(t.db, filer, NOW)).toBe(1);
    expect(calls[0]?.photoIds).toEqual(["p1"]);
  });

  it("creates a new album with the uploaded photos and leaves out the ones that failed for good", async () => {
    await rememberAlbumFiling(t.db, { id: null, title: "Party" }, ["s1", "s2"], NOW);
    await settle("s1", "done", "p1");
    await settle("s2", "failed", null, MAX_ATTEMPTS);
    const { filer, calls } = recordingFiler();

    expect(await fileSharedUploads(t.db, filer, NOW)).toBe(1);
    expect(calls).toEqual([{ kind: "create", title: "Party", photoIds: ["p1"] }]);
  });

  it("creates no album when nothing was uploaded", async () => {
    await rememberAlbumFiling(t.db, { id: null, title: "Party" }, ["s1", "s2"], NOW);
    await settle("s1", "failed", null, MAX_ATTEMPTS);
    await settle("s2", "failed", null, MAX_ATTEMPTS);
    const { filer, calls } = recordingFiler();

    expect(await fileSharedUploads(t.db, filer, NOW)).toBe(0);
    expect(calls).toEqual([]);
    expect(await filings()).toBe(0);
  });

  it("files what it has after a week and forgets the rest", async () => {
    await rememberAlbumFiling(t.db, { id: 7, title: "Trip" }, ["s1", "s2"], NOW);
    await settle("s1", "done", "p1");
    const { filer, calls } = recordingFiler();

    expect(await fileSharedUploads(t.db, filer, NOW + FILING_MAX_AGE_MS + 1)).toBe(1);
    expect(calls[0]?.photoIds).toEqual(["p1"]);
    expect(await filings()).toBe(0);
  });

  it("files once when two runs start together", async () => {
    await rememberAlbumFiling(t.db, { id: null, title: "Party" }, ["s1"], NOW);
    await settle("s1", "done", "p1");
    const { filer, calls } = recordingFiler();

    await Promise.all([fileSharedUploads(t.db, filer, NOW), fileSharedUploads(t.db, filer, NOW)]);
    expect(calls).toHaveLength(1);
  });

  it("drops a filing it cannot read", async () => {
    await t.db.run(sql`INSERT INTO app_meta (key, value, updated_at) VALUES ('share_album_filing:x', 'nope', 0)`);
    const { filer, calls } = recordingFiler();

    expect(await fileSharedUploads(t.db, filer, NOW)).toBe(0);
    expect(calls).toEqual([]);
    expect(await filings()).toBe(0);
  });

  it("signals only while a filing waits, and again when an upload settles", async () => {
    expect(await filingSignal(t.db)).toBe("");
    await rememberAlbumFiling(t.db, { id: 7, title: "Trip" }, ["s1"], NOW);
    const waiting = await filingSignal(t.db);
    await settle("s1", "done", "p1");

    expect(waiting).not.toBe("");
    expect(await filingSignal(t.db)).not.toBe(waiting);
  });
});

describe("outcomeOf", () => {
  const row = { asset_id: "a", state: "done", attempts: 0, photo_id: "p", image_hash: "h" };

  it("treats a row the queue no longer has as dropped and a retrying failure as waiting", () => {
    expect(outcomeOf({ ...row, state: null })).toEqual({ kind: "dropped" });
    expect(outcomeOf({ ...row, state: "failed", attempts: 1 })).toEqual({ kind: "waiting" });
    expect(outcomeOf({ ...row, state: "uploading" })).toEqual({ kind: "waiting" });
    expect(outcomeOf(row)).toEqual({ kind: "filed", photoId: "p", imageHash: "h" });
  });
});
