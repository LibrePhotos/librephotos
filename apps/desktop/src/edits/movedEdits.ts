import { attachedPhotoEdits, isKnownFile, moveLocalPhotoEdit, type AttachedPhotoEdit } from "@librephotos/local-db";
import { db } from "../db/database";
import { goneFrom, md5File, statPaths, type FsEntry, type FsRenamed } from "../db/seams";

export const folderOf = (path: string): string => path.slice(0, Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\")) + 1);

export const md5OrNull = (path: string): Promise<string | null> => md5File(path).catch(() => null);

type Stamped = Pick<AttachedPhotoEdit, "size_bytes" | "modified_at">;

export const isOfFile = (edit: Stamped, entry: FsEntry | null): boolean =>
  entry !== null && edit.size_bytes === entry.size && edit.modified_at === entry.mtimeMs;

type RootOf = (path: string) => Promise<string | null>;

async function hasLeft(uri: string, entry: FsEntry, rootOf: RootOf): Promise<boolean> {
  const [now] = await statPaths([uri]);
  if (now) return now.path === entry.path;
  return goneFrom(uri, (await rootOf(uri)) ?? folderOf(uri)).catch(() => false);
}

async function editThatMovedTo(entry: FsEntry, edits: readonly AttachedPhotoEdit[], rootOf: RootOf): Promise<AttachedPhotoEdit | null> {
  if (await isKnownFile(db, entry)) return null;
  const left: AttachedPhotoEdit[] = [];
  for (const edit of edits) if (edit.md5 !== null && (await hasLeft(edit.uri, entry, rootOf))) left.push(edit);
  if (left.length === 0) return null;
  const md5 = await md5OrNull(entry.path);
  const moved = left.filter(edit => edit.md5 === md5);
  return moved.length === 1 ? (moved[0] ?? null) : null;
}

export async function moveEditsWithTheirFiles(found: readonly FsEntry[], rootOf: RootOf): Promise<void> {
  let edits = await attachedPhotoEdits(db);
  const sizes = new Set(edits.map(e => e.size_bytes));
  for (const entry of found) {
    if (!sizes.has(entry.size)) continue;
    const alike = edits.filter(e => e.size_bytes === entry.size);
    if (alike.some(e => e.uri === entry.path)) continue;
    const moved = await editThatMovedTo(entry, alike, rootOf);
    if (!moved) continue;
    const now = { uri: entry.path, size_bytes: entry.size, modified_at: entry.mtimeMs };
    await moveLocalPhotoEdit(db, moved, entry.path, { sizeBytes: entry.size, modifiedAt: entry.mtimeMs });
    edits = edits.filter(e => e.uri !== entry.path).map(e => (e.id === moved.id ? { ...e, ...now } : e));
  }
}

function pathBefore(uri: string, from: string, to: string, dir: boolean): string | null {
  if (!dir) return uri === to ? from : null;
  return uri.startsWith(`${to}/`) || uri.startsWith(`${to}\\`) ? from + uri.slice(to.length) : null;
}

async function isReplaced(edit: AttachedPhotoEdit, arriving: AttachedPhotoEdit | undefined): Promise<boolean> {
  const [entry] = await statPaths([edit.uri]);
  if (!entry) return false;
  if (!isOfFile(edit, entry) || edit.md5 === null || edit.md5 !== (await md5OrNull(edit.uri))) return true;
  return arriving !== undefined && arriving.md5 === edit.md5 && isOfFile(arriving, entry) && arriving.updated_at > edit.updated_at;
}

export async function editsReplacedBy(renames: readonly FsRenamed[]): Promise<string[]> {
  const edits = await attachedPhotoEdits(db);
  const replaced: string[] = [];
  for (const edit of edits) {
    if (renames.some(r => pathBefore(edit.uri, r.to, r.from, r.dir) !== null)) continue;
    const before = renames.map(r => pathBefore(edit.uri, r.from, r.to, r.dir)).find(path => path !== null);
    if (before && (await isReplaced(edit, edits.find(e => e.uri === before)))) replaced.push(edit.id);
  }
  return replaced;
}
