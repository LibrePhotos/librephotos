import {
  DEFAULT_FAVORITE_MIN_RATING,
  getMeta,
  getMetaNumber,
  localAssetByUri,
  localAssetEdits,
  META_FAVORITE_MIN_RATING,
  setLocalAssetEdits,
  setMeta,
  type EditField,
  type LocalAssetEdits,
} from "@librephotos/local-db";
import { db } from "../db/database";
import { md5File, statPaths } from "../db/seams";
import { t } from "../i18n";
import { imageInfo, inTauri, writeMetadata, type FileEntry, type ImageInfo, type LatLon, type Seen, type WriteOutcome } from "../ipc";
import { forgetInfo } from "../lib/infoCache";
import { PartialFailure, reasonOf } from "../lib/runBounded";
import { placesChanged, writeLooseFile } from "../library/indexer";
import { serverUrl, signedInUser } from "../server/session";
import { EARLIER_MD5S, queueServerEdit } from "./serverSync";
import { targetFor, type MetadataTarget } from "./metadataTarget";
import { loadSettings } from "./settings";

export type PhotoEdit = { rating?: number; caption?: string; keywords?: string[]; takenAt?: string; location?: LatLon | null };

export type SaveResult = {
  modifiedMs: number;
  savedTo: MetadataTarget;
  sidecar: string | null;
  serverQueued: boolean;
};

export type Editable = {
  rating: number;
  favorite: boolean;
  favoriteMin: number;
  caption: string;
  keywords: string[];
  takenAt: string | null;
  location: LatLon | null;
  appOnly: EditField[];
  sidecar: string | null;
  writableInFile: boolean;
};

export async function favoriteMinRating(): Promise<number> {
  if (!inTauri) return DEFAULT_FAVORITE_MIN_RATING;
  return (await getMetaNumber(db, META_FAVORITE_MIN_RATING)) ?? DEFAULT_FAVORITE_MIN_RATING;
}

export function favoriteEdit(current: Editable, favorite: boolean): PhotoEdit {
  if (favorite) return { rating: Math.max(current.rating, current.favoriteMin) };
  return { rating: 0 };
}

export function editableOf(info: ImageInfo, local: LocalAssetEdits | null, favoriteMin: number): Editable {
  const appOnly = local?.appOnly ?? [];
  const has = (f: EditField) => local !== null && appOnly.includes(f);
  const rating = Math.max(0, Math.min(5, has("rating") ? (local?.rating ?? 0) : (info.rating ?? 0)));
  return {
    rating,
    favorite: rating >= favoriteMin,
    favoriteMin,
    caption: has("caption") ? (local?.caption ?? "") : (info.caption ?? ""),
    keywords: has("keywords") ? (local?.keywords ?? []) : info.keywords,
    takenAt: has("takenAt") ? (local?.takenAt ?? info.takenAt) : info.takenAt,
    location: has("location") ? (local?.location ?? null) : info.gps,
    appOnly,
    sidecar: info.sidecar,
    writableInFile: info.writableInFile,
  };
}

export function applyEdit(value: Editable, edit: PhotoEdit): Editable {
  const rating = edit.rating ?? value.rating;
  return {
    ...value,
    rating,
    favorite: rating >= value.favoriteMin,
    caption: edit.caption ?? value.caption,
    keywords: edit.keywords ?? value.keywords,
    takenAt: edit.takenAt ?? value.takenAt,
    location: edit.location !== undefined ? edit.location : value.location,
  };
}

export async function localEditsOf(path: string): Promise<LocalAssetEdits | null> {
  return inTauri ? localAssetEdits(db, path) : null;
}

async function ensureRow(path: string): Promise<{ id: string; uri: string; hash: string | null }> {
  const row = await localAssetByUri(db, path);
  if (row) return { id: row.id, uri: path, hash: row.hash };
  const [entry] = await statPaths([path]);
  if (!entry) throw new Error(t("editErrors.notMedia", { path }));
  const real = entry.path === path ? null : await localAssetByUri(db, entry.path);
  if (real) return { id: real.id, uri: entry.path, hash: real.hash };
  return { id: await writeLooseFile(entry), uri: entry.path, hash: null };
}

async function fileMd5(path: string, hash: string | null): Promise<string | null> {
  if (hash && hash.length > 32 && /^[0-9a-f]{32}/.test(hash)) return hash.slice(0, 32);
  try {
    return await md5File(path);
  } catch {
    return null;
  }
}

const MAX_EARLIER_MD5S = 8;

export async function earlierMd5s(assetId: string): Promise<string[]> {
  const raw = await getMeta(db, EARLIER_MD5S + assetId);
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((m): m is string => typeof m === "string") : [];
  } catch {
    return [];
  }
}

async function rememberMd5(assetId: string, md5: string): Promise<void> {
  const earlier = await earlierMd5s(assetId);
  if (earlier.includes(md5)) return;
  await setMeta(db, EARLIER_MD5S + assetId, JSON.stringify([...earlier, md5].slice(-MAX_EARLIER_MD5S)));
}

