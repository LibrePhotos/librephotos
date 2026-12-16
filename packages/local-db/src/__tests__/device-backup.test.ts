import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "../testing";
import { insertLocalAlbum, insertLocalAsset, remotePhoto, seedRemotePhotos } from "../fixtures";
import {
  ACCESS_LOST,
  ACCESS_LOST_RETRY_MS,
  ALBUM_UNKNOWN_RETRY_MS,
  albumMembersNotSeen,
  beginSelectedUpload,
  deferAssetHash,
  finishMediaScanPass,
  getMediaDiffState,
  heldUploadCount,
  holdUploadForAccess,
  holdUploadForAlbum,
  isUploadSelected,
  markAlbumAssetsSeen,
  releaseHeldUploads,
  rememberUploadedHash,
  requestMediaDiff,
  SHARED_UPLOADS_ALBUM_ID,
  storeAssetHash,
  uploadWindowCandidates,
  withdrawUnselectedUpload,
  withdrawUnselectedUploads,
} from "../queries/device-backup";
import { enqueueBackups, markFailed, MAX_ATTEMPTS, nextEligible, requestUpload } from "../queries/upload-queue";
import { deleteOwnedRemotePhotosByHash } from "../writers";

async function stateOf(t: TestDb, id: string): Promise<string | undefined> {
  return (await t.db.get<{ state: string } | undefined>(sql`SELECT state FROM upload_queue WHERE asset_id = ${id}`))
    ?.state;
}

async function backedUp(t: TestDb, id: string, selection: 1 | 2, state: "done" | "skipped_exists"): Promise<void> {
  await insertLocalAsset(t.db, { id, hash: `old-${id}` });
  await insertLocalAlbum(t.db, { id: `album-${id}`, backupSelection: 1, assetIds: [id] });
  await enqueueBackups(t.db, 0);
  await t.db.run(sql`UPDATE upload_queue SET state = ${state} WHERE asset_id = ${id}`);
  await t.db.run(sql`UPDATE local_album SET backup_selection = ${selection} WHERE id = ${`album-${id}`}`);
  await t.db.run(sql`UPDATE local_asset SET hash = NULL WHERE id = ${id}`);
}

