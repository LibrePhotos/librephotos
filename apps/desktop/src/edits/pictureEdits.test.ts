import type { PhotoEditUpdate } from "@librephotos/api-client/core";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Entry = { path: string; folder: string; name: string; size: number; mtimeMs: number; sidecarMs: number | null; kind: "image" };

const fake = vi.hoisted(() => ({
  disk: new Map<string, Entry>(),
  pictures: new Map<string, string>(),
  unplugged: new Set<string>(),
  rotating: Promise.resolve(),
}));
const onFakeDisk = (path: string): Entry | undefined =>
  [...fake.disk.values()].find(entry => entry.path.toLowerCase() === path.toLowerCase());
const away = (path: string): boolean => [...fake.unplugged].some(drive => path.startsWith(drive));

vi.mock("../db/database", async () => ({ db: (await import("../test/nodeDb")).sharedNodeDb().db, hub: { watch: () => () => undefined } }));
vi.mock("../db/live", () => ({ createLiveStore: () => ({ use: () => [null, () => undefined] }) }));
vi.mock("../ipc", () => ({
  inTauri: true,
  rotateFile: async (path: string) => {
    await fake.rotating;
    put(path, 5000, 140);
    return 5000;
  },
  placesLookup: async () => [],
  placesVersion: async () => "none",
}));
vi.mock("../db/seams", () => ({
  statPaths: async (paths: string[]) => paths.map(p => (away(p) ? null : (onFakeDisk(p) ?? null))),
  goneFrom: async (path: string, folder: string) => !away(folder) && !onFakeDisk(path),
  md5File: async (path: string) => {
    const picture = away(path) ? undefined : fake.pictures.get(onFakeDisk(path)?.path ?? "");
    if (picture === undefined) throw new Error("unreadable");
    return picture;
  },
}));

const { sharedNodeDb } = await import("../test/nodeDb");
const { addFolderRoot, renameLocalPaths } = await import("@librephotos/local-db");
const { editsReplacedBy } = await import("./movedEdits");
const { inPhotoLane } = await import("./photoLane");
const { keepingPictureEdit, openPictureEdit, revertPictureEdit, savedPicture, savePictureEdit, turnPicture } = await import("./pictureEdits");
const { syncPath } = await import("../library/indexer");
const { shownLocalPhotoEdits } = await import("@librephotos/local-db");
const { db, rows } = sharedNodeDb();

const PHOTO = "D:/photos/a.jpg";
const FULL = { width: 600, height: 400 };

function put(path: string, mtimeMs: number, size = 100, picture = `${size}|${mtimeMs}`) {
  fake.pictures.set(path, picture);
  const cut = path.lastIndexOf("/");
  fake.disk.set(path, { path, folder: path.slice(0, cut), name: path.slice(cut + 1), size, mtimeMs, sidecarMs: null, kind: "image" });
}

const exposure = (value: number): PhotoEditUpdate => {
  const settings = { version: 1 as const, light: { exposure: value } };
  return { settings, history: [{ action: "set", control: "light.exposure", value, at: "2026-12-13T10:00:00Z", settings }], history_cursor: 0 };
};

const save = async (value: number, path = PHOTO) => {
  const { stamp, edit } = await openPictureEdit(path);
  return savePictureEdit(path, stamp, edit.version, exposure(value), FULL);
};

function move(from: string, to: string) {
  const entry = fake.disk.get(from);
  if (!entry) throw new Error(`no ${from}`);
  fake.disk.delete(from);
  put(to, entry.mtimeMs, entry.size, fake.pictures.get(from));
}

async function tellRename(from: string, to: string, dir = false): Promise<void> {
  const renames = [{ from, to, dir }];
  await renameLocalPaths(db, { id: "r1", path: "D:/photos" }, renames, await editsReplacedBy(renames));
}

const editsAt = async () => Object.fromEntries((await shownLocalPhotoEdits(db)).map(e => [e.uri, JSON.parse(e.recipe).light.exposure]));
const offered = async (path: string) => (await openPictureEdit(path)).earlier?.light.exposure ?? null;

const settingsNow = async (path = PHOTO) => (await openPictureEdit(path)).edit.settings;

