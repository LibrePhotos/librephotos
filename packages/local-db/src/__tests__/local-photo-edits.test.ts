import { MIGRATIONS, wipeAndRebuild } from "../migrate";
import {
  addFolderRoot,
  isKnownFile,
  localAssetByUri,
  removeFolderRoot,
  removeLocalPaths,
  renameLocalPaths,
  upsertWalkedFiles,
  type WalkedFile,
} from "../queries/library";
import {
  attachedPhotoEdits,
  earlierLocalPhotoEdits,
  followLocalPhotoEdit,
  moveLocalPhotoEdit,
  revertLocalPhotoEdits,
  savedLocalPhotoEdit,
  saveLocalPhotoEdit,
  shownLocalPhotoEdits,
  type SavedLocalPhotoEdit,
} from "../queries/local-photo-edits";
import { createTestDb, type TestDb } from "../testing";

const PICTURES = "C:\\Users\\me\\Pictures";
const pictures = { id: "root-1", path: PICTURES };

const file = (name: string, size: number, mtimeMs = 1000): WalkedFile => ({
  path: `${PICTURES}\\${name}`,
  folder: PICTURES,
  name,
  size,
  mtimeMs,
  kind: "image",
});
const stampOf = (f: WalkedFile) => ({ sizeBytes: f.size, modifiedAt: f.mtimeMs });
const recipe = (exposure: number) => JSON.stringify({ version: 1, light: { exposure } });

const a = file("a.jpg", 100);
const b = file("b.jpg", 100);

