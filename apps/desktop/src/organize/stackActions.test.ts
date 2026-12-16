import { beforeAll, describe, expect, it, vi } from "vitest";
import {
  addFolderRoot,
  applyFileMetadata,
  localTimelinePage,
  setFingerprints,
  stackCandidates,
  storedStackLayout,
  upsertWalkedFiles,
  writeStackLayout,
} from "@librephotos/local-db";

const wakes = vi.hoisted(() => ({ count: 0 }));

vi.mock("../db/database", async () => ({ db: (await import("../test/nodeDb")).sharedNodeDb().db }));
vi.mock("../ipc", () => ({ inTauri: true }));
vi.mock("../library/indexer", () => ({
  wakeStacksSoon: () => {
    wakes.count++;
  },
}));
vi.mock("../edits/serverSync", () => ({ syncLocalFlags: async () => 0 }));
vi.mock("../edits/photoEdits", () => ({
  inPhotoLane: <T>(_path: string, run: () => Promise<T>) => run(),
  newBulkRun: () => undefined,
  planPhotoEdit: () => null,
}));

const { db } = await import("../db/database");
const { fileOf } = await import("../library/api");
const { moveToTrash } = await import("../edits/localFlags");
const { withStacked } = await import("./stackActions");
const { planStackLayout } = await import("./stackLayout");

const ROOT = "/p";
const inTrash = async () => (await db.all<{ uri: string }>(`SELECT uri FROM local_asset WHERE trashed_at IS NOT NULL`)).map(r => r.uri).sort();
const walkedIn = (root: string, name: string, kind: "image" | "raw" = "image") => ({ path: `${root}/${name}`, folder: root, name, size: 10, mtimeMs: 1, kind });
const walked = (name: string, kind: "image" | "raw" = "image") => walkedIn(ROOT, name, kind);

beforeAll(async () => {
  await addFolderRoot(db, { id: "r", path: ROOT, title: "p" }, 1);
  await upsertWalkedFiles(db, { id: "r", path: ROOT }, [walked("B1.jpg"), walked("B2.jpg"), walked("B2.nef", "raw"), walked("B3.jpg"), walked("solo.jpg")]);
  const ids = new Map((await db.all<{ id: string; uri: string }>(`SELECT id, uri FROM local_asset`)).map(r => [r.uri, r.id]));
  const id = (name: string) => ids.get(`${ROOT}/${name}`) ?? "";
  await writeStackLayout(
    db,
    { variants: [], stacks: [] },
    {
      variants: [{ assetId: id("B2.nef"), mainId: id("B2.jpg") }],
      stacks: [{ id: `burst:${id("B1.jpg")}`, kind: "burst", primaryId: id("B2.jpg"), members: [id("B1.jpg"), id("B2.jpg"), id("B3.jpg")] }],
    },
  );
});

describe("acting on a stack tile", () => {
  it("trashes every frame and RAW file of the stack, and counts them all", async () => {
    const page = await localTimelinePage(db, { limit: 10, cursor: null });
    const tiles = page.rows.map(fileOf);
    expect(tiles.map(t => t.name).sort()).toEqual(["B2.jpg", "solo.jpg"]);
    const all = await withStacked(tiles);
    expect(all).toHaveLength(5);
    const result = await moveToTrash(all);
    expect(result.done).toHaveLength(5);
    expect(await inTrash()).toEqual(["/p/B1.jpg", "/p/B2.jpg", "/p/B2.nef", "/p/B3.jpg", "/p/solo.jpg"]);
    expect(wakes.count).toBe(1);
  });
});

describe("a burst and its backup copy", () => {
  it("stack apart, and trashing one stack leaves the other", async () => {
    const roots = [
      { id: "photos", path: "/photos" },
      { id: "backup", path: "/backup" },
    ];
    const names = ["A1.jpg", "A2.jpg", "A3.jpg"];
    for (const root of roots) {
      await addFolderRoot(db, { ...root, title: root.id }, 1);
      await upsertWalkedFiles(db, root, names.map(n => walkedIn(root.path, n)));
      await applyFileMetadata(
        db,
        names.map((n, i) => ({
          path: `${root.path}/${n}`,
          format: "JPEG",
          width: 10,
          height: 10,
          takenAt: `2020-01-01T12:00:0${i}`,
          takenMs: Date.UTC(2020, 0, 1, 12, 0, i),
          camera: "Canon EOS R5",
          cameraModel: "Canon EOS R5",
          lens: null,
          lat: null,
          lon: null,
          sequenceNumber: i + 1,
        })),
        [],
      );
      await setFingerprints(db, names.map(n => ({ path: `${root.path}/${n}`, md5: `md5-${n}` })));
    }
    await writeStackLayout(db, await storedStackLayout(db), planStackLayout(await stackCandidates(db)));
    const tile = async (rootId: string) => (await localTimelinePage(db, { rootId, limit: 10, cursor: null })).rows.map(fileOf);
    const photos = await tile("photos");
    expect(photos.map(f => [f.name, f.stack?.count])).toEqual([["A2.jpg", 3]]);
    await moveToTrash(await withStacked(photos));
    expect((await inTrash()).filter(p => p.startsWith("/photos/"))).toEqual(["/photos/A1.jpg", "/photos/A2.jpg", "/photos/A3.jpg"]);
    await writeStackLayout(db, await storedStackLayout(db), planStackLayout(await stackCandidates(db)));
    expect((await tile("backup")).map(f => [f.path, f.stack?.count])).toEqual([["/backup/A2.jpg", 3]]);
    expect(await tile("photos")).toEqual([]);
  });
});
