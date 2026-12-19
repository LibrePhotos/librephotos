import { sql } from "drizzle-orm";
import { MIGRATIONS, wipeAndRebuild } from "../migrate";
import { addFolderRoot, applyFileMetadata, localAssetByUri, removeFolderRoot, removeLocalPaths, renameLocalPaths, upsertLooseFile, upsertWalkedFiles, type WalkedFile } from "../queries/library";
import {
  addToLocalMyAlbum,
  createLocalMyAlbum,
  deleteLocalMyAlbum,
  localMyAlbumById,
  localMyAlbumPhotos,
  localMyAlbums,
  localMyAlbumsOf,
  localMyAlbumTitleKey,
  removeFromLocalMyAlbum,
  renameLocalMyAlbum,
  setLocalMyAlbumCover,
} from "../queries/local-my-albums";
import { saveLocalPhotoEdit } from "../queries/local-photo-edits";
import { requestUpload } from "../queries/upload-queue";
import { createTestDb, type TestDb } from "../testing";

const PICTURES = "C:\\Users\\me\\Pictures";
const PHONE = "D:\\Phone";
const pictures = { id: "root-1", path: PICTURES };
const phone = { id: "root-2", path: PHONE };
const T0 = Date.UTC(2024, 4, 1);

function file(dir: string, name: string, mtimeMs: number): WalkedFile {
  return { path: `${dir}\\${name}`, folder: dir, name, size: 100, mtimeMs, kind: "image" };
}

const a = file(PICTURES, "a.jpg", T0 + 1000);
const b = file(PICTURES, "b.jpg", T0 + 2000);
const c = file(PHONE, "c.jpg", T0 + 3000);

async function idOf(t: TestDb, path: string): Promise<string> {
  const row = await localAssetByUri(t.db, path);
  if (!row) throw new Error(`no row for ${path}`);
  return row.id;
}

async function create(...args: Parameters<typeof createLocalMyAlbum>): Promise<{ id: number; created: boolean; added: number }> {
  const made = await createLocalMyAlbum(...args);
  if (made.id === null) throw new Error("no album");
  return { id: made.id, created: made.created, added: made.added };
}

async function names(t: TestDb, albumId: number): Promise<(string | null)[]> {
  return (await localMyAlbumPhotos(t.db, albumId)).map((r) => r.name);
}

