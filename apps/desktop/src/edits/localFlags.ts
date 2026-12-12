import {
  expiredLocalTrash,
  LOCAL_TRASH_MS,
  removeLocalPaths,
  restoreLocalAssets,
  setLocalArchived,
  setLocalHidden,
  trashedLocalAsset,
  trashLocalAssets,
} from "@librephotos/local-db";
import { db } from "../db/database";
import { statPaths } from "../db/seams";
import { trashFile, withoutRecycleBin } from "../ipc";
import { emptyResult, runBounded, type BulkOptions, type BulkResult } from "../lib/runBounded";
import { inPhotoLane } from "./photoEdits";

export type LocalPhoto = { id: string; path: string };

function split<T extends LocalPhoto>(files: readonly T[], changed: readonly string[]): BulkResult<T> {
  const ids = new Set(changed);
  return { ...emptyResult<T>(files.length), done: files.filter(f => ids.has(f.id)), skipped: files.filter(f => !ids.has(f.id)) };
}

export async function setHidden<T extends LocalPhoto>(files: readonly T[], hidden: boolean): Promise<BulkResult<T>> {
  return split(files, await setLocalHidden(db, files.map(f => f.id), hidden));
}

export async function setArchived<T extends LocalPhoto>(files: readonly T[], archived: boolean): Promise<BulkResult<T>> {
  return split(files, await setLocalArchived(db, files.map(f => f.id), archived));
}

export async function moveToTrash<T extends LocalPhoto>(files: readonly T[], now = Date.now()): Promise<BulkResult<T>> {
  return split(files, await trashLocalAssets(db, files.map(f => f.id), now));
}

export async function restoreFromTrash<T extends LocalPhoto>(files: readonly T[]): Promise<BulkResult<T>> {
  const restored = await Promise.all(files.map(f => inPhotoLane(f.path, () => restoreLocalAssets(db, [f.id]))));
  return split(files, restored.flat());
}

const EXPIRED_BATCH = 5000;

export type EmptyOptions = BulkOptions & { trashedBefore?: number };

async function recycle(file: LocalPhoto, trashedBefore: number | undefined): Promise<"done" | "skipped"> {
  const claim = await trashedLocalAsset(db, file.id);
  if (claim === null || claim.uri !== file.path) return "skipped";
  if (trashedBefore !== undefined && claim.trashed_at > trashedBefore) return "skipped";
  const [present] = await statPaths([file.path]);
  if (present) await trashFile(file.path);
  await removeLocalPaths(db, [file.path]);
  return "done";
}

export function emptyTrash<T extends LocalPhoto>(files: readonly T[], options: EmptyOptions = {}): Promise<BulkResult<T>> {
  const { trashedBefore, ...bulk } = options;
  return runBounded(files, file => inPhotoLane(file.path, () => recycle(file, trashedBefore)), bulk);
}

export async function emptyExpiredTrash(now = Date.now()): Promise<number> {
  const expired = (await expiredLocalTrash(db, now, EXPIRED_BATCH)).map(r => ({ id: r.id, path: r.uri }));
  if (expired.length === 0) return 0;
  const permanent = new Set(await withoutRecycleBin(expired.map(f => f.path)));
  const recyclable = expired.filter(f => !permanent.has(f.path));
  const result = await emptyTrash(recyclable, { trashedBefore: now - LOCAL_TRASH_MS });
  return result.done.length;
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
