import { sql } from "drizzle-orm";
import {
  createTestDb,
  insertLocalAlbum,
  insertLocalAsset,
  remotePhoto,
  seedRemotePhotos,
  type TestDb,
} from "@librephotos/local-db/testing";
import {
  enqueueBackups,
  forgetUploads,
  getBackupConfig,
  getMediaScanPass,
  isSharedUpload,
  markFailed,
  MAX_ATTEMPTS,
  requestMediaDiff,
  withdrawUnselectedUploads,
} from "@librephotos/local-db";
import { syncDeviceMedia, LIBRARY_ALBUM_ID, MEDIA_DIFF_INTERVAL_MS } from "@/sync/device/media-sync";
import { runHashPass } from "@/sync/device/hasher";
import { runUploadItem } from "@/sync/upload/worker";
import { makeUploadGate, type DeviceProbe, type DeviceState } from "@/sync/upload/gate";
import { enqueueSharedUploads } from "@/sync/upload/shared";
import { createJobHandlers, enqueueUploadWindow } from "@/sync/jobs/handlers";
import { syncAll } from "@/sync/orchestrator";
import { applyPhotosPage } from "@/sync/remote/applier";
import type { JobContext } from "@/sync/jobs/worker";
import { FakeSource, emptyStore } from "@/sync/__tests__/fake-source";
import type { UploadCompleteInput, UploadFileInput, UploadTransport } from "@/sync/upload/transport";
import { FakeHasher, FakeMedia, asset } from "@/sync/device/__tests__/fake-media";

const USER = 7;
const noYield = async () => undefined;

class Server implements UploadTransport {
  has = new Set<string>();
  uploads: UploadFileInput[] = [];
  bytes = new Map<string, string>();
  async exists(hash: string) {
    return this.has.has(hash);
  }
  async uploadFile(input: UploadFileInput) {
    this.uploads.push(input);
    return { uploadId: `up-${input.assetId}-${this.uploads.length}`, md5: this.bytes.get(input.assetId) ?? `md5:${input.assetId}` };
  }
  async complete(input: UploadCompleteInput) {
    this.has.add(input.md5 + String(USER));
    return { photoId: `photo-${input.uploadId}` };
  }
}

async function row(t: TestDb, id: string) {
  return await t.db.get<{ hash: string | null; modified_at: number; state: string | null } | undefined>(
    sql`SELECT la.hash AS hash, la.modified_at AS modified_at, uq.state AS state
        FROM local_asset la LEFT JOIN upload_queue uq ON uq.asset_id = la.id WHERE la.id = ${id}`
  );
}

async function backupPass(t: TestDb, media: FakeMedia, hasher: FakeHasher, server: Server, now: number) {
  await requestMediaDiff(t.db, now);
  await syncDeviceMedia(t.db, media, { now, yield: noYield });
  await t.db.run(sql`UPDATE local_album SET backup_selection = 1 WHERE id = ${LIBRARY_ALBUM_ID}`);
  await runHashPass(t.db, hasher, { userId: USER, now, yield: noYield });
  await enqueueBackups(t.db, now);
  const ids = await t.db.all<{ asset_id: string }>(
    sql`SELECT asset_id FROM upload_queue WHERE state IN ('pending', 'failed') ORDER BY asset_id`
  );
  for (const { asset_id } of ids) {
    await runUploadItem(t.db, asset_id, {
      userId: USER,
      transport: server,
      materialize: (a) => hasher.materialize(a),
      now: () => now,
    });
  }
}

function ctxFor(t: TestDb): JobContext {
  return {
    db: t.db,
    job: {
      id: 1,
      kind: "hash_batch",
      payload: null,
      dedupe_key: "hash_batch",
      state: "running",
      priority: 0,
      attempts: 1,
      next_attempt_at: 0,
      created_at: 0,
      started_at: 0,
      finished_at: null,
      last_error: null,
    },
    now: 3,
    log: () => undefined,
  };
}

