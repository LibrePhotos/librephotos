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
    const made = await createLocalMyAlbum(t.db, "  Trip  ", ids, 10);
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

  it("keeps titles unique the way the web compares them", async () => {
    expect(localMyAlbumTitleKey("  ÄRGER ")).toBe("ärger");
    const first = await createLocalMyAlbum(t.db, "Ärger", [], 1);
    const again = await createLocalMyAlbum(t.db, "ärger ", [await idOf(t, b.path)], 2);
    expect(again).toEqual({ id: first.id, created: false });
    expect(await names(t, first.id)).toEqual(["b.jpg"]);
    const other = await createLocalMyAlbum(t.db, "Other", [], 3);
    expect(await renameLocalMyAlbum(t.db, other.id, "ÄRGER")).toBe("taken");
    expect(await renameLocalMyAlbum(t.db, other.id, "Holiday")).toBe("renamed");
    expect(await renameLocalMyAlbum(t.db, 999, "Nope")).toBe("missing");
    expect((await localMyAlbums(t.db)).map((r) => r.title)).toEqual(["Holiday", "Ärger"]);
    await expect(createLocalMyAlbum(t.db, "   ")).rejects.toThrow();
  });

  it("adds only photos in the library and counts what is already there", async () => {
    const loose = await upsertLooseFile(t.db, file("E:\\Downloads", "x.jpg", T0));
    const album = await createLocalMyAlbum(t.db, "Mix", [await idOf(t, a.path)]);
    const result = await addToLocalMyAlbum(t.db, album.id, [await idOf(t, a.path), await idOf(t, b.path), loose, "gone"]);
    expect(result).toEqual({ added: 1, inAlbum: 2 });
    expect(await addToLocalMyAlbum(t.db, 999, [await idOf(t, a.path)])).toEqual({ added: 0, inAlbum: 0 });
    expect(await t.db.get(sql`SELECT COUNT(*) AS n FROM local_my_album_asset`)).toEqual({ n: 2 });
  });

  it("sets a cover only from its own photos and falls back when it leaves", async () => {
    const ia = await idOf(t, a.path);
    const ib = await idOf(t, b.path);
    const album = await createLocalMyAlbum(t.db, "Cover", [ia, ib]);
    expect(await setLocalMyAlbumCover(t.db, album.id, await idOf(t, c.path))).toBe(false);
    expect(await setLocalMyAlbumCover(t.db, album.id, ia)).toBe(true);
    expect(await localMyAlbumById(t.db, album.id)).toMatchObject({ cover_asset_id: ia, cover_id: ia });
    expect(await removeFromLocalMyAlbum(t.db, album.id, [ia, ia])).toBe(1);
    expect(await localMyAlbumById(t.db, album.id)).toMatchObject({ cover_asset_id: null, cover_id: ib, photo_count: 1 });
    expect(await setLocalMyAlbumCover(t.db, album.id, ib)).toBe(true);
    expect(await setLocalMyAlbumCover(t.db, album.id, null)).toBe(true);
    expect((await localMyAlbumById(t.db, album.id))?.cover_asset_id).toBeNull();
  });

  it("drops a deleted file from every album and clears it as a cover", async () => {
    const ia = await idOf(t, a.path);
    const one = await createLocalMyAlbum(t.db, "One", [ia, await idOf(t, b.path)]);
    const two = await createLocalMyAlbum(t.db, "Two", [ia]);
    await setLocalMyAlbumCover(t.db, two.id, ia);
    expect((await localMyAlbumsOf(t.db, ia)).map((r) => r.title)).toEqual(["One", "Two"]);
    await removeLocalPaths(t.db, [a.path]);
    expect(await names(t, one.id)).toEqual(["b.jpg"]);
    expect(await localMyAlbumById(t.db, two.id)).toMatchObject({ photo_count: 0, cover_asset_id: null, cover_id: null });
    expect(await t.db.get(sql`SELECT COUNT(*) AS n FROM local_my_album_asset WHERE asset_id = ${ia}`)).toEqual({ n: 0 });
  });

  it("drops a file whose upload is still waiting, though its row stays", async () => {
    const ia = await idOf(t, a.path);
    const album = await createLocalMyAlbum(t.db, "Waiting", [ia]);
    await requestUpload(t.db, a.path);
    await removeLocalPaths(t.db, [a.path]);
    expect(await localAssetByUri(t.db, a.path)).not.toBeNull();
    expect(await names(t, album.id)).toEqual([]);
    expect(await localMyAlbumsOf(t.db, ia)).toEqual([]);
  });

  it("drops the photos of a removed folder and keeps the others", async () => {
    const album = await createLocalMyAlbum(t.db, "Both", [await idOf(t, a.path), await idOf(t, c.path)]);
    await removeFolderRoot(t.db, phone.id);
    expect(await names(t, album.id)).toEqual(["a.jpg"]);
    expect(await t.db.get(sql`SELECT COUNT(*) AS n FROM local_my_album_asset`)).toEqual({ n: 1 });
  });

  it("keeps a photo in its albums when the file is renamed", async () => {
    const ia = await idOf(t, a.path);
    const album = await createLocalMyAlbum(t.db, "Renamed", [ia]);
    await renameLocalPaths(t.db, pictures, [{ from: a.path, to: `${PICTURES}\\z.jpg`, dir: false }]);
    expect(await names(t, album.id)).toEqual(["z.jpg"]);
    await renameLocalPaths(t.db, pictures, [{ from: b.path, to: `${PICTURES}\\z.jpg`, dir: false }]);
    expect(await names(t, album.id)).toEqual([]);
  });

  it("orders album photos by date taken once it is known", async () => {
    const album = await createLocalMyAlbum(t.db, "Dates", [await idOf(t, a.path), await idOf(t, b.path)]);
    await applyFileMetadata(t.db, [
      { path: b.path, format: "JPEG", width: 1, height: 1, takenAt: "2001-01-01T00:00:00", takenMs: Date.UTC(2001, 0, 1), camera: null, lens: null, lat: null, lon: null },
    ]);
    expect(await names(t, album.id)).toEqual(["a.jpg", "b.jpg"]);
  });

  it("deletes an album, leaving the photos in the library", async () => {
    const album = await createLocalMyAlbum(t.db, "Gone", [await idOf(t, a.path)]);
    await deleteLocalMyAlbum(t.db, album.id);
    expect(await localMyAlbums(t.db)).toEqual([]);
    expect(await t.db.get(sql`SELECT COUNT(*) AS n FROM local_my_album_asset`)).toEqual({ n: 0 });
    expect(await localAssetByUri(t.db, a.path)).not.toBeNull();
  });

  it("keeps albums through a wipe and rebuild of the database", async () => {
    const ia = await idOf(t, a.path);
    const album = await createLocalMyAlbum(t.db, "Kept", [ia], 5);
    await setLocalMyAlbumCover(t.db, album.id, ia, 6);
    await wipeAndRebuild(t.executor, { migrations: MIGRATIONS });
    expect(await t.db.get(sql`SELECT id, title, title_key, cover_asset_id, created_at FROM local_my_album`)).toEqual({
      id: album.id,
      title: "Kept",
      title_key: "kept",
      cover_asset_id: ia,
      created_at: 5,
    });
    await addFolderRoot(t.db, { ...pictures, title: "Pictures" });
    await upsertWalkedFiles(t.db, pictures, [a]);
    expect(await names(t, album.id)).toEqual(["a.jpg"]);
  });
});
