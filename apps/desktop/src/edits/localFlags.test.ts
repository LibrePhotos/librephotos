import { describe, expect, it, vi, beforeEach } from "vitest";

const fake = vi.hoisted(() => ({
  disk: new Map<string, { size: number; mtimeMs: number }>(),
  synced: 0,
  recycled: [] as string[],
  noBin: new Set<string>(),
  gate: null as Promise<void> | null,
  lanes: new Map<string, Promise<unknown>>(),
}));

vi.mock("../db/database", async () => ({ db: (await import("../test/nodeDb")).createNodeDb().db }));
vi.mock("../ipc", () => ({
  trashFile: async (path: string) => {
    if (fake.gate) await fake.gate;
    fake.disk.delete(path);
    fake.recycled.push(path);
  },
  withoutRecycleBin: async (paths: string[]) => paths.filter(p => fake.noBin.has(p)),
}));
vi.mock("../db/seams", () => ({
  statPaths: async (paths: string[]) =>
    paths.map(path => {
      const file = fake.disk.get(path);
      return file ? { path, ...file } : null;
    }),
}));
vi.mock("./serverSync", () => ({
  syncLocalFlags: async () => {
    fake.synced++;
    return 0;
  },
}));
vi.mock("./photoEdits", () => ({
  inPhotoLane: <T,>(path: string, work: () => Promise<T>): Promise<T> => {
    const run = (fake.lanes.get(path) ?? Promise.resolve()).then(work);
    fake.lanes.set(
      path,
      run.then(
        () => undefined,
        () => undefined,
      ),
    );
    return run;
  },
}));

import { addFolderRoot, LOCAL_TRASH_MS, localAssetByUri, localTrash, upsertWalkedFiles, type WalkedFile } from "@librephotos/local-db";
import { sql } from "drizzle-orm";
import { db } from "../db/database";
import { emptyExpiredTrash, emptyTrash, moveToTrash, restoreFromTrash, setHidden } from "./localFlags";

const ROOT = "/pics";
const NOW = Date.UTC(2026, 11, 12);
let n = 0;

async function photo(): Promise<{ id: string; path: string }> {
  const name = `p${++n}.jpg`;
  const file: WalkedFile = { path: `${ROOT}/${name}`, folder: ROOT, name, size: 10, mtimeMs: n, kind: "image" };
  await upsertWalkedFiles(db, { id: "root", path: ROOT }, [file]);
  fake.disk.set(file.path, { size: file.size, mtimeMs: file.mtimeMs });
  const row = await localAssetByUri(db, file.path);
  if (!row) throw new Error("no row");
  return { id: row.id, path: file.path };
}

