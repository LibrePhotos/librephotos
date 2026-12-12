import { sql } from "drizzle-orm";
import {
  addFolderRoot,
  applyFileMetadata,
  carryFlagsOfGone,
  folderRoots,
  localAssetByUri,
  localTimelinePage,
  removeLocalPaths,
  renameLocalPaths,
  upsertWalkedFiles,
  type PhotosView,
  type WalkedFile,
} from "../queries/library";
import { libraryMemories } from "../queries/library-memories";
import {
  classifyScreenshots,
  clearTrashMark,
  expiredLocalTrash,
  LOCAL_TRASH_MS,
  localTrash,
  localTrashCount,
  restoreLocalAssets,
  setLocalArchived,
  setLocalHidden,
  trashedLocalAsset,
  trashLocalAssets,
  trashMarkedAfter,
  unclassifiedScreenshots,
  ARCHIVED_BIT,
  CLOCK_SLACK_MS,
  flagsQueued,
  flagsToSync,
  HIDDEN_BIT,
  markSetFlagsForSync,
} from "../queries/local-flags";
import { enqueueBackups, localBackupCounts } from "../queries/upload-queue";
import { addToLocalMyAlbum, createLocalMyAlbum, localMyAlbumPhotos, localMyAlbums } from "../queries/local-my-albums";
import { localMetadataValues, localSearchSuggestions, searchLocalAssets } from "../queries/local-search";
import { createTestDb, type TestDb } from "../testing";

const ROOT = "/home/me/Pictures";
const root = { id: "root-1", path: ROOT };
const TODAY = new Date(2026, 11, 11, 15);
const NOW = Date.UTC(2026, 11, 11);

function walked(name: string, dir = ROOT): WalkedFile {
  return { path: `${dir}/${name}`, folder: dir, name, size: 1000, mtimeMs: Date.UTC(2026, 0, 1) + name.length, kind: "image" };
}

async function photo(t: TestDb, name: string, over: { camera?: string; lat?: number } = {}) {
  await upsertWalkedFiles(t.db, root, [walked(name)]);
  await applyFileMetadata(t.db, [
    {
      path: `${ROOT}/${name}`,
      format: "JPEG",
      width: 400,
      height: 300,
      takenAt: "2025-12-11T10:00:00",
      takenMs: Date.parse("2025-12-11T10:00:00Z"),
      camera: over.camera ?? "Canon",
      cameraModel: over.camera ?? "Canon",
      lens: null,
      lat: over.lat ?? null,
      lon: over.lat ?? null,
    },
  ]);
}

async function idOf(t: TestDb, name: string): Promise<string> {
  const row = await localAssetByUri(t.db, `${ROOT}/${name}`);
  if (!row) throw new Error(`no row for ${name}`);
  return row.id;
}

async function view(t: TestDb, name: PhotosView, rootId: string | null = null): Promise<(string | null)[]> {
  const page = await localTimelinePage(t.db, { view: name, rootId, limit: 100 });
  return page.rows.map((r) => r.name).sort();
}