describe("camera-roll backup sees every change", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  it("backs up an edit that keeps the library size", async () => {
    const media = new FakeMedia();
    const hasher = new FakeHasher();
    const server = new Server();
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime: 100 })]);
    hasher.map.set("a1", "v1");
    server.bytes.set("a1", "v1");
    await backupPass(t, media, hasher, server, 1_000);

    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime: 500 })]);
    hasher.map.set("a1", "v2");
    server.bytes.set("a1", "v2");
    await backupPass(t, media, hasher, server, 2_000);

    expect(await row(t, "a1")).toEqual({ hash: `v2${USER}`, modified_at: 500, state: "done" });
    expect(server.has.has(`v2${USER}`)).toBe(true);
  });

  it("sees a delete plus an older-dated add in one interval", async () => {
    const media = new FakeMedia();
    const server = new Server();
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100 }), asset("a2", { creationTime: 300 })]);
    await backupPass(t, media, new FakeHasher(), server, 1_000);

    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100 }), asset("a3", { creationTime: 200 })]);
    await backupPass(t, media, new FakeHasher(), server, 2_000);

    expect(await row(t, "a2")).toBeUndefined();
    expect((await row(t, "a3"))?.state).toBe("done");
    expect(server.uploads.map((u) => u.assetId)).toEqual(["a1", "a2", "a3"]);
  });

  it("keeps a done row done when the new hash is one the mirror already has", async () => {
    const media = new FakeMedia();
    const server = new Server();
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime: 100 })]);
    await backupPass(t, media, new FakeHasher(), server, 1_000);
    await seedRemotePhotos(t.db, [remotePhoto({ imageHash: `md5:a1${USER}`, ownerId: USER })]);

    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime: 500 })]);
    await backupPass(t, media, new FakeHasher(), server, 2_000);

    expect((await row(t, "a1"))?.state).toBe("done");
    expect(server.uploads).toHaveLength(1);
  });

  it("finishes a diff the budget cuts short, resuming from the stored round", async () => {
    const media = new FakeMedia();
    const library = Array.from({ length: 90 }, (_, i) => asset(`p${String(i).padStart(3, "0")}`, { creationTime: 1_000 + i }));
    media.setAlbum("cam", "Camera", library);
    for (let chunk = 0; chunk < 20; chunk += 1) {
      if ((await syncDeviceMedia(t.db, media, { now: 1, pageSize: 10, maxAssetsPerRun: 25, yield: noYield })).complete) break;
    }

    media.setAlbum("cam", "Camera", [...library.slice(1), asset("late", { creationTime: 10 })]);
    await requestMediaDiff(t.db, 2);
    const first = await syncDeviceMedia(t.db, media, { now: 2, pageSize: 10, maxAssetsPerRun: 25, yield: noYield });
    expect(first.complete).toBe(false);
    expect(await getMediaScanPass(t.db)).toContain("rounds");
    media.queries = [];
    const runs: boolean[] = [];
    for (let chunk = 0; chunk < 40; chunk += 1) {
      const res = await syncDeviceMedia(t.db, media, { now: 3, pageSize: 10, maxAssetsPerRun: 25, yield: noYield });
      runs.push(res.complete);
      if (res.complete) break;
    }

    expect(runs.at(-1)).toBe(true);
    expect(media.queries.filter((q) => q.albumId == null && q.after == null && q.createdAfter == null && q.first > 1)).toEqual([]);
    expect(await row(t, "p000")).toBeUndefined();
    expect(await row(t, "late")).toBeDefined();
    expect(await getMediaScanPass(t.db)).toBeNull();
  });

  it("gets through more photos sharing one creation time than a run may read, and unlinks a deleted one", async () => {
    const media = new FakeMedia();
    media.permission = { granted: true, canAskAgain: true, accessPrivileges: "limited" };
    const burst = Array.from({ length: 250 }, (_, i) => asset(`b${String(i).padStart(3, "0")}`, { creationTime: 5_000 }));
    media.setAlbum("cam", "Camera", burst);
    for (let run = 0; run < 10; run += 1) {
      if ((await syncDeviceMedia(t.db, media, { now: 1, pageSize: 50, maxAssetsPerRun: 100, yield: noYield })).complete) break;
    }
    expect(await row(t, "b123")).toBeDefined();

    media.setAlbum("cam", "Camera", burst.filter((a) => a.id !== "b123"));
    await requestMediaDiff(t.db, 2);
    const runs: boolean[] = [];
    for (let run = 0; run < 10; run += 1) {
      const res = await syncDeviceMedia(t.db, media, { now: 3, pageSize: 50, maxAssetsPerRun: 100, yield: noYield });
      runs.push(res.complete);
      if (res.complete) break;
    }

    expect(runs).toEqual([false, false, true]);
    expect(await row(t, "b123")).toBeUndefined();
    expect(await row(t, "b200")).toBeDefined();
  });

  it("keeps photos without a creation time through a resumed diff and unlinks only the deleted one", async () => {
    const media = new FakeMedia();
    const undated = Array.from({ length: 30 }, (_, i) => asset(`u${String(i).padStart(2, "0")}`, { creationTime: 0, modificationTime: 1 }));
    const dated = Array.from({ length: 60 }, (_, i) => asset(`d${String(i).padStart(2, "0")}`, { creationTime: 1_000 + i }));
    media.setAlbum("cam", "Camera", [...undated, ...dated]);
    for (let run = 0; run < 20; run += 1) {
      if ((await syncDeviceMedia(t.db, media, { now: 1, pageSize: 10, maxAssetsPerRun: 25, yield: noYield })).complete) break;
    }

    media.setAlbum("cam", "Camera", [...undated.filter((a) => a.id !== "u07"), ...dated]);
    await requestMediaDiff(t.db, 2);
    for (let run = 0; run < 20; run += 1) {
      if ((await syncDeviceMedia(t.db, media, { now: 3, pageSize: 10, maxAssetsPerRun: 25, yield: noYield })).complete) break;
    }

    expect(await row(t, "u07")).toBeUndefined();
    const left = await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM local_asset WHERE id LIKE 'u%'`);
    expect(left.c).toBe(29);
    expect(await row(t, "d59")).toBeDefined();
  });

  it("reads a large album of undated photos about once per round, not once per run", async () => {
    const media = new FakeMedia();
    media.permission = { granted: true, canAskAgain: true, accessPrivileges: "limited" };
    const undated = Array.from({ length: 1_000 }, (_, i) => asset(`u${String(i).padStart(4, "0")}`, { creationTime: 0, modificationTime: 1 }));
    media.setAlbum("cam", "Camera", undated);
    for (let run = 0; run < 40; run += 1) {
      if ((await syncDeviceMedia(t.db, media, { now: 1, pageSize: 50, maxAssetsPerRun: 50, yield: noYield })).complete) break;
    }

    media.setAlbum("cam", "Camera", undated.filter((a) => a.id !== "u0500"));
    await requestMediaDiff(t.db, 2);
    media.queries = [];
    let runs = 0;
    for (; runs < 60; runs += 1) {
      if ((await syncDeviceMedia(t.db, media, { now: 3, pageSize: 50, maxAssetsPerRun: 50, yield: noYield })).complete) break;
    }

    const read = media.queries.filter((q) => q.first > 1).reduce((sum, q) => sum + q.first, 0);
    expect(runs).toBeLessThan(25);
    expect(read).toBeLessThan(2_500);
    expect(await row(t, "u0500")).toBeUndefined();
    expect(await row(t, "u0999")).toBeDefined();
  });

  it("falls back to the creation time when the stored cursor no longer fits the album", async () => {
    const media = new FakeMedia();
    media.permission = { granted: true, canAskAgain: true, accessPrivileges: "limited" };
    const undated = Array.from({ length: 120 }, (_, i) => asset(`u${String(i).padStart(3, "0")}`, { creationTime: 0, modificationTime: 1 }));
    media.setAlbum("cam", "Camera", undated);
    for (let run = 0; run < 20; run += 1) {
      if ((await syncDeviceMedia(t.db, media, { now: 1, pageSize: 20, maxAssetsPerRun: 40, yield: noYield })).complete) break;
    }

    await requestMediaDiff(t.db, 2);
    expect((await syncDeviceMedia(t.db, media, { now: 3, pageSize: 20, maxAssetsPerRun: 40, yield: noYield })).complete).toBe(false);
    media.setAlbum("cam", "Camera", undated.filter((a) => a.id !== "u005"));
    for (let run = 0; run < 20; run += 1) {
      if ((await syncDeviceMedia(t.db, media, { now: 3, pageSize: 20, maxAssetsPerRun: 40, yield: noYield })).complete) break;
    }

    expect(await row(t, "u040")).toBeDefined();
    expect((await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM local_asset`)).c).toBe(120);

    await requestMediaDiff(t.db, 4);
    for (let run = 0; run < 20; run += 1) {
      if ((await syncDeviceMedia(t.db, media, { now: 5, pageSize: 20, maxAssetsPerRun: 40, yield: noYield })).complete) break;
    }
    expect(await row(t, "u005")).toBeUndefined();
    expect((await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM local_asset`)).c).toBe(119);
  });

  it("goes on when the photo the stored cursor names was deleted, which iOS answers with an error", async () => {
    const media = new FakeMedia();
    media.cursorKind = "assetId";
    media.permission = { granted: true, canAskAgain: true, accessPrivileges: "limited" };
    const undated = Array.from({ length: 120 }, (_, i) => asset(`u${String(i).padStart(3, "0")}`, { creationTime: 0, modificationTime: 1 }));
    media.setAlbum("cam", "Camera", undated);
    const scan = (now: number) =>
      syncDeviceMedia(t.db, media, { now, pageSize: 20, maxAssetsPerRun: 40, yield: noYield });
    for (let run = 0; run < 20; run += 1) if ((await scan(1)).complete) break;

    await requestMediaDiff(t.db, 2);
    expect((await scan(3)).complete).toBe(false);
    expect(await getMediaScanPass(t.db)).toContain('"after":"u039"');
    media.setAlbum("cam", "Camera", undated.filter((a) => a.id !== "u039"));

    const runs: boolean[] = [];
    for (let run = 0; run < 20 && runs.at(-1) !== true; run += 1) runs.push((await scan(3)).complete);

    expect(runs.at(-1)).toBe(true);
    expect(await row(t, "u040")).toBeDefined();
    expect((await t.db.get<{ c: number }>(sql`SELECT COUNT(*) AS c FROM local_asset WHERE id <> 'u039'`)).c).toBe(119);
  });

  it("diffs at most once a day unless a change is reported", async () => {
    const media = new FakeMedia();
    const server = new Server();
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime: 100 })]);
    await backupPass(t, media, new FakeHasher(), server, 1_000);
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime: 500 })]);

    media.queries = [];
    await syncDeviceMedia(t.db, media, { now: 2_000, yield: noYield });
    expect(media.queries.filter((q) => q.first > 1).every((q) => q.createdAfter != null)).toBe(true);
    expect((await row(t, "a1"))?.modified_at).toBe(100);

    await syncDeviceMedia(t.db, media, { now: 1_000 + MEDIA_DIFF_INTERVAL_MS, yield: noYield });
    expect((await row(t, "a1"))?.modified_at).toBe(500);
  });

  it("leaves an edited photo alone when its album is excluded from backup", async () => {
    const media = new FakeMedia();
    const server = new Server();
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime: 100 })]);
    await backupPass(t, media, new FakeHasher(), server, 1_000);
    await t.db.run(sql`UPDATE local_album SET backup_selection = 2 WHERE id = 'cam'`);

    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime: 500 })]);
    await requestMediaDiff(t.db, 2_000);
    await syncDeviceMedia(t.db, media, { now: 2_000, yield: noYield });
    const edited = new FakeHasher();
    edited.map.set("a1", "v2");
    await runHashPass(t.db, edited, { userId: USER, now: 2_000, yield: noYield });

    await enqueueBackups(t.db, 2_000);

    expect(await row(t, "a1")).toEqual({ hash: `v2${USER}`, modified_at: 500, state: null });
  });

  it("backs up an edit of a photo whose bytes are only in iCloud", async () => {
    const media = new FakeMedia();
    const server = new Server();
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime: 100 })]);
    await backupPass(t, media, new FakeHasher(), server, 1_000);

    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime: 5_000 })]);
    const hasher = new FakeHasher();
    hasher.remote.add("a1");
    await requestMediaDiff(t.db, 2_000);
    await syncDeviceMedia(t.db, media, { now: 2_000, yield: noYield });
    await runHashPass(t.db, hasher, { userId: USER, now: 2_000, yield: noYield });

    await enqueueBackups(t.db, 2_000);

    expect(await row(t, "a1")).toEqual({ hash: null, modified_at: 5_000, state: "pending" });
    expect((await enqueueUploadWindow(t.db, 2_000)).map((j) => j.payload?.assetId)).toEqual(["a1"]);
  });
});

describe("a video on the phone", () => {
  let t: TestDb;
  let media: FakeMedia;
  let server: Server;
  let hasher: FakeHasher;
  beforeEach(() => {
    t = createTestDb();
    media = new FakeMedia();
    server = new Server();
    hasher = new FakeHasher();
  });
  afterEach(() => t.close());

  const clip = (id: string) => asset(id, { type: "video", uri: `file:///${id}.mp4`, filename: `${id}.mp4`, creationTime: 200 });

  it("is uploaded from a selected album, hashed by the upload", async () => {
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100 }), clip("v1")]);
    await backupPass(t, media, hasher, server, 1_000);

    expect(server.uploads.map((u) => u.assetId)).toEqual(["a1", "v1"]);
    expect(server.uploads[1].type).toBe("video");
    expect(hasher.order).toEqual(["a1"]);
    expect(hasher.materialized).toEqual(["v1"]);
    expect(await row(t, "v1")).toEqual({ hash: `md5:v1${USER}`, modified_at: 200, state: "done" });
  });

  it("stays on the phone when its album is excluded", async () => {
    media.setAlbum("cam", "Camera", [clip("v1")]);
    media.setAlbum("priv", "Private", [clip("v1")]);
    await requestMediaDiff(t.db, 1_000);
    await syncDeviceMedia(t.db, media, { now: 1_000, yield: noYield });
    await t.db.run(sql`UPDATE local_album SET backup_selection = 2 WHERE id = 'priv'`);
    await backupPass(t, media, hasher, server, 2_000);

    expect(server.uploads).toEqual([]);
    expect(hasher.materialized).toEqual([]);
    expect((await row(t, "v1"))?.state).toBeNull();
  });

  it("is skipped without a transfer when the server already has it", async () => {
    media.setAlbum("cam", "Camera", [clip("v1")]);
    server.has.add(`md5:v1${USER}`);
    await backupPass(t, media, hasher, server, 1_000);

    expect(server.uploads).toEqual([]);
    expect(hasher.materialized).toEqual(["v1"]);
    expect((await row(t, "v1"))?.state).toBe("skipped_exists");
  });

  it("is sent again after it was edited, and not after its date alone changed", async () => {
    media.setAlbum("cam", "Camera", [clip("v1")]);
    await backupPass(t, media, hasher, server, 1_000);

    media.setAlbum("cam", "Camera", [asset("v1", { type: "video", uri: "file:///v1.mp4", creationTime: 200, modificationTime: 300 })]);
    await backupPass(t, media, hasher, server, 2_000);
    expect(server.uploads).toHaveLength(1);
    expect((await row(t, "v1"))?.state).toBe("done");

    media.setAlbum("cam", "Camera", [asset("v1", { type: "video", uri: "file:///v1.mp4", creationTime: 200, modificationTime: 400 })]);
    hasher.map.set("v1", "trimmed");
    server.bytes.set("v1", "trimmed");
    await backupPass(t, media, hasher, server, 3_000);
    expect(server.uploads).toHaveLength(2);
    expect(await row(t, "v1")).toEqual({ hash: `trimmed${USER}`, modified_at: 400, state: "done" });
  });
});

