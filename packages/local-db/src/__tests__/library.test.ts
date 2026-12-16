import { sql } from "drizzle-orm";
import {
  addFolderRoot,
  applyFileMetadata,
  folderRoots,
  folderWords,
  libraryProgress,
  localAssetByUri,
  knownFilesIn,
  markHashUnreadable,
  localTimelineDays,
  localTimelinePage,
  localTimelinePageSql,
  pendingHashes,
  pendingMetadata,
  removeFolderRoot,
  removeLocalPaths,
  renameLocalPaths,
  requestVideoDetails,
  retryMetadata,
  setFolderBackup,
  setFileHashes,
  upsertLooseFile,
  upsertWalkedFiles,
  upsertWalkedSql,
  type FileMetadata,
  type WalkedFile,
} from "../queries/library";
import { ftsQuery, localSearchTerms, rebuildLocalSearch, searchLocalAssets } from "../queries/local-search";
import {
  checkClaim,
  claimExistenceChecks,
  claimNextUpload,
  markFailed,
  uploadClaim,
  enqueueBackups,
  localBackupCounts,
  cancelFolderBackups,
  markAbsent,
  markDone,
  recordServerHas,
  markSkipped,
  serverPhotoIdsOf,
  switchFolderAccount,
  requestUpload,
  resetInFlightUploads,
  setQueueState,
  setUploadProgress,
} from "../queries/upload-queue";
import { createTestDb, type TestDb } from "../testing";
import { remotePhoto, seedRemotePhotos } from "../fixtures";

const ROOT = "C:\\Users\\me\\Pictures";
const HOLIDAY = `${ROOT}\\Holiday 2019`;
const root = { id: "root-1", path: ROOT };
const MTIME = Date.UTC(2023, 2, 15, 10);
const USER = 7;

function file(name: string, over: Partial<WalkedFile> = {}): WalkedFile {
  return { path: `${HOLIDAY}\\${name}`, folder: HOLIDAY, name, size: 1000, mtimeMs: MTIME, kind: "image", ...over };
}

function meta(path: string, over: Partial<FileMetadata> = {}): FileMetadata {
  return {
    path,
    format: "JPEG",
    width: 4000,
    height: 3000,
    takenAt: "2019-08-01T12:00:00",
    takenMs: Date.UTC(2019, 7, 1, 12),
    camera: "Canon EOS R5",
    lens: "RF 24-105mm",
    lat: null,
    lon: null,
    ...over,
  };
}

async function uris(t: TestDb): Promise<string[]> {
  return (await t.db.all<{ uri: string }>(sql`SELECT uri FROM local_asset ORDER BY uri`)).map((r) => r.uri);
}