beforeEach(async () => {
  for (const table of ["local_photo_edit", "local_asset", "local_album"]) sharedNodeDb().sqlite.exec(`DELETE FROM ${table}`);
  fake.disk.clear();
  fake.pictures.clear();
  fake.unplugged.clear();
  put(PHOTO, 1000);
  await addFolderRoot(db, { id: "r1", path: "D:/photos", title: "photos" });
  await addFolderRoot(db, { id: "r2", path: "E:/drive", title: "drive" });
});

describe("edits of photos on this computer", () => {
  it("are saved, opened again with their history and gone after a revert", async () => {
    expect(await save(0.5)).toEqual({ status: "saved", version: 1 });
    const { edit } = await openPictureEdit(PHOTO);
    expect(edit).toMatchObject({ version: 1, settings: { light: { exposure: 0.5 } }, history_cursor: 0 });
    expect(edit.history).toHaveLength(1);
    await revertPictureEdit(PHOTO);
    expect((await openPictureEdit(PHOTO)).edit).toMatchObject({ version: 0, settings: { version: 1 } });
  });

  it("work on a file that is in no library folder", async () => {
    put("E:/loose/b.jpg", 5);
    expect(await save(0.2, "E:/loose/b.jpg")).toMatchObject({ status: "saved" });
    expect(await settingsNow("E:/loose/b.jpg")).toMatchObject({ light: { exposure: 0.2 } });
  });

  it("are not saved over a newer edit of the same photo", async () => {
    const first = await openPictureEdit(PHOTO);
    await save(0.5);
    expect(await savePictureEdit(PHOTO, first.stamp, 0, exposure(1), FULL)).toEqual({ status: "movedOn", version: 1 });
    expect(await settingsNow()).toMatchObject({ light: { exposure: 0.5 } });
  });

  it("are not saved for a file that changed while the editor was open", async () => {
    const { stamp } = await openPictureEdit(PHOTO);
    put(PHOTO, 2000, 120);
    expect(await savePictureEdit(PHOTO, stamp, 0, exposure(1), FULL)).toEqual({ status: "fileChanged" });
  });

  it("are offered, not applied, after another program changed the file", async () => {
    await save(0.5);
    put(PHOTO, 2000, 120);
    const opened = await openPictureEdit(PHOTO);
    expect(opened.edit.version).toBe(0);
    expect(opened.earlier?.light.exposure).toBe(0.5);
    await expect(savedPicture(PHOTO)).rejects.toThrow();
  });

  it("stay with the photo when the app itself writes the file", async () => {
    await save(0.5);
    await keepingPictureEdit(PHOTO, async () => put(PHOTO, 3000, 130));
    expect(await settingsNow()).toMatchObject({ light: { exposure: 0.5 } });
  });

  it("turn with the photo instead of turning the file, as a step that can be undone", async () => {
    expect(await turnPicture(PHOTO, true)).toBe(5000);
    await save(0.5);
    expect(await turnPicture(PHOTO, true)).toBeNull();
    const { edit } = await openPictureEdit(PHOTO);
    expect(edit.settings).toMatchObject({ light: { exposure: 0.5 }, geometry: { orientation: 90 } });
    expect(edit.history).toHaveLength(2);
    expect(rows("SELECT width, height FROM local_photo_edit")).toEqual([{ width: 400, height: 600 }]);
  });

  it("are exported for the file they were made for", async () => {
    await save(0.5);
    expect(await savedPicture(PHOTO)).toEqual({ file: { modifiedAt: 1000, sizeBytes: 100 }, recipe: '{"version":1,"light":{"exposure":0.5}}' });
  });
});