describe("a photo deleted on the server", () => {
  let t: TestDb;
  let media: FakeMedia;
  let server: Server;
  const hasher = new FakeHasher();
  beforeEach(async () => {
    t = createTestDb();
    media = new FakeMedia();
    server = new Server();
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime: 100 })]);
    await backupPass(t, media, hasher, server, 1_000);
    expect(server.uploads).toHaveLength(1);
    server.has.clear();
  });
  afterEach(() => t.close());

  const touch = (modificationTime: number) =>
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime })]);

  it("does not come back when only its date changed on the phone", async () => {
    touch(500);
    await backupPass(t, media, hasher, server, 2_000);

    expect(server.uploads).toHaveLength(1);
    expect((await row(t, "a1"))?.state).toBe("done");
  });

  it("does not come back when its album is deselected, its date changes and the album is selected again", async () => {
    await t.db.run(sql`UPDATE local_album SET backup_selection = 0 WHERE id = ${LIBRARY_ALBUM_ID}`);
    await withdrawUnselectedUploads(t.db);
    touch(500);
    await backupPass(t, media, hasher, server, 2_000);
    expect(server.uploads).toHaveLength(1);
  });

  it("does not come back when its original had to be fetched from iCloud to look at it", async () => {
    touch(500);
    const remote = new FakeHasher();
    remote.remote.add("a1");
    await requestMediaDiff(t.db, 2_000);
    await syncDeviceMedia(t.db, media, { now: 2_000, yield: noYield });
    await runHashPass(t.db, remote, { userId: USER, now: 2_000, yield: noYield });
    await enqueueBackups(t.db, 2_000);

    const res = await runUploadItem(t.db, "a1", {
      userId: USER,
      transport: server,
      materialize: (a) => remote.materialize(a),
      now: () => 2_000,
    });

    expect(remote.materialized).toEqual(["a1"]);
    expect(res.skipped).toBe(true);
    expect(server.uploads).toHaveLength(1);
    const settled = await t.db.get<{ state: string; server_ready_at: number | null }>(
      sql`SELECT state, server_ready_at FROM upload_queue WHERE asset_id = 'a1'`
    );
    expect(settled).toEqual({ state: "done", server_ready_at: 2_000 });
  });

  it("is uploaded again once the photo itself was edited", async () => {
    touch(500);
    const edited = new FakeHasher();
    edited.map.set("a1", "v2");
    server.bytes.set("a1", "v2");
    await backupPass(t, media, edited, server, 2_000);
    expect(server.uploads).toHaveLength(2);
  });
});