describe("device backup queries", () => {
  let t: TestDb;
  beforeEach(() => {
    t = createTestDb();
  });
  afterEach(() => t.close());

  it("forgets the backup of the old bytes, done or skipped_exists, so the edit is queued", async () => {
    await backedUp(t, "a", 1, "done");
    await backedUp(t, "b", 1, "skipped_exists");
    await storeAssetHash(t.db, "a", "new-a", 5);
    await storeAssetHash(t.db, "b", "new-b", 5);
    expect(await enqueueBackups(t.db, 6)).toBe(2);
    expect(await stateOf(t, "a")).toBe("pending");
    expect(await stateOf(t, "b")).toBe("pending");
  });

  it("queues an edit hashed while its album was excluded once the album is selected", async () => {
    await backedUp(t, "a", 2, "done");
    await storeAssetHash(t.db, "a", "new-a", 5);
    expect(await enqueueBackups(t.db, 6)).toBe(0);
    await t.db.run(sql`UPDATE local_album SET backup_selection = 1 WHERE id = 'album-a'`);
    expect(await enqueueBackups(t.db, 7)).toBe(1);
  });

  it("keeps a row done when the server has the new hash, so a photo deleted there later is not sent again", async () => {
    await backedUp(t, "b", 1, "done");
    await seedRemotePhotos(t.db, [remotePhoto({ imageHash: "new-b" })]);
    await storeAssetHash(t.db, "b", "new-b", 5);
    await t.db.run(sql`DELETE FROM remote_photo WHERE true`);
    expect(await enqueueBackups(t.db, 6)).toBe(0);
    expect(await stateOf(t, "b")).toBe("done");
  });

  it("keeps a row done when the bytes are the ones that were uploaded, also without the mirror or the row", async () => {
    await backedUp(t, "a", 1, "done");
    await rememberUploadedHash(t.db, "a", "same");
    await storeAssetHash(t.db, "a", "same", 5);
    expect(await stateOf(t, "a")).toBe("done");
    await t.db.run(sql`DELETE FROM upload_queue WHERE true`);
    expect(await enqueueBackups(t.db, 6)).toBe(0);
    await t.db.run(sql`UPDATE local_asset SET hash = 'other' WHERE id = 'a'`);
    expect(await enqueueBackups(t.db, 7)).toBe(1);
  });

  it("holds an upload without an attempt until its time or a release", async () => {
    await insertLocalAsset(t.db, { id: "a", hash: "h" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a"] });
    await enqueueBackups(t.db, 0);
    await holdUploadForAlbum(t.db, "a", 100);
    expect(await heldUploadCount(t.db)).toBe(1);
    expect(await nextEligible(t.db, 100)).toBeNull();
    expect((await nextEligible(t.db, 100 + ALBUM_UNKNOWN_RETRY_MS))?.attempts).toBe(0);
    await releaseHeldUploads(t.db);
    expect(await heldUploadCount(t.db)).toBe(0);
    expect((await nextEligible(t.db, 100))?.asset_id).toBe("a");
  });

  it("counts an upload waiting for photo access apart and releases it with the others", async () => {
    await insertLocalAsset(t.db, { id: "a", hash: "h" });
    await insertLocalAsset(t.db, { id: "b", hash: "g" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a", "b"] });
    await enqueueBackups(t.db, 0);
    await holdUploadForAccess(t.db, "a", 100);
    await holdUploadForAlbum(t.db, "b", 100);
    expect(await heldUploadCount(t.db, ACCESS_LOST)).toBe(1);
    expect(await heldUploadCount(t.db)).toBe(1);
    expect(await nextEligible(t.db, 100)).toBeNull();
    expect((await nextEligible(t.db, 100 + ACCESS_LOST_RETRY_MS))?.attempts).toBe(0);
    await releaseHeldUploads(t.db);
    expect(await heldUploadCount(t.db, ACCESS_LOST)).toBe(0);
  });

  it("queues an edited photo whose bytes are in iCloud when its hash is deferred", async () => {
    await backedUp(t, "a", 1, "done");
    await deferAssetHash(t.db, "a");
    expect(await enqueueBackups(t.db, 6)).toBe(1);
    expect(await uploadWindowCandidates(t.db, 6, 4, "all")).toEqual(["a"]);
  });

  it("starts and keeps only uploads of selected photos and of shared ones", async () => {
    for (const [id, selection] of [["in", 1], ["none", 0], ["out", 2]] as const) {
      await insertLocalAsset(t.db, { id, hash: `h-${id}` });
      await insertLocalAlbum(t.db, { id: `album-${id}`, backupSelection: 1, assetIds: [id] });
      await enqueueBackups(t.db, 0);
      await t.db.run(sql`UPDATE local_album SET backup_selection = ${selection} WHERE id = ${`album-${id}`}`);
    }
    await insertLocalAsset(t.db, { id: "shared", hash: "h-shared" });
    await insertLocalAlbum(t.db, { id: SHARED_UPLOADS_ALBUM_ID, backupSelection: 0, assetIds: ["shared"] });
    await requestUpload(t.db, "shared");
    await insertLocalAlbum(t.db, { id: "also-out", backupSelection: 2, assetIds: ["shared"] });

    expect(await isUploadSelected(t.db, "in")).toBe(true);
    expect(await isUploadSelected(t.db, "shared")).toBe(true);
    expect(await beginSelectedUpload(t.db, "none")).toBe(false);
    expect(await beginSelectedUpload(t.db, "out")).toBe(false);
    expect(await withdrawUnselectedUpload(t.db, "in")).toBe(false);
    expect(await withdrawUnselectedUpload(t.db, "out")).toBe(true);
    expect(await withdrawUnselectedUploads(t.db)).toBe(1);
    expect([await stateOf(t, "in"), await stateOf(t, "none"), await stateOf(t, "shared")]).toEqual([
      "pending",
      undefined,
      "pending",
    ]);
    expect(await beginSelectedUpload(t.db, "in")).toBe(true);
    expect(await stateOf(t, "in")).toBe("uploading");
  });

  it("counts diff requests, and one made during a pass outlives it", async () => {
    await requestMediaDiff(t.db);
    const { requests } = await getMediaDiffState(t.db);
    await requestMediaDiff(t.db);
    await finishMediaScanPass(t.db, { startedAt: 50, requests });
    expect(await getMediaDiffState(t.db)).toEqual({ requests: 2, served: 1, doneAt: 50 });
  });

  it("keeps a row at the attempt cap out of the upload window", async () => {
    await insertLocalAsset(t.db, { id: "a", hash: "h" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a"] });
    await enqueueBackups(t.db, 0);
    for (let i = 0; i < MAX_ATTEMPTS; i += 1) await markFailed(t.db, "a", "HTTP 400", 0, 1);
    expect(await uploadWindowCandidates(t.db, 10 ** 12, 4, "all")).toEqual([]);
  });

  it("lists the members a diff round has not seen", async () => {
    await insertLocalAsset(t.db, { id: "a" });
    await insertLocalAsset(t.db, { id: "b" });
    await insertLocalAsset(t.db, { id: "c" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 0, assetIds: ["a", "b", "c"] });
    await markAlbumAssetsSeen(t.db, "cam", ["a", "b"], 1);
    await markAlbumAssetsSeen(t.db, "cam", ["b"], 2);
    expect(await albumMembersNotSeen(t.db, "cam", 2, 10)).toEqual(["a", "c"]);
    expect(await albumMembersNotSeen(t.db, "cam", 2, 1)).toEqual(["a"]);
  });
});

describe("a photo the server had before the phone backed it up", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  const uploadedHash = async (id: string) =>
    (await t.db.get<{ uploaded_hash: string | null }>(sql`SELECT uploaded_hash FROM local_asset WHERE id = ${id}`))
      .uploaded_hash;

  it("is remembered when its row reaches the mirror", async () => {
    await insertLocalAsset(t.db, { id: "a1", hash: "h1" });
    await insertLocalAsset(t.db, { id: "a2", hash: "h2" });
    await seedRemotePhotos(t.db, [remotePhoto({ imageHash: "h1" })]);

    expect(await uploadedHash("a1")).toBe("h1");
    expect(await uploadedHash("a2")).toBeNull();
  });

  it("is remembered when the phone deletes it on the server", async () => {
    await seedRemotePhotos(t.db, [remotePhoto({ imageHash: "h1", ownerId: 3 })]);
    await insertLocalAsset(t.db, { id: "a1", hash: "h1" });

    expect(await deleteOwnedRemotePhotosByHash(t.db, 3, ["h1"])).toBe(1);

    expect(await uploadedHash("a1")).toBe("h1");
  });
});
