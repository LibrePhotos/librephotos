import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "../testing";
import { insertLocalAlbum, insertLocalAsset, remotePhoto, seedRemotePhotos } from "../fixtures";
import {
  albumMembersNotSeen,
  markAlbumAssetsSeen,
  deferAssetHash,
  storeAssetHash,
  uploadWindowCandidates,
} from "../queries/device-backup";
import { enqueueBackups, markFailed, MAX_ATTEMPTS } from "../queries/upload-queue";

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

  it("puts an edited done or skipped_exists row back to pending", async () => {
    await backedUp(t, "a", 1, "done");
    await backedUp(t, "b", 1, "skipped_exists");
    await storeAssetHash(t.db, "a", "new-a", 5);
    await storeAssetHash(t.db, "b", "new-b", 5);
    expect(await stateOf(t, "a")).toBe("pending");
    expect(await stateOf(t, "b")).toBe("pending");
  });

  it("leaves the row alone when the album is excluded or the mirror has the new hash", async () => {
    await backedUp(t, "a", 2, "done");
    await backedUp(t, "b", 1, "done");
    await seedRemotePhotos(t.db, [remotePhoto({ imageHash: "new-b" })]);
    await storeAssetHash(t.db, "a", "new-a", 5);
    await storeAssetHash(t.db, "b", "new-b", 5);
    expect(await stateOf(t, "a")).toBe("done");
    expect(await stateOf(t, "b")).toBe("done");
  });

  it("re-pends an edited asset whose bytes are in iCloud when its hash is deferred", async () => {
    await backedUp(t, "a", 1, "done");
    await deferAssetHash(t.db, "a", 5);
    expect(await stateOf(t, "a")).toBe("pending");
    expect(await uploadWindowCandidates(t.db, 5, 4, "all")).toEqual(["a"]);
  });

  it("does not re-pend an iCloud-only photo whose modification is older than its queue row", async () => {
    await backedUp(t, "a", 1, "done");
    await t.db.run(sql`UPDATE local_asset SET modified_at = 0 WHERE id = 'a'`);
    await t.db.run(sql`UPDATE upload_queue SET enqueued_at = 10 WHERE asset_id = 'a'`);
    await deferAssetHash(t.db, "a", 20);
    expect(await stateOf(t, "a")).toBe("done");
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
    expect((await albumMembersNotSeen(t.db, "cam", 2)).sort()).toEqual(["a", "c"]);
  });
});