describe("a photo the server had before this phone backed it up", () => {
  let t: TestDb;
  let media: FakeMedia;
  let server: Server;
  const hasher = new FakeHasher();
  const known = remotePhoto({ imageHash: `md5:a1${USER}` });
  const deleteThere = (now: number) =>
    applyPhotosPage(t.db, { v: 1, items: [], tombstones: [known.id], next_cursor: null, server_time: "0" }, now);
  const touch = (modificationTime: number) =>
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100, modificationTime })]);
  beforeEach(() => {
    t = createTestDb();
    media = new FakeMedia();
    server = new Server();
    touch(100);
  });
  afterEach(() => t.close());

  it("stays deleted after it is deleted on the server", async () => {
    await seedRemotePhotos(t.db, [known]);
    await backupPass(t, media, hasher, server, 1_000);
    await deleteThere(1_500);
    await backupPass(t, media, hasher, server, 2_000);

    expect(server.uploads).toHaveLength(0);
  });

  it("stays deleted when its date changed on the phone before the server deleted it", async () => {
    await requestMediaDiff(t.db, 500);
    await syncDeviceMedia(t.db, media, { now: 500, yield: noYield });
    await runHashPass(t.db, hasher, { userId: USER, now: 500, yield: noYield });
    await seedRemotePhotos(t.db, [known]);
    touch(500);
    await requestMediaDiff(t.db, 1_000);
    await syncDeviceMedia(t.db, media, { now: 1_000, yield: noYield });
    await deleteThere(1_500);
    await backupPass(t, media, hasher, server, 2_000);

    expect(server.uploads).toHaveLength(0);
  });

  it("is uploaded once the photo itself was edited", async () => {
    await seedRemotePhotos(t.db, [known]);
    await backupPass(t, media, hasher, server, 1_000);
    await deleteThere(1_500);
    touch(500);
    const edited = new FakeHasher();
    edited.map.set("a1", "v2");
    await backupPass(t, media, edited, server, 2_000);

    expect(server.uploads).toHaveLength(1);
  });
});

