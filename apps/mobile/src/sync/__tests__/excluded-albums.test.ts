import { sql } from "drizzle-orm";
import { createTestDb, type TestDb } from "@librephotos/local-db/testing";
import {
  ALBUM_UNKNOWN_RETRY_MS,
  enqueueBackups,
  heldUploadCount,
  releaseHeldUploads,
  requestMediaDiff,
  setAlbumBackupSelection,
  uploadWindowCandidates,
} from "@librephotos/local-db";
import { LIBRARY_ALBUM_ID, syncDeviceMedia } from "@/sync/device/media-sync";
import { runHashPass } from "@/sync/device/hasher";
import { runUploadItem } from "@/sync/upload/worker";
import { createExcludedAlbumCheck } from "@/sync/upload/selection";
import { enqueueSharedUploads } from "@/sync/upload/shared";
import type { UploadCompleteInput, UploadFileInput, UploadTransport } from "@/sync/upload/transport";
import type { MediaAsset } from "@/sync/device/types";
import { asset, FakeHasher, FakeMedia } from "@/sync/device/__tests__/fake-media";

const USER = 7;
const noYield = async () => undefined;

class Server implements UploadTransport {
  uploads: string[] = [];
  onExists: (() => Promise<void>) | null = null;
  async exists() {
    await this.onExists?.();
    return false;
  }
  async uploadFile(input: UploadFileInput) {
    this.uploads.push(input.assetId);
    return { uploadId: `up-${input.assetId}`, md5: `md5:${input.assetId}` };
  }
  async complete(input: UploadCompleteInput) {
    return { photoId: `photo-${input.uploadId}` };
  }
}

function photos(prefix: string, count: number, from: number): MediaAsset[] {
  return Array.from({ length: count }, (_, i) =>
    asset(`${prefix}${String(i).padStart(3, "0")}`, { creationTime: from === 0 ? 0 : from + i, modificationTime: 1 })
  );
}

async function links(t: TestDb, albumId: string): Promise<string[]> {
  return (
    await t.db.all<{ id: string }>(
      sql`SELECT asset_id AS id FROM local_album_asset WHERE album_id = ${albumId} ORDER BY asset_id`
    )
  ).map((r) => r.id);
}

async function queued(t: TestDb): Promise<string[]> {
  return (
    await t.db.all<{ id: string }>(
      sql`SELECT asset_id AS id FROM upload_queue WHERE state NOT IN ('done', 'skipped_exists') ORDER BY asset_id`
    )
  ).map((r) => r.id);
}