describe("the trash on this computer", () => {
  beforeEach(async () => {
    fake.recycled = [];
    fake.synced = 0;
    fake.noBin.clear();
    fake.gate = null;
    await db.run(sql`DELETE FROM local_asset`);
    await addFolderRoot(db, { id: "root", path: ROOT, title: "pics" });
  });

  it("moves a photo to the app's trash without touching the file, and Undo restores it", async () => {
    const a = await photo();
    expect((await moveToTrash([a], NOW)).done).toEqual([a]);
    expect((await moveToTrash([a], NOW)).skipped).toEqual([a]);
    expect(fake.recycled).toEqual([]);
    expect((await restoreFromTrash([a])).done).toEqual([a]);
    expect((await localAssetByUri(db, a.path))?.trashed_at).toBeNull();
  });

  it("sends emptied photos to the Recycle Bin and drops their rows", async () => {
    const a = await photo();
    const b = await photo();
    await moveToTrash([a], NOW);
    const result = await emptyTrash([a, b]);
    expect(result.done).toEqual([a]);
    expect(result.skipped).toEqual([b]);
    expect(fake.recycled).toEqual([a.path]);
    expect(await localAssetByUri(db, a.path)).toBeNull();
    expect(await localAssetByUri(db, b.path)).not.toBeNull();
  });

  it("a restore that comes while the file is being recycled waits and reports the photo gone", async () => {
    const a = await photo();
    await moveToTrash([a], NOW);
    let open: () => void = () => undefined;
    fake.gate = new Promise(resolve => (open = resolve));
    const emptying = emptyTrash([a]);
    await new Promise(resolve => setTimeout(resolve, 20));
    const restoring = restoreFromTrash([a]);
    open();
    const [emptied, restored] = await Promise.all([emptying, restoring]);
    expect(emptied.done).toEqual([a]);
    expect(restored.done).toEqual([]);
  });

  it("an empty that comes after a restore leaves the file alone", async () => {
    const a = await photo();
    await moveToTrash([a], NOW);
    const restoring = restoreFromTrash([a]);
    const emptying = emptyTrash([a]);
    const [restored, emptied] = await Promise.all([restoring, emptying]);
    expect(restored.done).toEqual([a]);
    expect(emptied.skipped).toEqual([a]);
    expect(fake.recycled).toEqual([]);
  });

  it("drops the row of a trashed file that is already gone", async () => {
    const a = await photo();
    await moveToTrash([a], NOW);
    fake.disk.delete(a.path);
    expect((await emptyTrash([a])).done).toEqual([a]);
    expect(fake.recycled).toEqual([]);
    expect(await localAssetByUri(db, a.path)).toBeNull();
  });

  it("empties only photos older than 30 days on drives with a Recycle Bin", async () => {
    const old = await photo();
    const fresh = await photo();
    const usb = await photo();
    await moveToTrash([old, usb], NOW - LOCAL_TRASH_MS - 1);
    await moveToTrash([fresh], NOW);
    fake.noBin.add(usb.path);
    expect(await emptyExpiredTrash(NOW)).toBe(1);
    expect(fake.recycled).toEqual([old.path]);
    const left = (await localTrash(db)).map(r => r.uri);
    expect(left).toContain(fresh.path);
    expect(left).toContain(usb.path);
  });

  it("leaves a trashed photo alone when a different file now has its name", async () => {
    const a = await photo();
    await moveToTrash([a], NOW);
    fake.disk.set(a.path, { size: 99, mtimeMs: 1 });
    expect((await emptyTrash([a])).skipped).toEqual([a]);
    expect(fake.recycled).toEqual([]);
  });

  it("does not empty anything while a photo was trashed in the future", async () => {
    const old = await photo();
    const ahead = await photo();
    await moveToTrash([old], NOW - LOCAL_TRASH_MS - 1);
    await moveToTrash([ahead], NOW + 60_000);
    expect(await emptyExpiredTrash(NOW)).toBe(0);
    expect(fake.recycled).toEqual([]);
    await restoreFromTrash([ahead]);
    await emptyExpiredTrash(NOW);
    expect(fake.recycled).toContain(old.path);
  });

  it("empties expired photos that come after a full page of unverifiable ones", { timeout: 60_000 }, async () => {
    const usb = await Promise.all(Array.from({ length: 501 }, () => photo()));
    for (const f of usb) fake.noBin.add(f.path);
    await moveToTrash(usb, NOW - LOCAL_TRASH_MS - 2);
    const fixed = await photo();
    await moveToTrash([fixed], NOW - LOCAL_TRASH_MS - 1);
    await emptyExpiredTrash(NOW);
    expect(fake.recycled).toContain(fixed.path);
    expect(fake.recycled.filter(p => fake.noBin.has(p))).toEqual([]);
  });

  it("drops an expired photo whose file is gone from the Trash, and leaves one it cannot confirm", async () => {
    const gone = await photo();
    const usb = await photo();
    fake.noBin.add(gone.path);
    fake.noBin.add(usb.path);
    await moveToTrash([gone, usb], NOW - LOCAL_TRASH_MS - 1);
    fake.disk.delete(gone.path);
    expect(await emptyExpiredTrash(NOW)).toBe(1);
    expect(fake.recycled).toEqual([]);
    expect((await localTrash(db)).map(r => r.uri)).toEqual([usb.path]);
  });

  it("is not held up for good by a mark more than a day ahead", async () => {
    const old = await photo();
    const far = await photo();
    await moveToTrash([old], NOW - LOCAL_TRASH_MS - 1);
    await moveToTrash([far], NOW + 7 * 24 * 60 * 60 * 1000);
    await emptyExpiredTrash(NOW);
    expect(fake.recycled).toEqual([old.path]);
  });

  it("queues Hide for LibrePhotos only when a photo changed", async () => {
    const a = await photo();
    await setHidden([a], true);
    await setHidden([a], true);
    expect(fake.synced).toBe(1);
  });

  it("keeps hidden photos out of the trash flow", async () => {
    const a = await photo();
    expect((await setHidden([a], true)).done).toEqual([a]);
    expect((await setHidden([a], true)).skipped).toEqual([a]);
    expect((await emptyTrash([a])).skipped).toEqual([a]);
  });
});