describe("a server that lost photos the phone backed up", () => {
  let t: TestDb;
  let media: FakeMedia;
  let server: Server;
  const hasher = new FakeHasher();
  const syncWith = (instance: string) =>
    syncAll(t.db, new FakeSource(emptyStore(), { counts: { database_id: instance } }));

  beforeEach(async () => {
    t = createTestDb();
    media = new FakeMedia();
    server = new Server();
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100 }), asset("a2", { creationTime: 200 })]);
    await syncWith("db-1");
    await backupPass(t, media, hasher, server, 1_000);
    expect(server.uploads).toHaveLength(2);
  });
  afterEach(() => t.close());

  it("gets a photo again that the server had before the phone backed it up, after a new install", async () => {
    media.setAlbum("cam", "Camera", [asset("a1", { creationTime: 100 }), asset("a2", { creationTime: 200 }), asset("a3", { creationTime: 300 })]);
    await seedRemotePhotos(t.db, [remotePhoto({ imageHash: `md5:a3${USER}` })]);
    await backupPass(t, media, hasher, server, 1_500);
    expect(server.uploads).toHaveLength(2);
    server.has.clear();
    await t.db.run(sql`DELETE FROM remote_photo`);
    await syncWith("db-2");
    await backupPass(t, media, hasher, server, 2_000);

    expect(server.uploads.map((u) => u.assetId)).toEqual(["a1", "a2", "a1", "a2", "a3"]);
  });

  it("gets the photos again after the server was installed anew at the same address", async () => {
    server.has.clear();
    server.has.add(`md5:a2${USER}`);
    await syncWith("db-2");
    await backupPass(t, media, hasher, server, 2_000);

    expect(server.uploads.map((u) => u.assetId)).toEqual(["a1", "a2", "a1"]);
    expect((await row(t, "a1"))?.state).toBe("done");
    expect((await row(t, "a2"))?.state).toBe("skipped_exists");
  });

  it("keeps what it sent while the server stays the same", async () => {
    server.has.clear();
    await syncWith("db-1");
    await backupPass(t, media, hasher, server, 2_000);

    expect(server.uploads).toHaveLength(2);
  });

  it("sends the missing photos again when asked to check all photos after a restore", async () => {
    server.has.clear();
    server.has.add(`md5:a2${USER}`);
    await syncWith("db-1");
    await forgetUploads(t.db);
    await backupPass(t, media, hasher, server, 2_000);

    expect(server.uploads.map((u) => u.assetId)).toEqual(["a1", "a2", "a1"]);
  });
});