describe("photos of an album excluded from backup", () => {
  let t: TestDb;
  let media: FakeMedia;
  let server: Server;
  const hasher = new FakeHasher();

  const scan = (now: number, budget = 100) =>
    syncDeviceMedia(t.db, media, { now, pageSize: 50, maxAssetsPerRun: budget, yield: noYield });

  const scanAll = async (now: number) => {
    for (let run = 0; run < 100; run += 1) if ((await scan(now)).complete) return;
    throw new Error("the scan pass did not finish");
  };

  const upload = (assetId: string, now = 1) =>
    runUploadItem(t.db, assetId, {
      userId: USER,
      transport: server,
      inExcludedAlbum: createExcludedAlbumCheck(t.db, media),
      now: () => now,
    });

  const backUpEverythingQueued = async () => {
    await runHashPass(t.db, hasher, { userId: USER, now: 1, yield: noYield });
    await enqueueBackups(t.db, 1);
    for (const id of await queued(t)) await upload(id);
  };

  beforeEach(async () => {
    t = createTestDb();
    media = new FakeMedia();
    server = new Server();
    media.setAlbum("cam", "Camera", photos("c", 20, 9_000));
    media.setAlbum("priv", "Private", photos("p", 300, 1_000));
    await scanAll(1);
    await setAlbumBackupSelection(t.db, LIBRARY_ALBUM_ID, 1);
    await setAlbumBackupSelection(t.db, "priv", 2);
    await requestMediaDiff(t.db);
  });
  afterEach(() => t.close());

  const changePrivate = (change: (list: MediaAsset[]) => MediaAsset[]) =>
    media.setAlbum("priv", "Private", change(media.albums.get("priv")?.assets ?? []));

  const expectOnlyCameraBackedUp = async () => {
    await backUpEverythingQueued();
    expect(server.uploads.filter((id) => !id.startsWith("c"))).toEqual([]);
    expect(server.uploads).toHaveLength(20);
  };

  it.each([
    ["between two jobs", 100],
    ["inside one job", 100_000],
  ])("stay linked to it when a photo is deleted and another is added while the diff reads the album, %s", async (_, budget) => {
    let privatePages = 0;
    media.afterQuery = (query) => {
      if (query.albumId !== "priv" || query.createdAfter != null) return;
      privatePages += 1;
      if (privatePages === 4) changePrivate((list) => [...list.filter((a) => a.id !== "p010"), asset("p999", { creationTime: 8_000 })]);
    };
    for (let run = 0; run < 100; run += 1) if ((await scan(2, budget)).complete) break;

    expect(privatePages).toBeGreaterThan(4);
    const linked = await links(t, "priv");
    expect(linked.filter((id) => id !== "p010" && id !== "p999")).toHaveLength(299);
    await expectOnlyCameraBackedUp();
  });

  const privateGone = () => {
    const moved = media.albums.get("priv")?.assets ?? [];
    media.albums.delete("priv");
    media.setAlbum("cam", "Camera", [...(media.albums.get("cam")?.assets ?? []), ...moved]);
  };

  it("follow the albums they are in now once the excluded album is gone from the phone", async () => {
    privateGone();
    await requestMediaDiff(t.db);
    await scanAll(2);

    expect(await links(t, "priv")).toEqual([]);
    const kept = await t.db.get<{ backup_selection: number }>(sql`SELECT backup_selection FROM local_album WHERE id = 'priv'`);
    expect(kept.backup_selection).toBe(2);
    await backUpEverythingQueued();
    expect(server.uploads).toHaveLength(320);
  });

  it("stay excluded while the phone cannot say whether the album is gone", async () => {
    privateGone();
    media.albumLookupError = new Error("busy");
    await requestMediaDiff(t.db);
    await scanAll(2);

    expect(await links(t, "priv")).toHaveLength(300);
    await expectOnlyCameraBackedUp();
  });

  it("stay excluded when access shrank to selected photos", async () => {
    privateGone();
    media.permission = { granted: true, canAskAgain: true, accessPrivileges: "limited" };
    await requestMediaDiff(t.db);
    await scanAll(2);

    expect(await links(t, "priv")).toHaveLength(300);
  });

  it("are excluded again when an album with the same id comes back", async () => {
    privateGone();
    await requestMediaDiff(t.db);
    await scanAll(2);
    media.setAlbum("priv", "Private", [asset("p999", { creationTime: 20_000, modificationTime: 1 })]);
    await requestMediaDiff(t.db);
    await scanAll(3);

    await backUpEverythingQueued();
    expect(await links(t, "priv")).toEqual(["p999"]);
    expect(server.uploads).not.toContain("p999");
    expect(server.uploads).toHaveLength(320);
  });

  it("stay linked to it after a single delete between two pages of one job", async () => {
    let privatePages = 0;
    media.afterQuery = (query) => {
      if (query.albumId !== "priv" || query.createdAfter != null) return;
      privatePages += 1;
      if (privatePages === 4) changePrivate((list) => list.filter((a) => a.id !== "p010"));
    };
    await scan(2, 100_000);

    expect((await links(t, "priv")).filter((id) => id !== "p010")).toHaveLength(299);
    await expectOnlyCameraBackedUp();
  });

  it("are not uploaded when the album was excluded after they were queued, and are queued again when it is selected", async () => {
    await setAlbumBackupSelection(t.db, "priv", 0);
    await scanAll(2);
    await runHashPass(t.db, hasher, { userId: USER, now: 1, yield: noYield });
    await enqueueBackups(t.db, 1);
    expect(await queued(t)).toContain("p100");

    await setAlbumBackupSelection(t.db, "priv", 2);
    await upload("p100");
    expect(server.uploads).toEqual([]);
    expect(await queued(t)).not.toContain("p100");

    await setAlbumBackupSelection(t.db, "priv", 0);
    await enqueueBackups(t.db, 2);
    await upload("p100");
    expect(server.uploads).toEqual(["p100"]);
  });

  it("are not uploaded when the album is excluded while the server is asked whether it has the photo", async () => {
    await setAlbumBackupSelection(t.db, "priv", 0);
    await scanAll(2);
    await runHashPass(t.db, hasher, { userId: USER, now: 1, yield: noYield });
    await enqueueBackups(t.db, 1);
    server.onExists = () => setAlbumBackupSelection(t.db, "priv", 2);

    await upload("p100");

    expect(server.uploads).toEqual([]);
    expect(await queued(t)).not.toContain("p100");
  });

  it("are not uploaded when the scan has seen them in the library but not yet in the album", async () => {
    changePrivate((list) => [...list, ...photos("n", 120, 10_000)]);
    await scan(2, 60);
    expect(await links(t, LIBRARY_ALBUM_ID)).toContain("n000");
    expect(await links(t, "priv")).not.toContain("n000");

    await backUpEverythingQueued();

    expect(server.uploads.filter((id) => !id.startsWith("c"))).toEqual([]);
    expect(await links(t, "priv")).toContain("n000");
  });

  it("do not hold back a photo shared to LibrePhotos, and neither does a photo library that cannot answer", async () => {
    const shared = { id: "shared:file:///cache/x.jpg:0", uri: "file:///cache/x.jpg" };
    await enqueueSharedUploads(t.db, [shared], 1);
    await runHashPass(t.db, hasher, { userId: USER, now: 1, yield: noYield });
    media.locateError = new Error("photo library unavailable");

    await upload(shared.id);

    expect(server.uploads).toEqual([shared.id]);
  });

  it("are held back without using up an attempt while the photo library cannot answer, and the others go on", async () => {
    await scanAll(2);
    await runHashPass(t.db, hasher, { userId: USER, now: 1, yield: noYield });
    await enqueueBackups(t.db, 1);
    const locate = media.locate.bind(media);
    let silent = true;
    media.locate = (id, albumIds) =>
      silent && id === "c001" ? Promise.reject(new Error("photo library unavailable")) : locate(id, albumIds);
    const ready = async (now: number) => await uploadWindowCandidates(t.db, now, 100, "all");

    for (let round = 0; round < 7; round += 1) {
      const now = 1 + round * ALBUM_UNKNOWN_RETRY_MS;
      expect(await ready(now)).toContain("c001");
      const res = await upload("c001", now);
      expect(res).toEqual({ uploaded: false, skipped: false, failed: false, held: true });
      expect(await ready(now + ALBUM_UNKNOWN_RETRY_MS - 1)).not.toContain("c001");
    }
    const held = await t.db.get<{ state: string; attempts: number }>(
      sql`SELECT state, attempts FROM upload_queue WHERE asset_id = 'c001'`
    );
    expect(held).toEqual({ state: "pending", attempts: 0 });
    expect(await heldUploadCount(t.db)).toBe(1);
    await upload("c002");
    expect(server.uploads).toEqual(["c002"]);

    await releaseHeldUploads(t.db);
    silent = false;
    expect(await ready(1)).toContain("c001");
    await upload("c001");
    expect(server.uploads).toEqual(["c002", "c001"]);
    expect(await heldUploadCount(t.db)).toBe(0);
  });

  it("back up an edit made while the album was excluded, once it is selected again", async () => {
    await setAlbumBackupSelection(t.db, "priv", 0);
    await scanAll(2);
    await runHashPass(t.db, hasher, { userId: USER, now: 1, yield: noYield });
    await enqueueBackups(t.db, 1);
    await upload("p100");
    await setAlbumBackupSelection(t.db, "priv", 2);

    changePrivate((list) => list.map((a) => (a.id === "p100" ? { ...a, modificationTime: 77 } : a)));
    await requestMediaDiff(t.db);
    await scanAll(3);
    const edited = new FakeHasher();
    edited.map.set("p100", "edited");
    await runHashPass(t.db, edited, { userId: USER, now: 3, yield: noYield });
    await enqueueBackups(t.db, 3);
    expect(await queued(t)).not.toContain("p100");

    await setAlbumBackupSelection(t.db, "priv", 0);
    await enqueueBackups(t.db, 4);
    expect(await queued(t)).toContain("p100");
  });
});