export function laneKey(path: string): string {
  return path.replace(/\.[^./\\]*$/, "").toLowerCase();
}

const lanes = new Map<string, Promise<unknown>>();

export function inPhotoLane<T>(path: string, work: () => Promise<T>): Promise<T> {
  const key = laneKey(path);
  const run = (lanes.get(key) ?? Promise.resolve()).then(work);
  const tail = run.then(
    () => undefined,
    () => undefined,
  );
  lanes.set(key, tail);
  void tail.then(() => {
    if (lanes.get(key) === tail) lanes.delete(key);
  });
  return run;
}

export function savePhotoEdit(file: FileEntry, edit: PhotoEdit, keywordsBefore: readonly string[] | null = null): Promise<SaveResult> {
  return inPhotoLane(file.path, () => writePhotoEdit(file, edit, keywordsBefore, null));
}

export type EditPlan = (current: Editable) => PhotoEdit | null;

export async function currentEditable(file: FileEntry): Promise<{ value: Editable; seen: Seen }> {
  const [info, local, favoriteMin] = await Promise.all([imageInfo(file.path), localEditsOf(file.path), favoriteMinRating()]);
  return { value: editableOf(info, local, favoriteMin), seen: { modifiedMs: info.modifiedMs, sidecarMs: info.sidecarMs } };
}

type Written = { edit: PhotoEdit; outcome: WriteOutcome };
export type BulkRun = { written: Map<string, Written>; storage: Map<string, string> };

export const newBulkRun = (): BulkRun => ({ written: new Map(), storage: new Map() });

export function planPhotoEdit(file: FileEntry, plan: EditPlan, run: BulkRun = newBulkRun()): Promise<SaveResult | null> {
  return inPhotoLane(file.path, async () => {
    const [{ value, seen }, { metadataTarget }] = await Promise.all([currentEditable(file), loadSettings()]);
    const storage = (metadataTarget !== "app" && value.sidecar ? value.sidecar : file.path).toLowerCase();
    run.storage.set(file.path, storage);
    const shared = run.written.get(storage);
    if (shared) {
      if (seen.sidecarMs !== shared.outcome.sidecarMs) return null;
      const outcome: WriteOutcome = { ...shared.outcome, modifiedMs: seen.modifiedMs, wroteFile: false };
      return writePhotoEdit(file, shared.edit, value.keywords, seen, { written: outcome });
    }
    const edit = plan(value);
    if (edit === null) return null;
    return writePhotoEdit(file, edit, value.keywords, seen, {
      onWritten: outcome => run.written.set(storage, { edit, outcome }),
    });
  });
}

const EDIT_FIELDS = ["rating", "caption", "keywords", "takenAt", "location"] as const;
type Field = (typeof EDIT_FIELDS)[number];

let generation = 0;
const newestWrite = new Map<string, Map<Field, number>>();
const waitingSyncs = new Map<string, number>();
const lastAppWrite = new Map<string, Seen>();

function stampWrite(path: string, edit: PhotoEdit): number {
  generation++;
  const fields = newestWrite.get(path) ?? new Map<Field, number>();
  for (const field of EDIT_FIELDS) if (edit[field] !== undefined) fields.set(field, generation);
  newestWrite.set(path, fields);
  return generation;
}

function settle(path: string, waited: boolean): void {
  const left = (waitingSyncs.get(path) ?? 0) - (waited ? 1 : 0);
  if (left > 0) {
    waitingSyncs.set(path, left);
    return;
  }
  waitingSyncs.delete(path);
  newestWrite.delete(path);
  lastAppWrite.delete(path);
}

export const trackedWrites = () => newestWrite.size;

export function unsupersededPart(path: string, edit: PhotoEdit, stamp: number): PhotoEdit | null {
  const newest = (field: Field) => edit[field] !== undefined && newestWrite.get(path)?.get(field) === stamp;
  const part: PhotoEdit = {};
  if (newest("rating")) part.rating = edit.rating;
  if (newest("caption")) part.caption = edit.caption;
  if (newest("keywords")) part.keywords = edit.keywords;
  if (newest("takenAt")) part.takenAt = edit.takenAt;
  if (newest("location")) part.location = edit.location;
  return Object.keys(part).length === 0 ? null : part;
}

type PendingSync = {
  path: string;
  name: string;
  edit: PhotoEdit;
  keywordsBefore: readonly string[] | null;
  stamp: number;
  row: { id: string; uri: string } | null;
  appOnly: boolean;
  wroteFile: boolean;
  remember: { md5: string } | null;
  account: { server: string; userId: number; md5s: string[] } | null;
  dbDone: boolean;
};

export const keptInApp = (edit: PhotoEdit, wroteFile: boolean): boolean => edit.location === null && !wroteFile;