describe("the upload attempt cap", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  it("stops sending an item the server refused MAX_ATTEMPTS times", async () => {
    await insertLocalAsset(t.db, { id: "a1", hash: "abc7" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a1"] });
    await enqueueBackups(t.db, 0);
    for (let i = 0; i < MAX_ATTEMPTS; i += 1) await markFailed(t.db, "a1", "HTTP 400", 0, 1);
    const server = new Server();
    const far = 10 ** 12;

    expect(await enqueueUploadWindow(t.db, far)).toEqual([]);
    const res = await runUploadItem(t.db, "a1", { userId: USER, transport: server, now: () => far });

    expect(res).toEqual({ uploaded: false, skipped: false, failed: false });
    expect(server.uploads).toHaveLength(0);
  });
});

class Probe implements DeviceProbe {
  state: DeviceState = { onWifi: true, online: true, charging: true };
  listeners = new Set<() => void>();
  async read() {
    return this.state;
  }
  onChange(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
  move(state: Partial<DeviceState>) {
    this.state = { ...this.state, ...state };
    for (const l of this.listeners) l();
  }
}

describe("the Wi-Fi-only gate around the transfer", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await insertLocalAsset(t.db, { id: "a1", hash: "h7" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["a1"] });
    await enqueueBackups(t.db, 0);
  });
  afterEach(() => t.close());

  it("re-reads the gate right before the transfer starts", async () => {
    const probe = new Probe();
    const gate = makeUploadGate({ wifiOnly: true, chargingOnly: false }, probe);
    const server = new Server();
    server.exists = async () => {
      probe.state = { ...probe.state, onWifi: false };
      return false;
    };

    const res = await runUploadItem(t.db, "a1", { userId: USER, transport: server, gate, now: () => 1 });

    expect(res.gated).toBe("wifi_required");
    expect(server.uploads).toHaveLength(0);
    expect((await row(t, "a1"))?.state).toBe("pending");
  });

  it("counts no attempt when the transfer fails because the phone just left Wi-Fi", async () => {
    const probe = new Probe();
    const gate = makeUploadGate({ wifiOnly: true, chargingOnly: false }, probe);
    const server = new Server();
    server.uploadFile = async () => {
      probe.state = { ...probe.state, onWifi: false };
      throw new Error("The network connection was lost.");
    };

    const res = await runUploadItem(t.db, "a1", { userId: USER, transport: server, gate, now: () => 1 });

    expect(res.gated).toBe("wifi_required");
    const queue = await t.db.get<{ state: string; attempts: number }>(
      sql`SELECT state, attempts FROM upload_queue WHERE asset_id = 'a1'`
    );
    expect(queue).toEqual({ state: "pending", attempts: 0 });
  });

  it("stops a transfer when the phone leaves Wi-Fi and leaves the row pending", async () => {
    const probe = new Probe();
    const gate = makeUploadGate({ wifiOnly: true, chargingOnly: false }, probe);
    const server = new Server();
    let stopped = false;
    server.uploadFile = (input) =>
      new Promise((_resolve, reject) => {
        input.signal?.addEventListener("abort", () => {
          stopped = true;
          reject(new Error("upload stopped"));
        });
        probe.move({ onWifi: false });
      });

    const res = await runUploadItem(t.db, "a1", { userId: USER, transport: server, gate, now: () => 1 });

    expect(stopped).toBe(true);
    expect(res).toEqual({ uploaded: false, skipped: false, failed: false, gated: "wifi_required" });
    const queue = await t.db.get<{ state: string; attempts: number }>(
      sql`SELECT state, attempts FROM upload_queue WHERE asset_id = 'a1'`
    );
    expect(queue).toEqual({ state: "pending", attempts: 0 });
    expect(probe.listeners.size).toBe(0);
  });
});

