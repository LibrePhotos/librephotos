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
import { inPhotoLane } from "./photoEdits";
import { queueFlagSync } from "./serverSync";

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
  await queueFlagSync(changed, ["hidden"]).catch(warnSync);
  return split(files, changed);
}

export async function setArchived<T extends LocalPhoto>(files: readonly T[], archived: boolean): Promise<BulkResult<T>> {
  const changed = await setLocalArchived(db, files.map(f => f.id), archived);
  await queueFlagSync(changed, ["archived"]).catch(warnSync);
  return split(files, changed);
}

export async function moveToTrash<T extends LocalPhoto>(files: readonly T[], now = Date.now()): Promise<BulkResult<T>> {
  return split(files, await trashLocalAssets(db, files.map(f => f.id), now));
}

export async function restoreFromTrash<T extends LocalPhoto>(files: readonly T[]): Promise<BulkResult<T>> {
  const restored = await Promise.all(files.map(f => inPhotoLane(f.path, () => restoreLocalAssets(db, [f.id]))));
  return split(files, restored.flat());
}

const EXPIRED_PAGE = 500;

export type EmptyOptions = BulkOptions & { trashedBefore?: number };

async function recycle(file: LocalPhoto, trashedBefore: number | undefined): Promise<"done" | "skipped"> {
  const claim = await trashedLocalAsset(db, file.id);
  if (claim === null || claim.uri !== file.path) return "skipped";
  if (trashedBefore !== undefined && claim.trashed_at > trashedBefore) return "skipped";
  const [present] = await statPaths([file.path]);
  if (present && (present.size !== claim.size_bytes || present.mtimeMs !== claim.modified_at)) return "skipped";
  if (present) await trashFile(file.path);
  await removeLocalPaths(db, [file.path]);
  await clearTrashMark(db, file.path);
  return "done";
}

export function emptyTrash<T extends LocalPhoto>(files: readonly T[], options: EmptyOptions = {}): Promise<BulkResult<T>> {
  const { trashedBefore, ...bulk } = options;
  return runBounded(files, file => inPhotoLane(file.path, () => recycle(file, trashedBefore)), bulk);
}

async function verifiedExpired(now: number): Promise<LocalPhoto[]> {
  const out: LocalPhoto[] = [];
  let after: TrashCursor | null = null;
  for (;;) {
    const page = await expiredLocalTrash(db, now, EXPIRED_PAGE, after);
    if (page.length === 0) return out;
    const unverified = new Set(await withoutRecycleBin(page.map(r => r.uri)));
    out.push(...page.filter(r => !unverified.has(r.uri)).map(r => ({ id: r.id, path: r.uri })));
    const last = page[page.length - 1];
    if (page.length < EXPIRED_PAGE || last === undefined) return out;
    after = { trashedAt: last.trashed_at, id: last.id };
  }
}

export async function emptyExpiredTrash(now = Date.now()): Promise<number> {
  if (await trashMarkedAfter(db, now)) return 0;
  const recyclable = await verifiedExpired(now);
  if (recyclable.length === 0) return 0;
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