describe("folder library", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { id: "root-1", path: ROOT, title: "Pictures", backup: true }, 5);
  });
  afterEach(() => t.close());

  it("keeps loose files out of the library but in the hash cache", async () => {
    const loose: WalkedFile = {
      path: "D:\\Downloads\\x.jpg",
      folder: "D:\\Downloads",
      name: "x.jpg",
      size: 5,
      mtimeMs: MTIME,
      kind: "image",
    };
    expect(await upsertLooseFile(t.db, loose)).toBe(loose.path);
    await upsertWalkedFiles(t.db, root, [file("a.jpg")]);
    expect(await libraryProgress(t.db)).toEqual({ files: 1, pendingMetadata: 1, pendingHashes: 1 });
    expect(await localAssetByUri(t.db, loose.path)).toMatchObject({ name: "x.jpg", hash: null });
    expect((await localTimelinePage(t.db, { limit: 10 })).rows.map((r) => r.name)).toEqual(["a.jpg"]);
    await upsertLooseFile(t.db, loose);
    expect(await t.db.get(sql`SELECT COUNT(*) AS n FROM local_asset`)).toEqual({ n: 2 });
  });

  it("reads the metadata of a loose file once its folder is added", async () => {
    await upsertLooseFile(t.db, file("a.jpg"));
    const meta = () => t.db.get(sql`SELECT meta_state FROM local_asset WHERE uri = ${file("a.jpg").path}`);
    expect(await meta()).toEqual({ meta_state: "done" });
    await upsertWalkedFiles(t.db, root, [file("a.jpg")]);
    expect(await meta()).toEqual({ meta_state: "pending" });
  });

  it("names folders from the added folder down, whatever the separator", () => {
    expect(folderWords(ROOT, HOLIDAY)).toBe("Pictures/Holiday 2019");
    expect(folderWords("/home/me/Pictures/", "/home/me/Pictures/a/b")).toBe("Pictures/a/b");
    expect(folderWords(ROOT, ROOT)).toBe("Pictures");
  });

  it("writes a path reported twice in one batch once", async () => {
    await upsertWalkedFiles(t.db, root, [file("a.jpg"), file("a.jpg", { size: 5 })]);
    expect(await uris(t)).toEqual([file("a.jpg").path]);
    expect((await localAssetByUri(t.db, file("a.jpg").path))?.size_bytes).toBe(5);
  });

  it("adds a root once and counts its files", async () => {
    expect(await addFolderRoot(t.db, { id: "other-id", path: ROOT, title: "Pictures" })).toBe("root-1");
    await upsertWalkedFiles(t.db, root, [file("a.jpg"), file("b.cr3", { kind: "raw" })]);
    expect(await folderRoots(t.db)).toEqual([
      { id: "root-1", path: ROOT, title: "Pictures", backup_selection: 1, added_at: 5, file_count: 2, shown_count: 2, timeline_count: 2 },
    ]);
  });

  it("keeps hash and metadata of an unchanged file and drops them when it changed", async () => {
    await upsertWalkedFiles(t.db, root, [file("a.jpg")]);
    const path = file("a.jpg").path;
    await setFileHashes(t.db, [{ path, md5: "m1" }], USER);
    await applyFileMetadata(t.db, [meta(path)]);
    expect(await pendingMetadata(t.db, 10)).toEqual([]);

    await upsertWalkedFiles(t.db, root, [file("a.jpg")]);
    let row = await localAssetByUri(t.db, path);
    expect(row).toMatchObject({ hash: `m1${USER}`, meta_state: "done", bucket_day: "2019-08-01", dated: 1 });

    await upsertWalkedFiles(t.db, root, [file("a.jpg", { size: 2000 })]);
    row = await localAssetByUri(t.db, path);
    expect(row).toMatchObject({ hash: null, meta_state: "pending", dated: 0 });
    expect(await pendingHashes(t.db, 10)).toEqual([{ id: path, uri: path, size_bytes: 2000, modified_at: MTIME }]);
  });

  it("stores a result only for the version of the file it was read from", async () => {
    await upsertWalkedFiles(t.db, root, [file("a.jpg"), file("b.jpg")]);
    const [a, b] = [file("a.jpg").path, file("b.jpg").path];
    const claimed = new Map((await pendingMetadata(t.db, 10)).map((r) => [r.uri, r]));
    expect(claimed.get(a)).toMatchObject({ size_bytes: 1000, modified_at: MTIME });
    await upsertWalkedFiles(t.db, root, [file("a.jpg", { size: 2000, mtimeMs: MTIME + 1 })]);
    await applyFileMetadata(t.db, [meta(a), meta(b)], [], claimed);
    expect((await localAssetByUri(t.db, a))?.meta_state).toBe("pending");
    expect((await localAssetByUri(t.db, b))?.meta_state).toBe("done");
    await applyFileMetadata(t.db, [], [a], claimed);
    expect((await localAssetByUri(t.db, a))?.meta_state).toBe("pending");

    const hashing = new Map((await pendingHashes(t.db, 10)).map((r) => [r.uri, r]));
    await upsertWalkedFiles(t.db, root, [file("b.jpg", { size: 3000 })]);
    await setFileHashes(t.db, [{ path: a, md5: "ma" }, { path: b, md5: "old" }], USER, 1, hashing);
    expect((await localAssetByUri(t.db, a))?.hash).toBe(`ma${USER}`);
    expect((await localAssetByUri(t.db, b))?.hash).toBeNull();
  });

  it("reads a picture's metadata again when its XMP sidecar changed, but keeps its hash and dates", async () => {
    await upsertWalkedFiles(t.db, root, [file("a.jpg")]);
    const path = file("a.jpg").path;
    await setFileHashes(t.db, [{ path, md5: "m1" }], USER);
    await applyFileMetadata(t.db, [meta(path)]);
    const claimed = new Map([[path, { size_bytes: 1000, modified_at: MTIME, sidecar_modified_at: null }]]);
    await upsertWalkedFiles(t.db, root, [file("a.jpg", { sidecarMs: MTIME + 5000 })]);
    expect(await localAssetByUri(t.db, path)).toMatchObject({
      meta_state: "pending",
      hash: `m1${USER}`,
      modified_at: MTIME,
      sidecar_modified_at: MTIME + 5000,
      bucket_day: "2019-08-01",
    });
    await applyFileMetadata(t.db, [meta(path)], [], claimed);
    expect((await localAssetByUri(t.db, path))?.meta_state).toBe("pending");
    await upsertWalkedFiles(t.db, root, [file("a.jpg", { sidecarMs: MTIME + 5000 })]);
    await applyFileMetadata(t.db, [meta(path)], [], new Map((await pendingMetadata(t.db, 10)).map((r) => [r.uri, r])));
    expect((await localAssetByUri(t.db, path))?.meta_state).toBe("done");
  });

  it("gives a new file a fresh id when its path is still the id of a renamed row", async () => {
    await upsertWalkedFiles(t.db, root, [file("a.jpg")]);
    await renameLocalPaths(t.db, root, [{ from: file("a.jpg").path, to: file("b.jpg").path, dir: false }]);
    await upsertWalkedFiles(t.db, root, [file("a.jpg")]);
    await upsertLooseFile(t.db, { ...file("a.jpg"), path: `${HOLIDAY}\\loose.jpg` });
    expect(await uris(t)).toEqual([file("a.jpg").path, file("b.jpg").path, `${HOLIDAY}\\loose.jpg`]);
    const a = await localAssetByUri(t.db, file("a.jpg").path);
    expect(a?.id).not.toBe(file("a.jpg").path);
    expect(a?.id.startsWith(`${file("a.jpg").path}#`)).toBe(true);
  });

  it("indexes name, extension, kind, folders, date words, camera and lens for search", async () => {
    await upsertWalkedFiles(t.db, root, [
      file("IMG_1234.CR3", { kind: "raw" }),
      file("beach.mp4", { kind: "video", mtimeMs: Date.UTC(2023, 2, 15, 12) }),
    ]);
    const raw = file("IMG_1234.CR3").path;
    await applyFileMetadata(t.db, [meta(raw, { format: "CR3", lens: null })]);
    expect(await localSearchTerms(t.db, raw)).toContain("2019 august aug 2019-08 2019-08-01");

    const names = async (q: string) => (await searchLocalAssets(t.db, q)).map((r) => r.name);
    expect(await names("canon raw")).toEqual(["IMG_1234.CR3"]);
    expect(await names("august 2019")).toEqual(["IMG_1234.CR3"]);
    expect(await names("cr3")).toEqual(["IMG_1234.CR3"]);
    expect(await names("holi 2019")).toEqual(["beach.mp4", "IMG_1234.CR3"]);
    expect(await names("movie")).toEqual(["beach.mp4"]);
    expect(await names("2023-03")).toEqual(["beach.mp4"]);
    expect(await names("pictures")).toEqual(["beach.mp4", "IMG_1234.CR3"]);
    expect(await names("users")).toEqual([]);
    expect(await names("nikon")).toEqual([]);
    expect(await names("   ")).toEqual([]);

    await removeLocalPaths(t.db, [file("beach.mp4").path]);
    expect(await names("holiday")).toEqual(["IMG_1234.CR3"]);
    await rebuildLocalSearch(t.db);
    expect(await names("holiday")).toEqual(["IMG_1234.CR3"]);
  });

  it("marks unreadable files as failed instead of asking again", async () => {
    await upsertWalkedFiles(t.db, root, [file("broken.jpg")]);
    await applyFileMetadata(t.db, [], [file("broken.jpg").path]);
    expect(await pendingMetadata(t.db, 10)).toEqual([]);
    expect((await localAssetByUri(t.db, file("broken.jpg").path))?.meta_state).toBe("failed");
  });

  it("removes a folder and everything below it, but not a sibling with the same prefix", async () => {
    await upsertWalkedFiles(t.db, root, [
      file("a.jpg"),
      { ...file("x.jpg"), path: `${HOLIDAY}\\Day 1\\x.jpg`, folder: `${HOLIDAY}\\Day 1` },
      { ...file("y.jpg"), path: `${HOLIDAY} extra\\y.jpg`, folder: `${HOLIDAY} extra` },
    ]);
    await removeLocalPaths(t.db, [HOLIDAY]);
    expect(await uris(t)).toEqual([`${HOLIDAY} extra\\y.jpg`]);
  });

  it("renames a file and a folder, keeping hash and upload state", async () => {
    await upsertWalkedFiles(t.db, root, [
      file("a.jpg"),
      { ...file("x.jpg"), path: `${HOLIDAY}\\Day 1\\x.jpg`, folder: `${HOLIDAY}\\Day 1` },
    ]);
    await setFileHashes(t.db, [{ path: file("a.jpg").path, md5: "ma" }], USER);
    await requestUpload(t.db, file("a.jpg").path);

    await renameLocalPaths(t.db, root, [{ from: file("a.jpg").path, to: `${HOLIDAY}\\renamed.jpg`, dir: false }]);
    const renamed = await localAssetByUri(t.db, `${HOLIDAY}\\renamed.jpg`);
    expect(renamed).toMatchObject({ name: "renamed.jpg", hash: `ma${USER}`, upload_state: "pending" });

    const summer = `${ROOT}\\Summer 2019`;
    await renameLocalPaths(t.db, root, [{ from: HOLIDAY, to: summer, dir: true }]);
    expect(await uris(t)).toEqual([`${summer}\\Day 1\\x.jpg`, `${summer}\\renamed.jpg`]);
    expect(await t.db.all(sql`SELECT folder FROM local_asset ORDER BY uri`)).toEqual([
      { folder: "Pictures/Summer 2019/Day 1" },
      { folder: "Pictures/Summer 2019" },
    ]);
    expect((await searchLocalAssets(t.db, "summer day")).map((r) => r.name)).toEqual(["x.jpg"]);
    await upsertWalkedFiles(t.db, root, [{ ...file("renamed.jpg"), path: `${summer}\\renamed.jpg`, folder: summer }]);
    expect(await uris(t)).toHaveLength(2);
  });

  it("lists the known files directly in the given folders", async () => {
    const day = `${HOLIDAY}\\Day 1`;
    await upsertWalkedFiles(t.db, root, [
      file("a.jpg"),
      { ...file("x.jpg"), path: `${day}\\x.jpg`, folder: day },
      { ...file("y.jpg"), path: `${HOLIDAY} extra\\y.jpg`, folder: `${HOLIDAY} extra` },
    ]);
    expect((await knownFilesIn(t.db, root.id, [HOLIDAY])).map((r) => r.uri)).toEqual([file("a.jpg").path]);
    expect((await knownFilesIn(t.db, root.id, [day, `${HOLIDAY} extra`])).map((r) => r.uri).sort()).toEqual(
      [`${day}\\x.jpg`, `${HOLIDAY} extra\\y.jpg`].sort()
    );
  });

  it("keeps a photo's row when a file without a row is renamed over it, as an atomic save does", async () => {
    await upsertWalkedFiles(t.db, root, [file("a.jpg"), file("b.jpg")]);
    const [a, b] = [file("a.jpg").path, file("b.jpg").path];
    await setFileHashes(t.db, [{ path: a, md5: "ma" }], USER);
    await renameLocalPaths(t.db, root, [{ from: `${a}.lpview-tmp`, to: a, dir: false }]);
    expect(await localAssetByUri(t.db, a)).toMatchObject({ hash: `ma${USER}` });
    await renameLocalPaths(t.db, root, [{ from: a, to: b, dir: false }]);
    expect(await uris(t)).toEqual([b]);
    expect(await localAssetByUri(t.db, b)).toMatchObject({ hash: `ma${USER}` });
  });

  it("builds FTS queries like the desktop did", () => {
    expect(ftsQuery("  ")).toBeNull();
    expect(ftsQuery("March 2023")).toBe('"march"* "2023"*');
    expect(ftsQuery('img_12"x')).toBe('"img"* "12"* "x"*');
    expect(ftsQuery("Zürich")).toBe('"zürich"*');
  });

  it("pages the library timeline by day and keyset", async () => {
    await upsertWalkedFiles(t.db, root, [
      file("a.jpg", { mtimeMs: Date.UTC(2023, 0, 1, 12) }),
      file("b.jpg", { mtimeMs: Date.UTC(2023, 0, 5, 12) }),
      file("c.jpg", { mtimeMs: Date.UTC(2023, 0, 5, 13) }),
    ]);
    await t.db.run(sql`INSERT INTO local_asset (id, created_at) VALUES ('phone', 1)`);
    const days = await localTimelineDays(t.db);
    expect(days.map((d) => d.count)).toEqual([2, 1]);
    const first = await localTimelinePage(t.db, { limit: 2 });
    expect(first.rows.map((r) => r.name)).toEqual(["c.jpg", "b.jpg"]);
    const second = await localTimelinePage(t.db, { limit: 2, cursor: first.nextCursor });
    expect(second.rows.map((r) => r.name)).toEqual(["a.jpg"]);
    expect(second.nextCursor).toBeNull();
  });

  it("orders and filters the library timeline on indexed keysets", async () => {
    await upsertWalkedFiles(t.db, root, [
      file("a.jpg", { mtimeMs: Date.UTC(2023, 0, 1, 12), size: 300 }),
      file("b.cr3", { mtimeMs: Date.UTC(2023, 0, 2, 12), size: 900, kind: "raw" }),
      file("c.mp4", { mtimeMs: Date.UTC(2023, 0, 3, 12), size: 500, kind: "video" }),
      file("d.jpg", { mtimeMs: Date.UTC(2023, 0, 4, 12), size: 100 }),
    ]);
    await applyFileMetadata(t.db, [
      meta(file("a.jpg").path, { takenAt: null, takenMs: null, rating: 5 }),
      meta(file("c.mp4").path, { takenAt: null, takenMs: null, durationMs: 7000, rating: 2 }),
    ]);
    const names = async (opts: Parameters<typeof localTimelinePage>[1]) => {
      const out: string[] = [];
      let page = await localTimelinePage(t.db, opts);
      out.push(...page.rows.map((r) => r.name ?? ""));
      while (page.nextCursor) {
        page = await localTimelinePage(t.db, { ...opts, cursor: page.nextCursor });
        out.push(...page.rows.map((r) => r.name ?? ""));
      }
      return out;
    };
    expect(await names({ limit: 1, order: "oldest" })).toEqual(["a.jpg", "b.cr3", "c.mp4", "d.jpg"]);
    expect(await names({ limit: 1, order: "largest" })).toEqual(["b.cr3", "c.mp4", "a.jpg", "d.jpg"]);
    expect(await names({ limit: 3, order: "smallest" })).toEqual(["d.jpg", "a.jpg", "c.mp4", "b.cr3"]);
    const filtered = (filter: { media: "all" | "photos" | "videos"; favorites: boolean; raw: boolean }) =>
      names({ limit: 2, filter });
    expect(await filtered({ media: "videos", favorites: false, raw: false })).toEqual(["c.mp4"]);
    expect(await filtered({ media: "photos", favorites: false, raw: false })).toEqual(["d.jpg", "b.cr3", "a.jpg"]);
    expect(await filtered({ media: "all", favorites: true, raw: false })).toEqual(["a.jpg"]);
    expect(await filtered({ media: "all", favorites: false, raw: true })).toEqual(["b.cr3"]);
    await t.db.run(sql`INSERT INTO app_meta (key, value) VALUES ('favorite_min_rating', '2')`);
    expect(await filtered({ media: "all", favorites: true, raw: false })).toEqual(["c.mp4", "a.jpg"]);
    const video = (await localTimelinePage(t.db, { limit: 9, filter: { media: "videos", favorites: false, raw: false } })).rows[0];
    expect(video).toMatchObject({ duration_ms: 7000, rating: 2, favorite: 1 });
  });

  it("shows the Photos views: favourites, videos, recently added and without timestamp", async () => {
    await upsertWalkedFiles(t.db, root, [file("a.jpg", { mtimeMs: Date.UTC(2023, 0, 1, 12) }), file("c.mp4", { mtimeMs: Date.UTC(2023, 0, 3, 12), kind: "video" })], 100);
    await upsertWalkedFiles(t.db, root, [file("b.jpg", { mtimeMs: Date.UTC(2022, 0, 2, 12) })], 200);
    await applyFileMetadata(t.db, [meta(file("a.jpg").path, { rating: 5 }), meta(file("b.jpg").path, { takenAt: null, takenMs: null })]);
    const names = async (view: "all" | "favorites" | "videos" | "recent" | "undated") =>
      (await localTimelinePage(t.db, { limit: 10, view })).rows.map((r) => r.name);
    expect(await names("favorites")).toEqual(["a.jpg"]);
    expect(await names("videos")).toEqual(["c.mp4"]);
    expect(await names("undated")).toEqual(["b.jpg"]);
    await applyFileMetadata(t.db, [], [file("c.mp4").path]);
    expect(await names("undated")).toEqual(["c.mp4", "b.jpg"]);
    expect(await names("recent")).toEqual(["b.jpg", "c.mp4", "a.jpg"]);
    const first = await localTimelinePage(t.db, { limit: 1, view: "recent" });
    expect(first.nextCursor).toEqual({ key: 200, id: first.rows[0]?.id });
    const rest = await localTimelinePage(t.db, { limit: 5, view: "recent", cursor: first.nextCursor });
    expect(rest.rows.map((r) => r.name)).toEqual(["c.mp4", "a.jpg"]);
  });

  it("keeps the day a file joined the library when it changes, is renamed or is read again", async () => {
    const added = async (name: string) => (await localAssetByUri(t.db, file(name).path))?.added_at;
    await upsertLooseFile(t.db, file("a.jpg"));
    expect(await added("a.jpg")).toBeNull();
    await upsertWalkedFiles(t.db, root, [file("a.jpg")], 100);
    expect(await added("a.jpg")).toBe(100);
    await upsertWalkedFiles(t.db, root, [file("a.jpg", { size: 2000 })], 300);
    await applyFileMetadata(t.db, [meta(file("a.jpg").path)]);
    expect(await added("a.jpg")).toBe(100);
    await renameLocalPaths(t.db, root, [{ from: file("a.jpg").path, to: file("z.jpg").path, dir: false }]);
    expect(await added("z.jpg")).toBe(100);
    await removeLocalPaths(t.db, [file("z.jpg").path]);
    await upsertWalkedFiles(t.db, root, [file("z.jpg")], 500);
    expect(await added("z.jpg")).toBe(500);
  });

  it("keeps the day a file joined the library when it moves without a paired rename", async () => {
    const added = async (path: string) => (await localAssetByUri(t.db, path))?.added_at;
    const elsewhere = (name: string, over: Partial<WalkedFile> = {}) =>
      file(name, { path: `${ROOT}\\Sorted\\${name}`, folder: `${ROOT}\\Sorted`, ...over });
    await upsertWalkedFiles(t.db, root, [file("a.jpg"), file("b.jpg"), file("c.jpg")], 100);
    await upsertWalkedFiles(t.db, root, [elsewhere("a.jpg"), elsewhere("b.jpg", { size: 5 }), elsewhere("c.jpg", { mtimeMs: MTIME + 1 })], 500);
    await removeLocalPaths(t.db, [file("a.jpg").path, file("b.jpg").path, file("c.jpg").path]);
    expect(await added(elsewhere("a.jpg").path)).toBe(100);
    expect(await added(elsewhere("b.jpg").path)).toBe(500);
    expect(await added(elsewhere("c.jpg").path)).toBe(500);
    await upsertWalkedFiles(t.db, { id: "root-2", path: "D:\\Photos" }, [file("a.jpg", { path: "D:\\Photos\\a.jpg", folder: "D:\\Photos" })], 700);
    expect(await added("D:\\Photos\\a.jpg")).toBe(100);
    const opened = elsewhere("a.jpg", { path: `${ROOT}\\Opened\\a.jpg`, folder: `${ROOT}\\Opened` });
    await upsertLooseFile(t.db, opened);
    await upsertWalkedFiles(t.db, root, [opened], 900);
    expect(await added(opened.path)).toBe(100);
  });

  it("gives a copy found next to its original the day it joined", async () => {
    const added = async (path: string) => (await localAssetByUri(t.db, path))?.added_at;
    await upsertWalkedFiles(t.db, root, [file("a.jpg")], 100);
    const copy = file("a.jpg", { path: `${ROOT}\\Copy\\a.jpg`, folder: `${ROOT}\\Copy` });
    await upsertWalkedFiles(t.db, root, [file("a.jpg"), copy], 500);
    expect(await added(file("a.jpg").path)).toBe(100);
    expect(await added(copy.path)).toBe(500);
  });

  it("finds a moved file's old row on an index, not a scan", async () => {
    const [, insert] = upsertWalkedSql(root, [file("a.jpg")], 1);
    if (insert === undefined) throw new Error("no insert");
    const rows = await t.db.all<{ detail: string }>(sql`EXPLAIN QUERY PLAN ${insert}`);
    const plan = rows.map((r) => r.detail).join(" | ");
    expect(plan).toMatch(/SEARCH o USING INDEX idx_local_asset_(size \(size_bytes=\?\)|modified \(modified_at=\?\))/);
    expect(plan).not.toMatch(/SCAN o\b/);
  });

  it("reads the timeline without a sort over the whole table", async () => {
    await upsertWalkedFiles(t.db, root, [file("a.jpg"), file("b.jpg", { size: 5 })]);
    for (const order of ["newest", "oldest", "largest", "smallest"] as const) {
      for (const view of ["all", "favorites", "videos", "recent", "undated"] as const) {
        for (const cursor of [null, { key: 1, id: "x" }]) {
          const query = localTimelinePageSql({ limit: 10, order, view, cursor, filter: { media: "photos", favorites: true, raw: false } });
          const rows = await t.db.all<{ detail: string }>(sql`EXPLAIN QUERY PLAN ${query}`);
          const plan = rows.map((r) => r.detail).join(" | ");
          expect(plan).not.toMatch(/TEMP B-TREE/);
          expect(plan).toMatch(view === "recent" ? /idx_local_asset_added/ : /idx_local_asset_(timeline|size)/);
        }
      }
    }
  });

  it("asks again for the details of every video, and of no picture", async () => {
    await upsertWalkedFiles(t.db, root, [file("c.mp4", { kind: "video" }), file("d.mov", { kind: "video" }), file("a.jpg")]);
    await applyFileMetadata(t.db, [meta(file("c.mp4").path), meta(file("a.jpg").path)], [file("d.mov").path]);
    expect(await requestVideoDetails(t.db)).toBe(2);
    const pending = (await pendingMetadata(t.db, 10)).map((r) => r.uri);
    expect(pending.sort()).toEqual([file("c.mp4").path, file("d.mov").path]);
    await applyFileMetadata(t.db, [meta(file("c.mp4").path, { camera: "Apple iPhone 15", lens: "back camera" })]);
    expect((await pendingMetadata(t.db, 10)).map((r) => r.uri)).toEqual([file("d.mov").path]);
  });

  it("keeps what it knows of a file it could not read just now, and reads it again later", async () => {
    const clip = file("c.mp4", { kind: "video" });
    await upsertWalkedFiles(t.db, root, [clip, file("a.jpg")]);
    await applyFileMetadata(t.db, [meta(clip.path, { camera: "Apple iPhone 15" }), meta(file("a.jpg").path)]);
    await requestVideoDetails(t.db);
    await applyFileMetadata(t.db, [], [], undefined, [clip.path]);
    expect(await pendingMetadata(t.db, 10)).toEqual([]);
    const row = async () => t.db.all<{ camera: string; meta_state: string }>(sql`SELECT camera, meta_state FROM local_asset WHERE uri = ${clip.path}`);
    expect(await row()).toEqual([{ camera: "Apple iPhone 15", meta_state: "retry" }]);
    expect(await retryMetadata(t.db)).toBe(1);
    expect((await pendingMetadata(t.db, 10)).map((r) => r.uri)).toEqual([clip.path]);
    expect(await retryMetadata(t.db)).toBe(0);
  });

  it("stores what the file holds and keeps what came from a sidecar it could not read", async () => {
    const photo = file("a.jpg");
    await upsertWalkedFiles(t.db, root, [photo, file("new.jpg")]);
    const known = { takenAt: "2020-01-01T10:00:00", takenMs: 1577872800000, lat: 46, lon: 7, rating: 4, caption: "Matterhorn", keywords: ["snow"] };
    await applyFileMetadata(t.db, [meta(photo.path, known)]);
    const inFile = { camera: "Canon EOS R6", takenAt: "2019-05-05T10:00:00", takenMs: 1557050400000, lat: null, lon: null, rating: null, caption: null, keywords: [] };
    await applyFileMetadata(t.db, [
      meta(photo.path, { ...inFile, sidecarUnread: true }),
      meta(file("new.jpg").path, { ...inFile, sidecarUnread: true }),
    ]);
    const rows = await t.db.all(
      sql`SELECT camera, taken_at, bucket_day, latitude, rating, is_favorite, caption, keywords, meta_state FROM local_asset ORDER BY name`
    );
    expect(rows).toEqual([
      { camera: "Canon EOS R6", taken_at: known.takenAt, bucket_day: "2020-01-01", latitude: 46, rating: 4, is_favorite: 1, caption: "Matterhorn", keywords: '["snow"]', meta_state: "retry" },
      { camera: "Canon EOS R6", taken_at: inFile.takenAt, bucket_day: "2019-05-05", latitude: null, rating: null, is_favorite: null, caption: null, keywords: null, meta_state: "retry" },
    ]);
    await applyFileMetadata(t.db, [meta(photo.path, { ...inFile })]);
    const [after] = await t.db.all<{ caption: string | null; meta_state: string }>(sql`SELECT caption, meta_state FROM local_asset WHERE uri = ${photo.path}`);
    expect(after).toEqual({ caption: null, meta_state: "done" });
  });

  it("removes a root but keeps files with a live upload", async () => {
    await upsertWalkedFiles(t.db, root, [file("a.jpg"), file("b.jpg")]);
    await requestUpload(t.db, file("b.jpg").path);
    await removeFolderRoot(t.db, "root-1");
    expect(await folderRoots(t.db)).toEqual([]);
    expect(await uris(t)).toEqual([file("b.jpg").path]);
  });
});