describe("Share to LibrePhotos", () => {
  let t: TestDb;
  beforeEach(() => (t = createTestDb()));
  afterEach(() => t.close());

  const shared = { id: "shared:file:///cache/x.jpg:0", uri: "file:///cache/x.jpg" };

  it("opens an upload job for a shared photo while backup is off", async () => {
    expect((await getBackupConfig(t.db)).enabled).toBe(false);
    await enqueueSharedUploads(t.db, [shared], 1);
    await insertLocalAsset(t.db, { id: "cam1", hash: "c7" });
    await insertLocalAlbum(t.db, { id: "cam", backupSelection: 1, assetIds: ["cam1"] });
    await enqueueBackups(t.db, 1);
    const hasher = new FakeHasher();
    const handlers = createJobHandlers({
      source: new FakeSource(emptyStore()),
      hashBatch: async () => {
        const r = await runHashPass(t.db, hasher, { userId: USER, now: 2, yield: noYield });
        return { hashed: r.hashed, failed: r.failed, more: false };
      },
      backupEnabled: async (db) => (await getBackupConfig(db)).enabled,
    });

    const outcome = await handlers.hash_batch?.(ctxFor(t));

    expect(outcome?.enqueue).toEqual([{ kind: "upload_asset", payload: { assetId: shared.id } }]);
    expect(await isSharedUpload(t.db, shared.id)).toBe(true);
    expect(await isSharedUpload(t.db, "cam1")).toBe(false);
  });

  it("uploads a uri shared again after its first upload finished", async () => {
    expect(await enqueueSharedUploads(t.db, [shared], 1)).toBe(1);
    await t.db.run(sql`UPDATE local_asset SET hash = 'old7', hashed_at = 1 WHERE id = ${shared.id}`);
    await t.db.run(sql`UPDATE upload_queue SET state = 'done' WHERE asset_id = ${shared.id}`);

    expect(await enqueueSharedUploads(t.db, [shared], 5)).toBe(1);

    expect(await row(t, shared.id)).toEqual({ hash: null, modified_at: 5, state: "pending" });
  });

  it("uploads a photo again when it is shared after it was deleted on the server", async () => {
    const server = new Server();
    const hasher = new FakeHasher();
    const share = async (now: number) => {
      await enqueueSharedUploads(t.db, [shared], now);
      await runHashPass(t.db, hasher, { userId: USER, now, yield: noYield });
      return await runUploadItem(t.db, shared.id, { userId: USER, transport: server, now: () => now });
    };
    expect((await share(1)).uploaded).toBe(true);
    server.has.clear();

    expect((await share(5)).uploaded).toBe(true);

    expect(server.uploads).toHaveLength(2);
  });

  it("leaves a shared uri alone while its upload is still running", async () => {
    await enqueueSharedUploads(t.db, [shared], 1);
    await t.db.run(sql`UPDATE local_asset SET hash = 'old7', hashed_at = 1 WHERE id = ${shared.id}`);
    await t.db.run(sql`UPDATE upload_queue SET state = 'uploading' WHERE asset_id = ${shared.id}`);

    expect(await enqueueSharedUploads(t.db, [shared], 5)).toBe(0);

    expect(await row(t, shared.id)).toEqual({ hash: "old7", modified_at: 1, state: "uploading" });
  });
});
