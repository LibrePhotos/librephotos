import {
  DEFAULT_FAVORITE_MIN_RATING,
  getMeta,
  getMetaNumber,
  localAssetByUri,
  localAssetEdits,
  setFileHashes,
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
import { inPhotoLane, laneKey } from "./photoLane";
import { keepingPictureEdit } from "./pictureEdits";
import { EARLIER_MD5S, onFavoriteAnswer, queueServerEdit, type FavoriteGuess } from "./serverSync";
import { targetFor, type MetadataTarget } from "./metadataTarget";
import { loadSettings } from "./settings";

export type PhotoEdit = { rating?: number; favorite?: boolean; caption?: string; keywords?: string[]; takenAt?: string; location?: LatLon | null };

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
  return { favorite, rating: favorite ? Math.max(current.rating, current.favoriteMin) : 0 };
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
  const known = storedMd5(hash);
  if (known !== null) return known;
  try {
    return await md5File(path);
  } catch {
    return null;
  }
}

const storedMd5 = (hash: string | null): string | null =>
  hash !== null && hash.length > 32 && /^[0-9a-f]{32}/.test(hash) ? hash.slice(0, 32) : null;

let hashLane: Promise<unknown> = Promise.resolve();

function hashNow(path: string, userId: number): Promise<string> {
  const run = hashLane.then(async () => {
    const known = storedMd5((await localAssetByUri(db, path))?.hash ?? null);
    if (known !== null) return known;
    const [entry] = await statPaths([path]);
    if (!entry) throw new Error(t("editErrors.notMedia", { path }));
    const md5 = await md5File(path);
    const version = { size_bytes: entry.size, modified_at: entry.mtimeMs };
    await setFileHashes(db, [{ path, md5 }], userId, Date.now(), new Map([[path, version]]));
    return md5;
  });
  hashLane = run.catch(() => undefined);
  return run;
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

export { inPhotoLane, laneKey };

export function savePhotoEdit(file: FileEntry, edit: PhotoEdit, keywordsBefore: readonly string[] | null = null): Promise<SaveResult> {
  return inPhotoLane(file.path, () => writePhotoEdit(file, edit, keywordsBefore, null));
}

export type EditPlan = (current: Editable) => PhotoEdit | null;

export async function currentEditable(file: FileEntry): Promise<{ value: Editable; seen: Seen }> {
  const [info, local, favoriteMin] = await Promise.all([imageInfo(file.path), localEditsOf(file.path), favoriteMinRating()]);
  if (info.unread !== null) throw new Error(t("editErrors.detailsUnread"));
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
    const write = (edit: PhotoEdit) =>
      writePhotoEdit(file, edit, value.keywords, seen, { onWritten: outcome => run.written.set(storage, { edit, outcome }) });
    if (!shared) {
      const edit = plan(value);
      return edit === null ? null : write(edit);
    }
    if (seen.sidecarMs !== shared.outcome.sidecarMs) return null;
    const outcome: WriteOutcome = { ...shared.outcome, modifiedMs: seen.modifiedMs, wroteFile: false };
    const onlyBeside = () => writePhotoEdit(file, shared.edit, value.keywords, seen, { written: outcome });
    if (!value.writableInFile || targetFor(file.kind, metadataTarget) !== "file") return onlyBeside();
    try {
      return await write(shared.edit);
    } catch (err) {
      const [now] = await statPaths([file.path]);
      if (err instanceof PartialFailure || now?.sidecarMs !== outcome.sidecarMs || now.mtimeMs !== seen.modifiedMs) throw err;
      await onlyBeside();
      throw new PartialFailure(t("editErrors.onlyBeside", { reason: reasonOf(err) }));
    }
  });
}

const EDIT_FIELDS = ["rating", "caption", "keywords", "takenAt", "location"] as const;
type Field = (typeof EDIT_FIELDS)[number];

let generation = 0;
const newestWrite = new Map<string, Map<Field, number>>();
const waitingSyncs = new Map<string, number>();
const lastAppWrite = new Map<string, Seen & { sidecar: string | null }>();
const lastSidecarWrite = new Map<string, number | null>();
const unsentKeywords = new Map<string, readonly string[] | null>();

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
  if (lastAppWrite.size === 0) lastSidecarWrite.clear();
  unsentKeywords.delete(path);
}

export const trackedWrites = () => newestWrite.size;

export function unsupersededPart(path: string, edit: PhotoEdit, stamp: number): PhotoEdit | null {
  const newest = (field: Field) => edit[field] !== undefined && newestWrite.get(path)?.get(field) === stamp;
  const part: PhotoEdit = {};
  if (newest("rating")) {
    part.rating = edit.rating;
    if (edit.favorite !== undefined) part.favorite = edit.favorite;
  }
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
  stamp: number;
  row: { id: string; uri: string } | null;
  appOnly: boolean;
  wroteFile: boolean;
  remember: { md5: string } | null;
  account: { server: string; userId: number; md5s: string[] } | null;
  hashed: boolean;
  dbDone: boolean;
};

export const keptInApp = (edit: PhotoEdit, wroteFile: boolean): boolean => edit.location === null && !wroteFile;