describe("backup queue for concurrent workers", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { id: "root-1", path: ROOT, title: "Pictures", backup: true });
    await upsertWalkedFiles(t.db, root, [file("a.jpg"), file("b.jpg"), file("dup.jpg"), file("c.jpg")]);
    await setFileHashes(
      t.db,
      [
        { path: file("a.jpg").path, md5: "a" },
        { path: file("b.jpg").path, md5: "b" },
        { path: file("dup.jpg").path, md5: "b" },
        { path: file("c.jpg").path, md5: "c" },
      ],
      USER
    );
    await seedRemotePhotos(t.db, [remotePhoto({ id: "on-server", imageHash: `c${USER}` })]);
  });
  afterEach(() => t.close());

  it("enqueues hashed files not on the server and counts them", async () => {
    expect(await enqueueBackups(t.db, 1)).toBe(3);
    expect(await localBackupCounts(t.db, "folder")).toMatchObject({
      total: 4,
      hashed: 4,
      onServer: 1,
      pending: 3,
      pendingBytes: 3000,
    });
  });

  it("hands each upload to exactly one worker and holds a copy whose twin is uploading", async () => {
    await enqueueBackups(t.db, 1);
    const claims = await Promise.all([claimNextUpload(t.db), claimNextUpload(t.db), claimNextUpload(t.db)]);
    const ids = claims.map((c) => c?.asset_id ?? null);
    const claimed = ids.filter((x) => x != null);
    expect(new Set(claimed).size).toBe(claimed.length);
    expect(ids.filter((x) => x === file("b.jpg").path || x === file("dup.jpg").path)).toHaveLength(1);
    expect(ids.filter((x) => x == null)).toHaveLength(1);
  });

  it("resumes an upload from its saved offset after a restart", async () => {
    await enqueueBackups(t.db, 1);
    const claim = await claimNextUpload(t.db);
    expect(claim).not.toBeNull();
    const id = claim?.asset_id ?? "";
    await setUploadProgress(t.db, id, { uploadId: "up-1", offset: 512, fraction: 0.5 });
    expect(await resetInFlightUploads(t.db)).toBe(1);
    const again = await claimNextUpload(t.db);
    expect(again).toMatchObject({ asset_id: id, upload_id: "up-1", upload_offset: 512 });
    await markDone(t.db, id, "server-1");
    expect(await t.db.get(sql`SELECT upload_id, upload_offset FROM upload_queue WHERE asset_id = ${id}`)).toEqual({
      upload_id: null,
      upload_offset: 0,
    });
  });

  it("claims existence checks atomically", async () => {
    await enqueueBackups(t.db, 1);
    const [one, two] = await Promise.all([claimExistenceChecks(t.db, 2), claimExistenceChecks(t.db, 2)]);
    expect(one.length + two.length).toBe(3);
    for (const c of one) await markSkipped(t.db, c.asset_id);
    for (const c of two) await setQueueState(t.db, c.asset_id, "pending");
    expect((await localBackupCounts(t.db, "folder")).checking).toBe(0);
  });

  it("asks about a file once: an absent answer goes to the uploaders, not back to the checker", async () => {
    await enqueueBackups(t.db, 1);
    const first = await claimExistenceChecks(t.db, 10);
    expect(first).toHaveLength(3);
    for (const c of first) await markAbsent(t.db, c.asset_id);
    expect(await claimExistenceChecks(t.db, 10)).toEqual([]);
    expect(await localBackupCounts(t.db, "folder")).toMatchObject({ pending: 3, checking: 0 });
    expect(await claimNextUpload(t.db)).not.toBeNull();
  });

  it("records a single answer that the server has a file, and drops queued uploads when backup goes off", async () => {
    await enqueueBackups(t.db, 1);
    const [first] = await claimExistenceChecks(t.db, 1);
    const id = first?.asset_id ?? "";
    await recordServerHas(t.db, id, "photo-9");
    expect((await localAssetByUri(t.db, id))?.on_server).toBe(1);
    expect(await serverPhotoIdsOf(t.db, [id, "unknown"])).toEqual(new Map([[id, "photo-9"]]));
    await setFolderBackup(t.db, "root-1", false);
    expect(await cancelFolderBackups(t.db)).toBe(2);
    expect(await localBackupCounts(t.db, "folder")).toMatchObject({ pending: 0, onServer: 2 });
  });

  it("skips unreadable files until they change", async () => {
    await upsertWalkedFiles(t.db, root, [file("locked.jpg")]);
    const path = file("locked.jpg").path;
    expect((await pendingHashes(t.db, 10)).map((r) => r.uri)).toEqual([path]);
    await markHashUnreadable(t.db, [path]);
    expect(await pendingHashes(t.db, 10)).toEqual([]);
    await upsertWalkedFiles(t.db, root, [file("locked.jpg", { size: 1001 })]);
    expect((await pendingHashes(t.db, 10)).map((r) => r.uri)).toEqual([path]);
  });

  it("drops an answer for a row that an account switch replaced", async () => {
    await enqueueBackups(t.db, 1);
    const checks = await claimExistenceChecks(t.db, 2);
    const upload = await claimNextUpload(t.db);
    expect(upload).not.toBeNull();
    await switchFolderAccount(t.db, 42);
    expect(await enqueueBackups(t.db, 2)).toBe(3);
    const fresh = await claimExistenceChecks(t.db, 10);
    expect(fresh).toHaveLength(3);
    for (const c of checks) await markSkipped(t.db, checkClaim(c));
    if (upload) {
      await setUploadProgress(t.db, uploadClaim(upload), { uploadId: "old", offset: 9 });
      await markDone(t.db, uploadClaim(upload), "old-photo");
      await markFailed(t.db, uploadClaim(upload), "old error");
    }
    expect(await localBackupCounts(t.db, "folder")).toMatchObject({ checking: 3, onServer: 1, failed: 0 });
    expect(await t.db.all(sql`SELECT upload_id FROM upload_queue WHERE upload_id IS NOT NULL`)).toEqual([]);
    for (const c of fresh) await markAbsent(t.db, checkClaim(c));
    expect(await localBackupCounts(t.db, "folder")).toMatchObject({ pending: 3, checking: 0 });
  });

  it("applies an answer to the row it was claimed from", async () => {
    await enqueueBackups(t.db, 1);
    const [check] = await claimExistenceChecks(t.db, 1);
    expect(check).toBeDefined();
    if (check) await markSkipped(t.db, checkClaim(check));
    const upload = await claimNextUpload(t.db);
    expect(upload).not.toBeNull();
    if (upload) {
      await setUploadProgress(t.db, uploadClaim(upload), { uploadId: "u", offset: 9 });
      await markDone(t.db, uploadClaim(upload), "p");
    }
    expect(await localBackupCounts(t.db, "folder")).toMatchObject({ onServer: 3 });
  });

  it("rebuilds hashes and forgets the queue when the account changes", async () => {
    const md5 = "5d41402abc4b2a76b9719d911017c592";
    const path = (await pendingHashes(t.db, 10))[0]?.uri ?? (await uris(t))[0] ?? "";
    await setFileHashes(t.db, [{ path, md5 }], USER);
    await enqueueBackups(t.db, 1);
    await switchFolderAccount(t.db, 42);
    expect(await localBackupCounts(t.db, "folder")).toMatchObject({ pending: 0, checking: 0, uploading: 0 });
    expect((await localAssetByUri(t.db, path))?.hash).toBe(`${md5}42`);
  });
});
