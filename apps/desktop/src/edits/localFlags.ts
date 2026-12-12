import {
  clearTrashMark,
  expiredLocalTrash,
  LOCAL_TRASH_MS,
  removeLocalPaths,
  restoreLocalAssets,
  setLocalArchived,
  setLocalHidden,
  trashedLocalAsset,
  trashLocalAssets,
  trashMarkedAfter,
  type TrashCursor,
} from "@librephotos/local-db";
import { db } from "../db/database";
import { statPaths } from "../db/seams";
import { trashFile, withoutRecycleBin } from "../ipc";
import { emptyResult, runBounded, type BulkOptions, type BulkResult } from "../lib/runBounded";
import { wakeStacksSoon } from "../library/indexer";
import { inPhotoLane } from "./photoEdits";
import { syncLocalFlags } from "./serverSync";

export type LocalPhoto = { id: string; path: string };

function split<T extends LocalPhoto>(files: readonly T[], changed: readonly string[]): BulkResult<T> {
  const ids = new Set(changed);
  return { ...emptyResult<T>(files.length), done: files.filter(f => ids.has(f.id)), skipped: files.filter(f => !ids.has(f.id)) };
}

const warnSync = (e: unknown) => {
  console.warn("[edits] queueing a flag for LibrePhotos:", e);
  return 0;
};

export async function setHidden<T extends LocalPhoto>(files: readonly T[], hidden: boolean): Promise<BulkResult<T>> {
  const changed = await setLocalHidden(db, files.map(f => f.id), hidden);
  if (changed.length > 0) wakeStacksSoon();
  if (changed.length > 0) await syncLocalFlags().catch(warnSync);
  return split(files, changed);
}

export async function setArchived<T extends LocalPhoto>(files: readonly T[], archived: boolean): Promise<BulkResult<T>> {
  const changed = await setLocalArchived(db, files.map(f => f.id), archived);
  if (changed.length > 0) await syncLocalFlags().catch(warnSync);
  return split(files, changed);
}

export async function moveToTrash<T extends LocalPhoto>(files: readonly T[], now = Date.now()): Promise<BulkResult<T>> {
  const changed = await trashLocalAssets(db, files.map(f => f.id), now);
  if (changed.length > 0) wakeStacksSoon();
  return split(files, changed);
}

export async function restoreFromTrash<T extends LocalPhoto>(files: readonly T[]): Promise<BulkResult<T>> {
  const restored = (await Promise.all(files.map(f => inPhotoLane(f.path, () => restoreLocalAssets(db, [f.id]))))).flat();
  if (restored.length > 0) wakeStacksSoon();
  return split(files, restored);
}

const EXPIRED_PAGE = 500;

export type EmptyOptions = BulkOptions & { trashedBefore?: number; onlyGone?: boolean };

async function recycle(file: LocalPhoto, trashedBefore: number | undefined, onlyGone: boolean): Promise<"done" | "skipped"> {
  const claim = await trashedLocalAsset(db, file.id);
  if (claim === null || claim.uri !== file.path) return "skipped";
  if (trashedBefore !== undefined && claim.trashed_at > trashedBefore) return "skipped";
  const [present] = await statPaths([file.path]);
  if (present && onlyGone) return "skipped";
  if (present && (present.size !== claim.size_bytes || present.mtimeMs !== claim.modified_at)) return "skipped";
  if (present) await trashFile(file.path);
  await removeLocalPaths(db, [file.path]);
  await clearTrashMark(db, file.path);
  return "done";
}

export function emptyTrash<T extends LocalPhoto>(files: readonly T[], options: EmptyOptions = {}): Promise<BulkResult<T>> {
  const { trashedBefore, onlyGone = false, ...bulk } = options;
  return runBounded(files, file => inPhotoLane(file.path, () => recycle(file, trashedBefore, onlyGone)), bulk);
}

type Expired = { recyclable: LocalPhoto[]; gone: LocalPhoto[] };

async function sortExpired(now: number): Promise<Expired> {
  const out: Expired = { recyclable: [], gone: [] };
  let after: TrashCursor | null = null;
  for (;;) {
    const page = await expiredLocalTrash(db, now, EXPIRED_PAGE, after);
    if (page.length === 0) return out;
    const unverified = new Set(await withoutRecycleBin(page.map(r => r.uri)));
    const photos = page.map(r => ({ id: r.id, path: r.uri }));
    out.recyclable.push(...photos.filter(p => !unverified.has(p.path)));
    const doubtful = photos.filter(p => unverified.has(p.path));
    const found = await statPaths(doubtful.map(p => p.path));
    out.gone.push(...doubtful.filter((_, i) => !found[i]));
    const last = page[page.length - 1];
    if (page.length < EXPIRED_PAGE || last === undefined) return out;
    after = { trashedAt: last.trashed_at, id: last.id };
  }
}

export async function emptyExpiredTrash(now = Date.now()): Promise<number> {
  if (await trashMarkedAfter(db, now)) return 0;
  const { recyclable, gone } = await sortExpired(now);
  const trashedBefore = now - LOCAL_TRASH_MS;
  const recycled = recyclable.length === 0 ? 0 : (await emptyTrash(recyclable, { trashedBefore })).done.length;
  const dropped = gone.length === 0 ? 0 : (await emptyTrash(gone, { trashedBefore, onlyGone: true })).done.length;
  return recycled + dropped;
}

const CLEAN_EVERY_MS = 6 * 60 * 60 * 1000;
let cleaning = false;

export function startTrashCleaner(): void {
  if (cleaning) return;
  cleaning = true;
  const clean = () => {
    emptyExpiredTrash().catch((e: unknown) => console.warn("[trash] emptying expired photos:", e));
  };
  clean();
  window.setInterval(clean, CLEAN_EVERY_MS);
}