async function changedElsewhere(s: PendingSync): Promise<boolean> {
  const ours = lastAppWrite.get(s.path);
  if (s.appOnly || !ours) return false;
  const [now] = await statPaths([s.path]);
  return !now || now.mtimeMs !== ours.modifiedMs || now.sidecarMs !== ours.sidecarMs;
}

async function finishSync(s: PendingSync): Promise<boolean> {
  if (s.remember && s.row) {
    await rememberMd5(s.row.id, s.remember.md5);
    s.remember = null;
  }
  const edit = unsupersededPart(s.path, s.edit, s.stamp);
  if (edit === null) return false;
  if (!s.dbDone) {
    if (s.row) await setLocalAssetEdits(db, s.row.uri, edit, { appOnly: s.appOnly || keptInApp(edit, s.wroteFile) });
    s.dbDone = true;
    if (edit.location !== undefined) placesChanged();
  }
  forgetInfo(s.path);
  return s.account !== null && s.account.md5s.length > 0 && (await queueServerEdit(s.account, edit, s.keywordsBefore)) > 0;
}

export const RESYNC_DELAYS_MS = [5_000, 30_000, 120_000, 600_000] as const;

type LateSyncListener = (text: string) => void;
const lateSyncListeners = new Set<LateSyncListener>();

export function onLateSyncProblem(listener: LateSyncListener): () => void {
  lateSyncListeners.add(listener);
  return () => {
    lateSyncListeners.delete(listener);
  };
}

function tell(text: string): void {
  for (const listener of lateSyncListeners) listener(text);
}

async function resync(s: PendingSync): Promise<void> {
  if (await changedElsewhere(s)) {
    tell(t("editErrors.changedElsewhere", { name: s.name }));
    return;
  }
  await finishSync(s);
}

function resyncLater(s: PendingSync, attempt: number): void {
  const delay = RESYNC_DELAYS_MS[attempt];
  if (delay === undefined) {
    tell(s.dbDone ? t("editErrors.notSentServer", { name: s.name }) : t("editErrors.notSentLibrary", { name: s.name }));
    settle(s.path, true);
    return;
  }
  setTimeout(() => {
    inPhotoLane(s.path, () => resync(s)).then(
      () => settle(s.path, true),
      () => resyncLater(s, attempt + 1),
    );
  }, delay);
}

async function writePhotoEdit(
  file: FileEntry,
  edit: PhotoEdit,
  keywordsBefore: readonly string[] | null,
  seen: Seen | null,
  fileWrite: { written?: WriteOutcome; onWritten?: (outcome: WriteOutcome) => void } = {},
): Promise<SaveResult> {
  const metadataTarget = targetFor(file.kind, (await loadSettings()).metadataTarget);
  const row = inTauri ? await ensureRow(file.path) : null;
  const userId = inTauri ? signedInUser() : null;
  const server = inTauri ? serverUrl() : null;
  const md5 = row !== null && (userId !== null || metadataTarget === "file") ? await fileMd5(file.path, row.hash) : null;
  const earlier = row !== null ? await earlierMd5s(row.id) : [];
  let modifiedMs = file.modifiedMs;
  let sidecar: string | null = null;
  let remember: PendingSync["remember"] = null;
  let wroteFile = false;
  if (metadataTarget !== "app") {
    const outcome = fileWrite.written ?? (await writeMetadata(file.path, edit, metadataTarget, seen));
    fileWrite.onWritten?.(outcome);
    modifiedMs = outcome.modifiedMs;
    sidecar = outcome.sidecar;
    lastAppWrite.set(file.path, { modifiedMs: outcome.modifiedMs, sidecarMs: outcome.sidecarMs });
    wroteFile = outcome.wroteFile;
    if (outcome.wroteFile && md5 !== null) remember = { md5 };
  }
  const md5s = [...new Set([...earlier, ...(md5 === null ? [] : [md5])])];
  const sync: PendingSync = {
    path: file.path,
    name: file.name,
    edit,
    keywordsBefore,
    stamp: stampWrite(file.path, edit),
    row,
    appOnly: metadataTarget === "app",
    wroteFile,
    remember,
    account: userId !== null && server !== null ? { server, userId, md5s } : null,
    dbDone: false,
  };
  try {
    const serverQueued = await finishSync(sync);
    settle(file.path, false);
    return { modifiedMs, savedTo: metadataTarget, sidecar, serverQueued };
  } catch (err) {
    if (metadataTarget === "app" && !sync.dbDone) {
      settle(file.path, false);
      throw err;
    }
    waitingSyncs.set(file.path, (waitingSyncs.get(file.path) ?? 0) + 1);
    resyncLater(sync, 0);
    const reason = reasonOf(err);
    throw new PartialFailure(sync.dbDone ? t("editErrors.retryingServer", { reason }) : t("editErrors.retryingLibrary", { reason }));
  }
}