describe("a photo the diff did not read", () => {
  let t: TestDb;
  let media: FakeMedia;
  beforeEach(async () => {
    t = createTestDb();
    media = new FakeMedia();
    media.setAlbum("cam", "Camera", photos("c", 200, 1_000));
    await finish(1, 1_000);
  });
  afterEach(() => t.close());

  const scan = (now: number, budget: number) =>
    syncDeviceMedia(t.db, media, { now, pageSize: 50, maxAssetsPerRun: budget, yield: noYield });
  const finish = async (now: number, budget: number) => {
    for (let run = 1; run <= 200; run += 1) if ((await scan(now, budget)).complete) return run;
    throw new Error("the scan pass did not finish");
  };
  const library = () => links(t, LIBRARY_ALBUM_ID);

  it("stays when the photo library cannot answer, and goes once it can", async () => {
    media.setAlbum("cam", "Camera", photos("c", 200, 1_000).slice(1));
    media.locateError = new Error("busy");
    await requestMediaDiff(t.db);
    await finish(2, 1_000);
    expect(await library()).toContain("c000");

    media.locateError = null;
    await requestMediaDiff(t.db);
    await finish(3, 1_000);
    expect(await library()).not.toContain("c000");
  });

  it("is settled in budgeted steps when many were deleted, each asked about once", async () => {
    media.setAlbum("cam", "Camera", photos("c", 200, 1_000).slice(180));
    await requestMediaDiff(t.db);
    const runs = await finish(2, 30);

    expect(await library()).toHaveLength(20);
    expect(runs).toBeLessThan(25);
    expect(media.located.length).toBeLessThanOrEqual(2 * 180);
  });

  it("keeps its edit when its date was moved to a place the diff had already read", async () => {
    let pages = 0;
    media.afterQuery = (query) => {
      if (query.createdAfter != null || query.first === 1) return;
      pages += 1;
      if (pages === 1) {
        media.setAlbum(
          "cam",
          "Camera",
          photos("c", 200, 1_000).map((a) => (a.id === "c150" ? { ...a, creationTime: 10, modificationTime: 99 } : a))
        );
      }
    };
    await requestMediaDiff(t.db);
    await finish(2, 1_000);

    expect(await library()).toHaveLength(200);
    const row = await t.db.get<{ modified_at: number }>(sql`SELECT modified_at FROM local_asset WHERE id = 'c150'`);
    expect(row.modified_at).toBe(99);
  });

  it("keeps its stored size when only the lookup measures the photo differently", async () => {
    const locate = media.locate.bind(media);
    media.locate = async (id, albumIds) => {
      const found = await locate(id, albumIds);
      return found?.asset ? { ...found, asset: { ...found.asset, width: 1, height: 2 } } : found;
    };
    let pages = 0;
    media.afterQuery = (query) => {
      if (query.createdAfter != null || query.first === 1) return;
      pages += 1;
      if (pages === 1) media.setAlbum("cam", "Camera", photos("c", 200, 1_000).slice(1));
    };
    await requestMediaDiff(t.db);
    await finish(2, 1_000);

    expect(media.located).toContain("c050");
    const row = await t.db.get<{ width: number }>(sql`SELECT width FROM local_asset WHERE id = 'c050'`);
    expect(row.width).toBe(100);
  });

  it("is not unlinked when access to the photo library shrank while it was being looked for", async () => {
    media.setAlbum("cam", "Camera", photos("c", 200, 1_000).slice(1));
    media.afterQuery = () => {
      media.permission = { granted: true, canAskAgain: true, accessPrivileges: "limited" };
    };
    await requestMediaDiff(t.db);
    await expect(scan(2, 1_000)).rejects.toThrow("access changed");
    expect(await library()).toContain("c000");
  });

  it("finishes the round even when the album changes before every run", async () => {
    let list = photos("u", 400, 0);
    media.setAlbum("cam", "Camera", list);
    await requestMediaDiff(t.db);
    await finish(2, 1_000);

    await requestMediaDiff(t.db);
    let runs = 0;
    for (; runs < 100; runs += 1) {
      if ((await scan(3, 20)).complete) break;
      list = list.slice(1);
      media.setAlbum("cam", "Camera", list);
    }
    expect(runs).toBeLessThan(80);
    expect((await library()).filter((id) => id >= "u100")).toHaveLength(300);
  });

  it("does not let a deleted album take over the whole library on iOS", async () => {
    media.cursorKind = "assetId";
    media.setAlbum("trip", "Trip", photos("t", 60, 5_000));
    await requestMediaDiff(t.db);
    await finish(2, 1_000);
    await requestMediaDiff(t.db);
    expect((await scan(3, 100)).complete).toBe(false);
    media.setAlbum("other", "Other", photos("t", 60, 5_000));
    media.albums.delete("trip");

    let rejected = 0;
    for (let run = 0; run < 50; run += 1) {
      try {
        if ((await scan(4, 100)).complete) break;
      } catch {
        rejected += 1;
      }
    }
    expect(rejected).toBe(1);
    expect((await links(t, "trip")).filter((id) => id.startsWith("c"))).toEqual([]);
  });
});