async function changedElsewhere(s: PendingSync): Promise<boolean> {
  const ours = lastAppWrite.get(s.path);
  if (s.appOnly || !ours) return false;
  const [now] = await statPaths([s.path]);
  const sidecarMs = (ours.sidecar === null ? undefined : lastSidecarWrite.get(ours.sidecar)) ?? ours.sidecarMs;
  return !now || now.mtimeMs !== ours.modifiedMs || now.sidecarMs !== sidecarMs;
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
  if (s.account === null || !s.hashed) return false;
  const queued = await queueServerEdit({ ...s.account, path: s.path }, edit, unsentKeywords.get(s.path) ?? null);
  if (edit.keywords !== undefined) unsentKeywords.delete(s.path);
  return queued > 0;
}

async function hashFor(s: PendingSync): Promise<void> {
  if (s.account === null || s.hashed) return;
  const md5 = await hashNow(s.path, s.account.userId);
  s.account.md5s = [...new Set([...s.account.md5s, md5])];
  s.hashed = true;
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

function resyncAfter(s: PendingSync, delay: number, nextAttempt: number): void {
  setTimeout(() => {
    hashFor(s)
      .then(() => inPhotoLane(s.path, () => resync(s)))
      .then(
        () => settle(s.path, true),
        () => resyncLater(s, nextAttempt),
      );
  }, delay);
}

function resyncLater(s: PendingSync, attempt: number): void {
  const delay = RESYNC_DELAYS_MS[attempt];
  if (delay === undefined) {
    tell(s.dbDone ? t("editErrors.notSentServer", { name: s.name }) : t("editErrors.notSentLibrary", { name: s.name }));
    settle(s.path, true);
    return;
  }
  resyncAfter(s, delay, attempt + 1);
}

function waitForSync(path: string): void {
  waitingSyncs.set(path, (waitingSyncs.get(path) ?? 0) + 1);
}

async function writePhotoEdit(
  file: FileEntry,
  edit: PhotoEdit,
  keywordsBefore: readonly string[] | null,
  seen: Seen | null,
  fileWrite: { written?: WriteOutcome; onWritten?: (outcome: WriteOutcome) => void; fromServer?: boolean } = {},
): Promise<SaveResult> {
  const metadataTarget = targetFor(file.kind, (await loadSettings()).metadataTarget);
  const row = inTauri ? await ensureRow(file.path) : null;
  const toServer = inTauri && fileWrite.fromServer !== true;
  const userId = toServer ? signedInUser() : null;
  const server = toServer ? serverUrl() : null;
  const account = userId !== null && server !== null;
  const hashFirst = metadataTarget === "file" || (account && file.kind !== "video");
  const md5 = row === null ? null : hashFirst ? await fileMd5(file.path, row.hash) : storedMd5(row.hash);
  const earlier = row !== null ? await earlierMd5s(row.id) : [];
  let modifiedMs = file.modifiedMs;
  let sidecar: string | null = null;
  let remember: PendingSync["remember"] = null;
  let wroteFile = false;
  if (metadataTarget !== "app") {
    const outcome = fileWrite.written ?? (await keepingPictureEdit(file.path, () => writeMetadata(file.path, edit, metadataTarget, seen)));
    fileWrite.onWritten?.(outcome);
    modifiedMs = outcome.modifiedMs;
    sidecar = outcome.sidecar;
    lastAppWrite.set(file.path, { modifiedMs: outcome.modifiedMs, sidecarMs: outcome.sidecarMs, sidecar });
    if (sidecar !== null) lastSidecarWrite.set(sidecar, outcome.sidecarMs);
    wroteFile = outcome.wroteFile;
    if (outcome.wroteFile && md5 !== null) remember = { md5 };
  }
  const md5s = [...new Set([...earlier, ...(md5 === null ? [] : [md5])])];
  if (account && edit.keywords !== undefined && !unsentKeywords.has(file.path)) unsentKeywords.set(file.path, keywordsBefore);
  const sync: PendingSync = {
    path: file.path,
    name: file.name,
    edit,
    stamp: stampWrite(file.path, edit),
    row,
    appOnly: metadataTarget === "app",
    wroteFile,
    remember,
    account: account ? { server, userId, md5s } : null,
    hashed: md5 !== null || wroteFile,
    dbDone: false,
  };
  try {
    const serverQueued = await finishSync(sync);
    if (sync.account !== null && !sync.hashed) {
      waitForSync(file.path);
      resyncAfter(sync, 0, 0);
    } else {
      settle(file.path, false);
    }
    return { modifiedMs, savedTo: metadataTarget, sidecar, serverQueued };
  } catch (err) {
    if (metadataTarget === "app" && !sync.dbDone) {
      settle(file.path, false);
      throw err;
    }
    waitForSync(file.path);
    resyncLater(sync, 0);
    const reason = reasonOf(err);
    throw new PartialFailure(sync.dbDone ? t("editErrors.retryingServer", { reason }) : t("editErrors.retryingLibrary", { reason }));
  }
}

export function takeServerRating(guess: FavoriteGuess, rating: number, editedSince: () => Promise<boolean>): Promise<void> {
  return inPhotoLane(guess.path, async () => {
    const [entry] = await statPaths([guess.path]);
    if (!entry || newestWrite.get(guess.path)?.has("rating") || (await editedSince())) return;
    const file = { ...entry, modifiedMs: entry.mtimeMs };
    const { value, seen } = await currentEditable(file);
    const stars = Math.max(0, Math.min(5, rating));
    if (value.rating !== guess.rating || value.rating === stars) return;
    await writePhotoEdit(file, { rating: stars }, null, seen, { fromServer: true });
  });
}

onFavoriteAnswer(takeServerRating);