describe("hidden, archived and trashed photos on this computer", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { ...root, title: "Pictures" }, 5);
    for (const name of ["plain.jpg", "hidden.jpg", "archived.jpg", "trashed.jpg"]) await photo(t, name);
    await setLocalHidden(t.db, [await idOf(t, "hidden.jpg")], true);
    await setLocalArchived(t.db, [await idOf(t, "archived.jpg")], true);
    await trashLocalAssets(t.db, [await idOf(t, "trashed.jpg")], NOW);
  });
  afterEach(() => t.close());

  it("keeps the timeline to photos that are neither hidden, archived nor trashed", async () => {
    expect(await view(t, "all")).toEqual(["plain.jpg"]);
  });

  it("counts only the photos a folder shows, so hiding one does not give it away", async () => {
    expect((await folderRoots(t.db)).map((r) => [r.file_count, r.shown_count, r.timeline_count])).toEqual([[4, 2, 1]]);
  });

  it("shows archived photos in a folder, in Recently added and in the Archive view", async () => {
    expect(await view(t, "all", root.id)).toEqual(["archived.jpg", "plain.jpg"]);
    expect(await view(t, "recent")).toEqual(["archived.jpg", "plain.jpg"]);
    expect(await view(t, "archived")).toEqual(["archived.jpg"]);
  });

  it("lists hidden photos only in the Hidden view and trashed ones only in the Trash", async () => {
    expect(await view(t, "hidden")).toEqual(["hidden.jpg"]);
    expect(await view(t, "trash")).toEqual(["trashed.jpg"]);
  });

  it("puts a hidden photo that is trashed in the Trash, not in Hidden", async () => {
    await trashLocalAssets(t.db, [await idOf(t, "hidden.jpg")], NOW);
    expect(await view(t, "hidden")).toEqual([]);
    expect(await view(t, "trash")).toEqual(["hidden.jpg", "trashed.jpg"]);
  });

  it("finds archived photos in search but never hidden or trashed ones", async () => {
    expect((await searchLocalAssets(t.db, "jpg")).map((r) => r.name).sort()).toEqual(["archived.jpg", "plain.jpg"]);
    const suggested = await localSearchSuggestions(t.db, "hidden");
    expect(suggested.files.map((r) => r.name)).toEqual([]);
    expect(await localMetadataValues(t.db, "camera")).toEqual([{ value: "Canon", count: 2 }]);
  });

  it("leaves hidden, archived and trashed photos out of memories", async () => {
    const memories = await libraryMemories(t.db, { today: TODAY });
    expect(memories.flatMap((m) => m.items.map((r) => r.name))).toEqual(["plain.jpg"]);
  });

  it("keeps archived photos in albums but not hidden or trashed ones", async () => {
    const ids = await Promise.all(["plain.jpg", "hidden.jpg", "archived.jpg", "trashed.jpg"].map((n) => idOf(t, n)));
    const made = await createLocalMyAlbum(t.db, "Trip", ids);
    if (made.id === null) throw new Error("no album");
    expect(made.added).toBe(4);
    expect((await localMyAlbumPhotos(t.db, made.id)).map((r) => r.name).sort()).toEqual(["archived.jpg", "plain.jpg"]);
    expect((await localMyAlbums(t.db))[0]?.photo_count).toBe(2);
    await restoreLocalAssets(t.db, [ids[3] ?? ""]);
    await addToLocalMyAlbum(t.db, made.id, []);
    expect((await localMyAlbumPhotos(t.db, made.id)).map((r) => r.name).sort()).toEqual(["archived.jpg", "plain.jpg", "trashed.jpg"]);
  });

  it("reports only the photos whose flag changed, so Undo puts back just those", async () => {
    const plain = await idOf(t, "plain.jpg");
    const trashed = await idOf(t, "trashed.jpg");
    expect(await trashLocalAssets(t.db, [plain, trashed], NOW + 5)).toEqual([plain]);
    expect((await trashedLocalAsset(t.db, trashed))?.trashed_at).toBe(NOW);
    expect(await restoreLocalAssets(t.db, [plain])).toEqual([plain]);
    expect(await restoreLocalAssets(t.db, [plain])).toEqual([]);
    expect(await setLocalHidden(t.db, [plain], false)).toEqual([]);
  });

  it("lists the trash oldest first and empties only what is older than 30 days", async () => {
    await photo(t, "old.jpg");
    await trashLocalAssets(t.db, [await idOf(t, "old.jpg")], NOW - LOCAL_TRASH_MS - 1);
    expect((await localTrash(t.db)).map((r) => r.uri)).toEqual([`${ROOT}/old.jpg`, `${ROOT}/trashed.jpg`]);
    expect(await localTrashCount(t.db)).toBe(2);
    expect((await expiredLocalTrash(t.db, NOW)).map((r) => r.uri)).toEqual([`${ROOT}/old.jpg`]);
    await removeLocalPaths(t.db, [`${ROOT}/old.jpg`]);
    expect(await localTrashCount(t.db)).toBe(1);
  });

  it("keeps the flags through a rename the watcher saw", async () => {
    await renameLocalPaths(t.db, root, [{ from: `${ROOT}/hidden.jpg`, to: `${ROOT}/renamed.jpg`, dir: false }]);
    expect(await view(t, "hidden")).toEqual(["renamed.jpg"]);
  });

  it("carries hidden and archived, never the trash, to a file a rescan finds moved", async () => {
    const moved = (name: string) => ({ ...walked(name), path: `${ROOT}/sub/${name}`, folder: `${ROOT}/sub` });
    await upsertWalkedFiles(t.db, root, [moved("hidden.jpg"), moved("archived.jpg"), moved("trashed.jpg")]);
    const gone = [`${ROOT}/hidden.jpg`, `${ROOT}/archived.jpg`, `${ROOT}/trashed.jpg`];
    await carryFlagsOfGone(t.db, gone);
    await removeLocalPaths(t.db, gone);
    const row = async (name: string) => localAssetByUri(t.db, `${ROOT}/sub/${name}`);
    expect((await row("hidden.jpg"))?.hidden).toBe(1);
    expect((await row("archived.jpg"))?.archived).toBe(1);
    expect((await row("trashed.jpg"))?.trashed_at).toBeNull();
  });

  it("never hides a copy: only a file whose original vanished takes its marks", async () => {
    const copy = { ...walked("hidden.jpg"), path: `${ROOT}/copy/hidden.jpg`, folder: `${ROOT}/copy` };
    await upsertWalkedFiles(t.db, root, [copy]);
    await carryFlagsOfGone(t.db, [`${ROOT}/elsewhere.jpg`]);
    expect((await localAssetByUri(t.db, copy.path))?.hidden).toBe(0);
  });

  it("drops the trash mark when another file takes the trashed one's place", async () => {
    await upsertWalkedFiles(t.db, root, [{ ...walked("trashed.jpg"), size: 2000 }]);
    expect((await localAssetByUri(t.db, `${ROOT}/trashed.jpg`))?.trashed_at).toBeNull();
    const kept = await idOf(t, "plain.jpg");
    await trashLocalAssets(t.db, [kept], NOW);
    await upsertWalkedFiles(t.db, root, [walked("plain.jpg")]);
    expect((await trashedLocalAsset(t.db, kept))?.size_bytes).toBe(1000);
  });

  it("pages through the expired trash and notices marks from the future", async () => {
    for (const name of ["a.jpg", "b.jpg", "c.jpg"]) {
      await photo(t, name);
      await trashLocalAssets(t.db, [await idOf(t, name)], NOW - LOCAL_TRASH_MS - 10);
    }
    const first = await expiredLocalTrash(t.db, NOW, 2);
    const last = first[first.length - 1];
    if (!last) throw new Error("no page");
    const rest = await expiredLocalTrash(t.db, NOW, 2, { trashedAt: last.trashed_at, id: last.id });
    expect(first.length + rest.length).toBe(3);
    expect(await trashMarkedAfter(t.db, NOW)).toBe(false);
    expect(await trashMarkedAfter(t.db, NOW - 1)).toBe(true);
    expect(await trashMarkedAfter(t.db, NOW - 2 * CLOCK_SLACK_MS)).toBe(false);
  });

  it("marks a changed Hide or Archive for the server and clears it only while the flag is unchanged", async () => {
    const plain = await idOf(t, "plain.jpg");
    await t.db.run(sql`UPDATE local_asset SET flag_sync = 0`);
    await setLocalHidden(t.db, [plain], true);
    await setLocalArchived(t.db, [plain], true);
    const [row] = await flagsToSync(t.db, null, 10);
    expect(row).toMatchObject({ id: plain, hidden: 1, archived: 1, flag_sync: HIDDEN_BIT | ARCHIVED_BIT });
    if (!row) throw new Error("no row");
    await setLocalHidden(t.db, [plain], false);
    await flagsQueued(t.db, row);
    expect(await flagsToSync(t.db, null, 10)).toEqual([expect.objectContaining({ id: plain, hidden: 0, flag_sync: HIDDEN_BIT })]);
  });

  it("marks only the flags a photo has once it reaches the server", async () => {
    const ids = await Promise.all(["plain.jpg", "hidden.jpg", "archived.jpg"].map((n) => idOf(t, n)));
    await t.db.run(sql`UPDATE local_asset SET flag_sync = 0`);
    await markSetFlagsForSync(t.db, ids);
    const rows = await flagsToSync(t.db, null, 10);
    expect(rows.map((r) => r.flag_sync).sort()).toEqual([HIDDEN_BIT, ARCHIVED_BIT].sort());
  });

  it("clears the mark of a row kept after its file was recycled", async () => {
    await clearTrashMark(t.db, `${ROOT}/trashed.jpg`);
    expect((await localAssetByUri(t.db, `${ROOT}/trashed.jpg`))?.trashed_at).toBeNull();
  });

  it("never backs up a photo in the app's trash", async () => {
    await t.db.run(sql`UPDATE local_album SET backup_selection = 1`);
    await t.db.run(sql`UPDATE local_asset SET hash = 'h' || id`);
    await enqueueBackups(t.db, NOW);
    const queued = await t.db.all<{ name: string }>(
      sql`SELECT la.name AS name FROM upload_queue uq JOIN local_asset la ON la.id = uq.asset_id ORDER BY la.name`
    );
    expect(queued.map((r) => r.name)).toEqual(["archived.jpg", "hidden.jpg", "plain.jpg"]);
    await t.db.run(sql`INSERT INTO upload_queue (asset_id, state) SELECT id, 'pending' FROM local_asset WHERE name = 'trashed.jpg'`);
    expect((await localBackupCounts(t.db)).pending).toBe(3);
  });
});