describe("edits of photos that move, go away or look alike", () => {
  const ON_DRIVE = "E:/drive/a.jpg";
  const MOVED = "D:/photos/trip/a.jpg";

  it("go with a photo that was moved, also to another library folder", async () => {
    await syncPath(PHOTO);
    await save(0.5);
    move(PHOTO, MOVED);
    await syncPath(MOVED);
    expect(await editsAt()).toEqual({ [MOVED]: 0.5 });
    move(MOVED, ON_DRIVE);
    await syncPath(ON_DRIVE);
    expect(await editsAt()).toEqual({ [ON_DRIVE]: 0.5 });
    expect(await settingsNow(ON_DRIVE)).toMatchObject({ light: { exposure: 0.5 } });
  });

  it("stay with a photo on an unplugged drive, whatever is done to a copy of it", async () => {
    put(ON_DRIVE, 1000);
    await save(0.5, ON_DRIVE);
    fake.unplugged.add("E:");
    expect(await offered(PHOTO)).toBe(0.5);
    expect(await editsAt()).toEqual({ [ON_DRIVE]: 0.5 });
    await keepingPictureEdit(PHOTO, async () => put(PHOTO, 1500));
    expect(await editsAt()).toEqual({ [ON_DRIVE]: 0.5 });
    await save(0.9);
    await revertPictureEdit(PHOTO);
    await save(0.8);
    fake.unplugged.clear();
    expect(await editsAt()).toEqual({ [PHOTO]: 0.8, [ON_DRIVE]: 0.5 });
  });

  it("are not shown on another picture with the same size and time", async () => {
    const other = "D:/photos/b.jpg";
    await save(0.5);
    fake.disk.delete(PHOTO);
    put(other, 1000, 100, "another picture");
    await syncPath(other);
    expect(await editsAt()).toEqual({ [PHOTO]: 0.5 });
    expect(await offered(other)).toBeNull();
  });

  it("are not shown on a copy that was there before the edited one went", async () => {
    const copy = "D:/photos/copy.jpg";
    put(copy, 1000);
    await syncPath(copy);
    await save(0.5);
    fake.disk.delete(PHOTO);
    await syncPath(PHOTO);
    await syncPath(copy);
    expect(await editsAt()).toEqual({ [PHOTO]: 0.5 });
    expect(await offered(copy)).toBe(0.5);
    put(PHOTO, 1000);
    expect(await settingsNow()).toMatchObject({ light: { exposure: 0.5 } });
  });

  it("stay with the original when a copy comes into the library", async () => {
    const loose = "D:/inbox/a.jpg";
    put(loose, 1000);
    await save(0.5, loose);
    await syncPath(PHOTO);
    expect(await editsAt()).toEqual({ [loose]: 0.5 });
    expect(await offered(PHOTO)).toBeNull();
  });

  it("are offered for a file outside the library that was renamed, and kept by a new save", async () => {
    const [before, after] = ["D:/inbox/a.jpg", "D:/inbox/renamed.jpg"];
    put(before, 1000);
    await save(0.5, before);
    move(before, after);
    expect(await offered(after)).toBe(0.5);
    await save(0.7, after);
    expect(await editsAt()).toEqual({ [before]: 0.5, [after]: 0.7 });
  });

  it("are handed over to neither of two that could both be it", async () => {
    const twin = "D:/photos/twin.jpg";
    put(twin, 1000);
    await save(0.5);
    await save(0.6, twin);
    fake.disk.delete(twin);
    move(PHOTO, MOVED);
    await syncPath(MOVED);
    expect(await editsAt()).toEqual({ [PHOTO]: 0.5, [twin]: 0.6 });
    expect(await offered(MOVED)).toBe(0.6);
  });

  it("go with a photo whose name changed only its case, with or without a word from the watcher", async () => {
    const [upper, title] = ["D:/photos/A.JPG", "D:/photos/A.jpg"];
    await syncPath(PHOTO);
    await save(0.5);
    move(PHOTO, upper);
    await tellRename(PHOTO, upper);
    expect(await editsAt()).toEqual({ [upper]: 0.5 });
    move(upper, title);
    await syncPath(title);
    expect(await editsAt()).toEqual({ [title]: 0.5 });
  });

  it("are offered under the new case of a name the library was not told of", async () => {
    const [before, after] = ["D:/inbox/a.jpg", "D:/inbox/A.JPG"];
    put(before, 1000);
    await save(0.5, before);
    move(before, after);
    expect(await offered(after)).toBe(0.5);
  });

  it("do not replace a newer edit when the library hears of the new name late", async () => {
    for (const [after, dir] of [["D:/photos/A.JPG", null], ["D:/photos/other.jpg", null], ["D:/photos/Trip/a.jpg", "D:/photos/trip"]] as const) {
      const before = dir ? `${dir}/a.jpg` : PHOTO;
      put(before, 1000);
      await syncPath(before);
      await save(0.5, before);
      move(before, after);
      sharedNodeDb().sqlite.exec("UPDATE local_photo_edit SET updated_at = 1");
      expect(await savePictureEdit(after, { sizeBytes: 100, modifiedAt: 1000 }, 0, exposure(0.9), FULL)).toMatchObject({ status: "saved" });
      if (dir) await tellRename(dir, "D:/photos/Trip", true);
      else await tellRename(before, after);
      await syncPath(before);
      expect(await editsAt()).toEqual({ [after]: 0.9 });
      expect(rows("SELECT uri, detached FROM local_photo_edit ORDER BY detached")).toEqual([
        { uri: after, detached: 0 },
        { uri: after, detached: 1 },
      ]);
      await syncPath(after);
      expect(await editsAt()).toEqual({ [after]: 0.9 });
      sharedNodeDb().sqlite.exec("DELETE FROM local_photo_edit; DELETE FROM local_asset");
      fake.disk.clear();
    }
  });

  it("take the place of the edit of a photo they are renamed over", async () => {
    const other = "D:/photos/b.jpg";
    put(other, 1000, 100, "another picture");
    await save(0.5);
    await save(0.9, other);
    fake.disk.delete(other);
    move(PHOTO, other);
    await tellRename(PHOTO, other);
    expect(await editsAt()).toEqual({ [other]: 0.5 });
  });

  it("are not shown on a photo without an edit that is renamed over theirs", async () => {
    const other = "D:/photos/b.jpg";
    put(other, 1000, 100, "another picture");
    await syncPath(other);
    await save(0.5);
    fake.disk.delete(PHOTO);
    move(other, PHOTO);
    await tellRename(other, PHOTO);
    expect(await editsAt()).toEqual({});
  });

  it("go with a photo that changed places with another one", async () => {
    const other = "D:/photos/b.jpg";
    put(other, 2000, 100, "another picture");
    await save(0.5);
    await save(0.9, other);
    move(PHOTO, "D:/photos/c.jpg");
    move(other, PHOTO);
    const renames = [
      { from: PHOTO, to: "D:/photos/c.jpg", dir: false },
      { from: other, to: PHOTO, dir: false },
    ];
    await renameLocalPaths(db, { id: "r1", path: "D:/photos" }, renames, await editsReplacedBy(renames));
    expect(await editsAt()).toEqual({ "D:/photos/c.jpg": 0.5, [PHOTO]: 0.9 });
  });

  it("go with a photo to a disk that keeps times less exactly", async () => {
    const coarse = "E:/drive/a.jpg";
    const loose = "E:/inbox/a.jpg";
    await syncPath(PHOTO);
    await save(0.5);
    fake.disk.delete(PHOTO);
    put(loose, 2000, 100, "100|1000");
    expect(await offered(loose)).toBe(0.5);
    put("E:/drive/other.jpg", 2000, 100, "another picture");
    await syncPath("E:/drive/other.jpg");
    expect(await offered("E:/drive/other.jpg")).toBeNull();
    put(coarse, 2000, 100, "100|1000");
    await syncPath(coarse);
    expect(await editsAt()).toEqual({ [coarse]: 0.5 });
    expect(await settingsNow(coarse)).toMatchObject({ light: { exposure: 0.5 } });
  });

  it("are offered for the version of the file that came back", async () => {
    await save(0.5);
    put(PHOTO, 2000, 120);
    await save(0.9);
    put(PHOTO, 1000);
    expect(await offered(PHOTO)).toBe(0.5);
  });

  it("are opened after the writes to the photo that were asked for before", async () => {
    await save(0.5);
    let write = (): void => undefined;
    const writing = inPhotoLane(PHOTO, async () => {
      await new Promise<void>(done => (write = done));
      await keepingPictureEdit(PHOTO, async () => put(PHOTO, 3000, 130));
    });
    const opening = openPictureEdit(PHOTO);
    await Promise.resolve();
    write();
    await writing;
    const { stamp, edit } = await opening;
    expect(stamp).toEqual({ sizeBytes: 130, modifiedAt: 3000 });
    expect(edit.settings).toMatchObject({ light: { exposure: 0.5 } });
  });

  it("are opened after a rotation that was asked for before", async () => {
    let rotate = (): void => undefined;
    fake.rotating = new Promise<void>(done => (rotate = done));
    const turning = turnPicture(PHOTO, true);
    const opening = openPictureEdit(PHOTO);
    rotate();
    expect(await turning).toBe(5000);
    expect((await opening).stamp).toEqual({ sizeBytes: 140, modifiedAt: 5000 });
  });

  it("say so when there is nothing to export", async () => {
    await expect(savedPicture(PHOTO)).rejects.toThrow("the photo has no edit");
  });
});