describe("albums on this computer", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { ...pictures, title: "Pictures" }, 1);
    await addFolderRoot(t.db, { ...phone, title: "Phone" }, 2);
    await upsertWalkedFiles(t.db, pictures, [a, b]);
    await upsertWalkedFiles(t.db, phone, [c]);
  });
  afterEach(() => t.close());

  it("creates an album with photos from any folder, newest first", async () => {
    const ids = [await idOf(t, a.path), await idOf(t, c.path)];
    const made = await create(t.db, "  Trip  ", ids, 10);
    expect(made.created).toBe(true);
    expect(await names(t, made.id)).toEqual(["c.jpg", "a.jpg"]);
    expect(await localMyAlbumById(t.db, made.id)).toMatchObject({
      title: "Trip",
      photo_count: 2,
      cover_asset_id: null,
      cover_id: ids[1],
      cover_uri: c.path,
      created_at: 10,
    });
  });

  it("shows the edit of its cover photo", async () => {
    const made = await create(t.db, "Trip", [await idOf(t, a.path)], 10);
    const edit = { uri: a.path, file: { sizeBytes: a.size, modifiedAt: a.mtimeMs }, md5: null, baseVersion: 0 };
    await saveLocalPhotoEdit(t.db, { ...edit, recipe: "bright", history: "[]", historyCursor: -1, width: 3, height: 2 });
    expect(await localMyAlbumById(t.db, made.id)).toMatchObject({ cover_edit: '["bright",3,2]' });
  });

  it("keeps titles unique the way the web compares them", async () => {
    expect(localMyAlbumTitleKey("  ÄRGER ")).toBe("ärger");
    const first = await create(t.db, "Ärger", [], 1);
    const again = await create(t.db, "ärger ", [await idOf(t, b.path)], 2);
    expect(again).toEqual({ id: first.id, created: false, added: 1 });
    expect(await names(t, first.id)).toEqual(["b.jpg"]);
    const other = await create(t.db, "Other", [], 3);
    expect(await renameLocalMyAlbum(t.db, other.id, "ÄRGER")).toBe("taken");
    expect(await renameLocalMyAlbum(t.db, other.id, "Holiday")).toBe("renamed");
    expect(await renameLocalMyAlbum(t.db, 999, "Nope")).toBe("missing");
    expect((await localMyAlbums(t.db)).map((r) => r.title)).toEqual(["Holiday", "Ärger"]);
    await expect(createLocalMyAlbum(t.db, "   ")).rejects.toThrow();
  });

  it("adds only photos in the library and counts what is already there", async () => {
    const loose = await upsertLooseFile(t.db, file("E:\\Downloads", "x.jpg", T0));
    const album = await create(t.db, "Mix", [await idOf(t, a.path)]);
    const result = await addToLocalMyAlbum(t.db, album.id, [await idOf(t, a.path), await idOf(t, b.path), loose, "gone"]);
    expect(result).toEqual({ added: 1, inAlbum: 2 });
    expect(await addToLocalMyAlbum(t.db, 999, [await idOf(t, a.path)])).toEqual({ added: 0, inAlbum: 0 });
    expect(await t.db.get(sql`SELECT COUNT(*) AS n FROM local_my_album_asset`)).toEqual({ n: 2 });
  });

  it("does not leave a new album behind when none of its photos is in the library any more", async () => {
    const loose = await upsertLooseFile(t.db, file("E:\\Downloads", "x.jpg", T0));
    expect(await createLocalMyAlbum(t.db, "Stale", [loose, "gone"])).toEqual({ id: null, created: false, added: 0, inAlbum: 0 });
    expect(await localMyAlbums(t.db)).toEqual([]);
    const empty = await create(t.db, "Empty");
    expect(empty).toMatchObject({ created: true, added: 0 });
    expect((await localMyAlbums(t.db)).map((r) => r.title)).toEqual(["Empty"]);
  });

  it("removes every copy of the same file from the album at once", async () => {
    const ia = await idOf(t, a.path);
    const album = await create(t.db, "Twice", [ia]);
    const copy = { ...a, path: `${PHONE}\\a.jpg`, folder: PHONE };
    await upsertWalkedFiles(t.db, phone, [copy]);
    await addToLocalMyAlbum(t.db, album.id, [await idOf(t, copy.path)]);
    expect(await names(t, album.id)).toEqual(["a.jpg", "a.jpg"]);
    expect(await removeFromLocalMyAlbum(t.db, album.id, [ia])).toBe(1);
    expect(await names(t, album.id)).toEqual([]);
  });

  it("sets a cover only from its own photos and falls back when it leaves", async () => {
    const ia = await idOf(t, a.path);
    const ib = await idOf(t, b.path);
    const album = await create(t.db, "Cover", [ia, ib]);
    expect(await setLocalMyAlbumCover(t.db, album.id, await idOf(t, c.path))).toBe(false);
    expect(await setLocalMyAlbumCover(t.db, album.id, ia)).toBe(true);
    expect(await localMyAlbumById(t.db, album.id)).toMatchObject({ cover_asset_id: ia, cover_id: ia });
    expect(await removeFromLocalMyAlbum(t.db, album.id, [ia, ia])).toBe(1);
    expect(await localMyAlbumById(t.db, album.id)).toMatchObject({ cover_asset_id: null, cover_id: ib, photo_count: 1 });
    expect(await setLocalMyAlbumCover(t.db, album.id, ib)).toBe(true);
    expect(await setLocalMyAlbumCover(t.db, album.id, null)).toBe(true);
    expect((await localMyAlbumById(t.db, album.id))?.cover_asset_id).toBeNull();
  });

  it("hides a deleted file in every album and shows it again when it comes back", async () => {
    const ia = await idOf(t, a.path);
    const one = await create(t.db, "One", [ia, await idOf(t, b.path)]);
    const two = await create(t.db, "Two", [ia]);
    await setLocalMyAlbumCover(t.db, two.id, ia);
    expect((await localMyAlbumsOf(t.db, ia)).map((r) => r.title)).toEqual(["One", "Two"]);
    await removeLocalPaths(t.db, [a.path]);
    expect(await names(t, one.id)).toEqual(["b.jpg"]);
    expect(await localMyAlbumById(t.db, two.id)).toMatchObject({ photo_count: 0, cover_id: null });
    await upsertWalkedFiles(t.db, pictures, [a]);
    expect(await names(t, one.id)).toEqual(["b.jpg", "a.jpg"]);
    expect(await localMyAlbumById(t.db, two.id)).toMatchObject({ photo_count: 1, cover_asset_id: ia, cover_id: ia });
  });

  it("keeps a different file saved at a deleted photo's path out of its albums", async () => {
    const ia = await idOf(t, a.path);
    const album = await create(t.db, "Strict", [ia]);
    await setLocalMyAlbumCover(t.db, album.id, ia);
    await removeLocalPaths(t.db, [a.path]);
    await upsertWalkedFiles(t.db, pictures, [{ ...a, size: 999 }]);
    expect(await idOf(t, a.path)).toBe(ia);
    expect(await names(t, album.id)).toEqual([]);
    expect(await localMyAlbumById(t.db, album.id)).toMatchObject({ photo_count: 0, cover_asset_id: null });
    await addToLocalMyAlbum(t.db, album.id, [ia]);
    expect((await localMyAlbumById(t.db, album.id))?.cover_asset_id).toBeNull();
  });

  it("keeps every photo that was at the same path, however often a new file takes it", async () => {
    const ia = await idOf(t, a.path);
    const album = await create(t.db, "Reused", [ia]);
    await removeLocalPaths(t.db, [a.path]);
    const second = { ...a, size: 200 };
    await upsertWalkedFiles(t.db, pictures, [second]);
    await addToLocalMyAlbum(t.db, album.id, [ia]);
    await removeLocalPaths(t.db, [a.path]);
    await upsertWalkedFiles(t.db, pictures, [{ ...a, size: 300 }]);
    expect(await names(t, album.id)).toEqual([]);
    await upsertWalkedFiles(t.db, phone, [{ ...second, path: `${PHONE}\\second.jpg`, name: "second.jpg", folder: PHONE }]);
    await upsertWalkedFiles(t.db, phone, [{ ...a, path: `${PHONE}\\first.jpg`, name: "first.jpg", folder: PHONE }]);
    expect(await names(t, album.id)).toEqual(["second.jpg", "first.jpg"]);
  });

  it("hides a file whose upload is still waiting, though its row stays", async () => {
    const ia = await idOf(t, a.path);
    const album = await create(t.db, "Waiting", [ia]);
    await requestUpload(t.db, a.path);
    await removeLocalPaths(t.db, [a.path]);
    expect(await localAssetByUri(t.db, a.path)).not.toBeNull();
    expect(await names(t, album.id)).toEqual([]);
    expect(await localMyAlbumsOf(t.db, ia)).toEqual([]);
    await upsertWalkedFiles(t.db, pictures, [a]);
    expect(await names(t, album.id)).toEqual(["a.jpg"]);
  });

  it("hides the photos of a removed folder and shows them again when it is added back", async () => {
    const album = await create(t.db, "Both", [await idOf(t, a.path), await idOf(t, c.path)]);
    await removeFolderRoot(t.db, phone.id);
    expect(await names(t, album.id)).toEqual(["a.jpg"]);
    await addFolderRoot(t.db, { ...phone, title: "Phone" });
    await upsertWalkedFiles(t.db, phone, [c]);
    expect(await names(t, album.id)).toEqual(["c.jpg", "a.jpg"]);
  });

  it("keeps a photo in its albums when the file is renamed", async () => {
    const ia = await idOf(t, a.path);
    const album = await create(t.db, "Renamed", [ia]);
    await renameLocalPaths(t.db, pictures, [{ from: a.path, to: `${PICTURES}\\z.jpg`, dir: false }]);
    expect(await names(t, album.id)).toEqual(["z.jpg"]);
    await renameLocalPaths(t.db, pictures, [{ from: b.path, to: `${PICTURES}\\z.jpg`, dir: false }]);
    expect(await names(t, album.id)).toEqual([]);
  });

  it("follows a rename only a rescan sees, new path first or old path first", async () => {
    const ia = await idOf(t, a.path);
    const ib = await idOf(t, b.path);
    const album = await create(t.db, "Moved", [ia, ib]);
    await setLocalMyAlbumCover(t.db, album.id, ia);
    const renamed = { ...a, path: `${PICTURES}\\x\\renamed.jpg`, name: "renamed.jpg", folder: `${PICTURES}\\x` };
    await upsertWalkedFiles(t.db, pictures, [renamed]);
    await removeLocalPaths(t.db, [a.path]);
    const moved = { ...b, path: `${PHONE}\\b.jpg`, folder: PHONE };
    await removeLocalPaths(t.db, [b.path]);
    await upsertWalkedFiles(t.db, phone, [moved]);
    expect(await names(t, album.id)).toEqual(["b.jpg", "renamed.jpg"]);
    expect(await localMyAlbumById(t.db, album.id)).toMatchObject({ photo_count: 2, cover_id: await idOf(t, renamed.path) });
  });

  it("orders album photos by date taken once it is known", async () => {
    const album = await create(t.db, "Dates", [await idOf(t, a.path), await idOf(t, b.path)]);
    await applyFileMetadata(t.db, [
      { path: b.path, format: "JPEG", width: 1, height: 1, takenAt: "2001-01-01T00:00:00", takenMs: Date.UTC(2001, 0, 1), camera: null, lens: null, lat: null, lon: null },
    ]);
    expect(await names(t, album.id)).toEqual(["a.jpg", "b.jpg"]);
  });

  it("deletes an album, leaving the photos in the library", async () => {
    const album = await create(t.db, "Gone", [await idOf(t, a.path)]);
    await deleteLocalMyAlbum(t.db, album.id);
    expect(await localMyAlbums(t.db)).toEqual([]);
    expect(await t.db.get(sql`SELECT COUNT(*) AS n FROM local_my_album_asset`)).toEqual({ n: 0 });
    expect(await localAssetByUri(t.db, a.path)).not.toBeNull();
  });

  it("keeps albums through a wipe and puts back only the files they were made of", async () => {
    const ia = await idOf(t, a.path);
    const ib = await idOf(t, b.path);
    await renameLocalPaths(t.db, pictures, [{ from: b.path, to: `${PICTURES}\\later.jpg`, dir: false }]);
    const album = await create(t.db, "Kept", [ia, ib], 5);
    await setLocalMyAlbumCover(t.db, album.id, ib, 6);
    await wipeAndRebuild(t.executor, { migrations: MIGRATIONS });
    expect(await t.db.get(sql`SELECT id, title, title_key, created_at FROM local_my_album`)).toEqual({
      id: album.id,
      title: "Kept",
      title_key: "kept",
      created_at: 5,
    });
    await addFolderRoot(t.db, { ...pictures, title: "Pictures" });
    await upsertWalkedFiles(t.db, pictures, [{ ...b, mtimeMs: T0 + 9000 }, { ...b, path: `${PICTURES}\\later.jpg`, name: "later.jpg" }]);
    expect(await names(t, album.id)).toEqual(["later.jpg"]);
    expect(await localMyAlbumById(t.db, album.id)).toMatchObject({ cover_id: await idOf(t, `${PICTURES}\\later.jpg`) });
    await upsertWalkedFiles(t.db, pictures, [a]);
    expect(await names(t, album.id)).toEqual(["later.jpg", "a.jpg"]);
  });
});