describe("photo edits kept on this computer", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { ...pictures, title: "Pictures" }, 1);
    await upsertWalkedFiles(t.db, pictures, [a]);
  });
  afterEach(() => t.close());

  const save = (f: WalkedFile, exposure: number, baseVersion = 0, now = 5): Promise<SavedLocalPhotoEdit> =>
    saveLocalPhotoEdit(
      t.db,
      {
        uri: f.path,
        file: stampOf(f),
        md5: "one",
        baseVersion,
        recipe: recipe(exposure),
        history: "[]",
        historyCursor: -1,
        width: 30,
        height: 20,
      },
      now
    );

  const rename = (from: string, to: string, dir = false, replaced: string[] = []) =>
    renameLocalPaths(t.db, pictures, [{ from, to, dir }], replaced);
  const attachedAt = async (f: WalkedFile): Promise<string[]> =>
    (await attachedPhotoEdits(t.db)).filter((e) => e.uri === f.path).map((e) => e.id);
  const shownAt = async (f: WalkedFile): Promise<string | null> => (await localAssetByUri(t.db, f.path))?.edit ?? null;
  const shown = (exposure: number) => JSON.stringify([recipe(exposure), 30, 20]);
  const offeredAt = async (f: WalkedFile) => (await earlierLocalPhotoEdits(t.db, f.path, stampOf(f))).map((e) => e.recipe);

  it("shows a saved edit with the photo and gives it back to the editor", async () => {
    expect(await save(a, 1)).toEqual({ status: "saved", version: 1 });
    expect(await shownAt(a)).toBe(shown(1));
    expect(await savedLocalPhotoEdit(t.db, a.path, stampOf(a))).toMatchObject({ recipe: recipe(1), version: 1, md5: "one" });
    expect(await shownLocalPhotoEdits(t.db)).toEqual([
      { uri: a.path, recipe: recipe(1), width: 30, height: 20, size_bytes: 100, modified_at: 1000 },
    ]);
  });

  it("refuses a save over a newer edit and takes it with that edit's version", async () => {
    await save(a, 1);
    expect(await save(a, 2)).toEqual({ status: "movedOn", version: 1 });
    expect(await shownAt(a)).toBe(shown(1));
    expect(await save(a, 2, 1)).toEqual({ status: "saved", version: 2 });
    expect(await shownAt(a)).toBe(shown(2));
    expect(await attachedPhotoEdits(t.db)).toHaveLength(1);
  });

  it("goes back to the original", async () => {
    await save(a, 1);
    await revertLocalPhotoEdits(t.db, a.path);
    expect(await shownAt(a)).toBeNull();
    expect(await offeredAt(a)).toEqual([]);
    expect(await save(a, 2)).toEqual({ status: "saved", version: 1 });
  });

  it("takes an edit off a photo another program changed and gives it back with the file", async () => {
    await save(a, 1);
    const changed = { ...a, size: 101, mtimeMs: 2000 };
    await upsertWalkedFiles(t.db, pictures, [changed]);
    expect(await shownAt(a)).toBeNull();
    expect(await offeredAt(changed)).toEqual([recipe(1)]);
    await upsertWalkedFiles(t.db, pictures, [a]);
    expect(await shownAt(a)).toBe(shown(1));
  });

  it("keeps the edit of an earlier version of a file when the new version gets its own", async () => {
    await save(a, 1);
    const changed = { ...a, size: 101, mtimeMs: 2000 };
    await upsertWalkedFiles(t.db, pictures, [changed]);
    expect(await save(changed, 2, 0, 6)).toEqual({ status: "saved", version: 1 });
    expect(await shownAt(a)).toBe(shown(2));
    expect(await offeredAt(changed)).toEqual([recipe(2), recipe(1)]);
  });

  it("follows the app's own write into the file", async () => {
    await save(a, 1);
    const written = { ...a, size: 140, mtimeMs: 3000 };
    await followLocalPhotoEdit(t.db, a.path, stampOf(a), { ...stampOf(written), md5: "two" });
    await upsertWalkedFiles(t.db, pictures, [written]);
    expect(await shownAt(a)).toBe(shown(1));
    expect(await attachedPhotoEdits(t.db)).toMatchObject([{ uri: a.path, md5: "two" }]);
  });

  it("goes with a renamed file, and not to another file with the same size and time", async () => {
    await save(a, 1);
    await upsertWalkedFiles(t.db, pictures, [b]);
    await removeLocalPaths(t.db, [a.path]);
    expect(await shownAt(b)).toBeNull();
    await upsertWalkedFiles(t.db, pictures, [a]);
    expect(await shownAt(a)).toBe(shown(1));
    const c = file("c.jpg", 100);
    await rename(a.path, c.path);
    expect(await shownAt(c)).toBe(shown(1));
    expect(await shownAt(b)).toBeNull();
  });

  it("does not show an edit on a file that is renamed over the edited one", async () => {
    await upsertWalkedFiles(t.db, pictures, [b]);
    await save(a, 1);
    await rename(b.path, a.path, false, await attachedAt(a));
    expect(await shownAt(a)).toBeNull();
    expect(await offeredAt(a)).toEqual([recipe(1)]);
    await upsertWalkedFiles(t.db, pictures, [b]);
    await save(b, 2);
    await save(a, 3);
    await rename(b.path, a.path, false, await attachedAt(a));
    expect(await shownAt(a)).toBe(shown(2));
    expect(await offeredAt(a)).toHaveLength(3);
  });

  it("stays when an edit of the photo arrives with a rename that is told late, which is kept to be offered", async () => {
    const inside = (dir: string): WalkedFile => ({ ...a, path: `${PICTURES}\\${dir}\\a.jpg`, folder: `${PICTURES}\\${dir}` });
    for (const [before, after, dir] of [[a, b, false], [inside("trip"), inside("Trip"), true]] as const) {
      await upsertWalkedFiles(t.db, pictures, [before]);
      await save(before, 1);
      await upsertWalkedFiles(t.db, pictures, [after]);
      await save(after, 2, 0, 6);
      await rename(dir ? before.folder : before.path, dir ? after.folder : after.path, dir);
      expect(await shownAt(after)).toBe(shown(2));
      expect(await offeredAt(after)).toEqual(expect.arrayContaining([recipe(2), recipe(1)]));
      expect((await localAssetByUri(t.db, before.path))?.id).toBeUndefined();
    }
    expect((await shownLocalPhotoEdits(t.db)).map((e) => e.uri)).toEqual([inside("Trip").path, b.path].sort());
    expect(await t.db.all("SELECT uri FROM local_asset")).toHaveLength(2);
  });

  it("offers the edit of the version that came back before a newer one", async () => {
    await save(a, 1);
    const changed = { ...a, size: 101, mtimeMs: 2000 };
    await upsertWalkedFiles(t.db, pictures, [changed]);
    await save(changed, 2, 0, 6);
    expect(await offeredAt(changed)).toEqual([recipe(2), recipe(1)]);
    expect(await offeredAt(a)).toEqual([recipe(1), recipe(2)]);
  });

  it("goes with its folder, also onto a folder where an edit was left", async () => {
    const inside = (dir: string): WalkedFile => ({ ...a, path: `${PICTURES}\\${dir}\\a.jpg`, folder: `${PICTURES}\\${dir}` });
    const [before, after, left] = [inside("Trip"), inside("Trip 2"), { ...inside("Trip 2"), name: "left.jpg", path: `${PICTURES}\\Trip 2\\left.jpg` }];
    await upsertWalkedFiles(t.db, pictures, [before, after, left]);
    await save(before, 1);
    await save(after, 2);
    await save(left, 3);
    await removeLocalPaths(t.db, [after.path]);
    await rename(before.folder, after.folder, true, await attachedAt(after));
    expect(await shownAt(after)).toBe(shown(1));
    expect(await shownAt(left)).toBe(shown(3));
    expect(await offeredAt(after)).toContain(recipe(2));
  });

  it("is moved to a file that was found to be the same one, once", async () => {
    await save(a, 1);
    await save(b, 2);
    const held = (await attachedPhotoEdits(t.db)).find((e) => e.uri === a.path);
    if (!held) throw new Error("no edit");
    await moveLocalPhotoEdit(t.db, held, b.path, { sizeBytes: 100, modifiedAt: 2000 });
    await upsertWalkedFiles(t.db, pictures, [{ ...b, mtimeMs: 2000 }]);
    expect(await shownAt(b)).toBe(shown(1));
    expect(await offeredAt(b)).toEqual(expect.arrayContaining([recipe(1), recipe(2)]));
    await moveLocalPhotoEdit(t.db, held, file("c.jpg", 100).path, stampOf(b));
    expect(await shownAt(b)).toBe(shown(1));
  });

  it("stays while its folder is away and while the library is read again", async () => {
    await save(a, 1);
    await removeFolderRoot(t.db, pictures.id);
    await addFolderRoot(t.db, { ...pictures, title: "Pictures" }, 1);
    await upsertWalkedFiles(t.db, pictures, [a]);
    expect(await shownAt(a)).toBe(shown(1));
    await wipeAndRebuild(t.executor, { migrations: MIGRATIONS });
    await addFolderRoot(t.db, { ...pictures, title: "Pictures" }, 1);
    await upsertWalkedFiles(t.db, pictures, [{ ...a, size: 300, mtimeMs: 9000 }, b]);
    expect(await shownAt(a)).toBeNull();
    expect(await shownAt(b)).toBeNull();
    await upsertWalkedFiles(t.db, pictures, [a]);
    expect(await shownAt(a)).toBe(shown(1));
  });

  it("knows a file only by its path, size and time together", async () => {
    expect(await isKnownFile(t.db, a)).toBe(true);
    expect(await isKnownFile(t.db, b)).toBe(false);
    expect(await isKnownFile(t.db, { ...a, mtimeMs: 1 })).toBe(false);
  });
});