describe("screenshots on this computer", () => {
  let t: TestDb;
  beforeEach(async () => {
    t = createTestDb();
    await addFolderRoot(t.db, { ...root, title: "Pictures" }, 5);
  });
  afterEach(() => t.close());

  async function png(name: string, over: { camera?: string; lat?: number } = {}) {
    await upsertWalkedFiles(t.db, root, [walked(name)]);
    await applyFileMetadata(t.db, [
      {
        path: `${ROOT}/${name}`,
        format: "PNG",
        width: 400,
        height: 300,
        takenAt: null,
        takenMs: null,
        camera: over.camera ?? null,
        lens: null,
        lat: over.lat ?? null,
        lon: over.lat ?? null,
      },
    ]);
  }

  it("classifies files once their metadata is read, with the server's rules", async () => {
    await png("Screenshot_2024.jpg", { camera: "Canon" });
    await png("random.png");
    await png("camera.png", { camera: "NIKON" });
    await png("located.png", { lat: 52.5 });
    await upsertWalkedFiles(t.db, root, [walked("unread.png")]);
    expect(await classifyScreenshots(t.db)).toBe(4);
    expect(await classifyScreenshots(t.db)).toBe(0);
    expect(await view(t, "screenshots")).toEqual(["Screenshot_2024.jpg", "random.png"]);
  });

  it("finds the files left to classify through an index, not by scanning the library", async () => {
    const plan = await t.db.all<{ detail: string }>(sql`EXPLAIN QUERY PLAN ${unclassifiedScreenshots(500)}`);
    expect(plan.map((r) => r.detail).join("\n")).toMatch(/USING (COVERING )?INDEX idx_local_asset_unclassified/);
  });

  it("classifies a file again after a rename or a new metadata read", async () => {
    await png("IMG_1.jpg", { camera: "Canon" });
    await classifyScreenshots(t.db);
    expect(await view(t, "screenshots")).toEqual([]);
    await renameLocalPaths(t.db, root, [{ from: ROOT, to: `${ROOT}/Screenshots`, dir: true }]);
    expect(await classifyScreenshots(t.db)).toBe(1);
    expect(await view(t, "screenshots")).toEqual(["IMG_1.jpg"]);
  });

  it("leaves screenshots out of memories, like the server", async () => {
    await photo(t, "Screenshot_2025-12-11.jpg");
    await photo(t, "beach.jpg");
    await classifyScreenshots(t.db);
    const memories = await libraryMemories(t.db, { today: TODAY });
    expect(memories.flatMap((m) => m.items.map((r) => r.name))).toEqual(["beach.jpg"]);
  });

  it("leaves hidden and trashed screenshots out of the view", async () => {
    await png("a.png");
    await png("b.png");
    await classifyScreenshots(t.db);
    await setLocalHidden(t.db, [await idOf(t, "a.png")], true);
    await trashLocalAssets(t.db, [await idOf(t, "b.png")], NOW);
    expect(await view(t, "screenshots")).toEqual([]);
  });
});
