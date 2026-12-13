import {
  addFolderRoot,
  applyFileMetadata,
  applyPlaces,
  adoptSmartVersion,
  adoptTextVersion,
  applyEmbeddings,
  applyTexts,
  classifyDocuments,
  countPendingEmbeddings,
  countPendingTexts,
  pendingEmbeddings,
  pendingTexts,
  carryFlagsOfGone,
  countLocalEventWork,
  countPendingPlaces,
  rebuildLocalEvents,
  hasPosition,
  pendingPlaces,
  requestPlaceLookups,
  classifyScreenshots,
  enqueueBackups,
  folderRoots,
  getMeta,
  localAssetByUri,
  knownFilesIn,
  knownFolderFiles,
  fillServerHashes,
  libraryProgress,
  markFingerprintUnreadable,
  mergeFolderRoot,
  pendingFingerprints,
  retryEmbeddings,
  retryFingerprints,
  retryMetadata,
  retryTexts,
  pendingMetadata,
  removeFolderRoot,
  giveUpMetadata,
  requestMetadataReread,
  requestVideoDetails,
  removeLocalPaths,
  renameLocalPaths,
  setFingerprints,
  setFolderBackup,
  stackCandidates,
  storedStackLayout,
  writeStackLayout,
  setMeta,
  switchFolderAccount,
  upsertWalkedFiles,
  type FileMetadata,
  type FileVersion,
  type FingerprintResult,
  upsertLooseFile,
  type FolderRoot,
  type PendingEmbedding,
  type PendingText,
  type WalkedFile,
} from "@librephotos/local-db";
import { db, hub } from "../db/database";
import {
  fingerprintFile,
  onFsChanged,
  readMetadata,
  statPaths,
  unwatchRoot,
  walkRoot,
  watchRoot,
  type DirStamp,
  type FsChanges,
  type FsEntry,
  type FsRenamed,
} from "../db/seams";
import { editsReplacedBy, moveEditsWithTheirFiles } from "../edits/movedEdits";
import { syncLocalFlags } from "../edits/serverSync";
import { t } from "../i18n";
import { inTauri, placesLookup, placesVersion, smartEmbed, smartInfo, textModel, textRead, type EmbedReply, type Place, type SmartInfo, type TextReply } from "../ipc";
import { errorText } from "../lib/infoCache";
import { planStackLayout } from "../organize/stackLayout";
import { createReadGuard } from "./readGuard";
import { smartFeature, textFeature, type PackFeature } from "../smart/state";

const META_BATCH = 256;
const PLACE_BATCH = 1024;
const SMART_BATCH = 16;
const TEXT_BATCH = 4;
const BATTERY_REST = 2;
const BATTERY_REST_MAX_MS = 60_000;
const HASH_BATCH = 48;
const HASH_CONCURRENCY = 4;
const ACCOUNT_KEY = "folder_account";
const META_READER_KEY = "desktop_meta_reader";
const META_READER_VERSION = "xmp-1";
const VIDEO_DETAILS_KEY = "desktop_video_details";
const UNREAD_FIRST_MS = 60_000;
const UNREAD_MAX_MS = 6 * 60 * 60_000;
const READING_KEY = "desktop_meta_reading";
const PLACES_VERSION_KEY = "places_data_version";
const STAT_CHUNK = 4096;
const EVENTS_QUIET_MS = 3000;
const EVENTS_MAX_WAIT_MS = 60_000;
const SMART_QUIET_MS = 2000;
const SMART_MAX_WAIT_MS = 30_000;
const SMART_TABLES = ["local_asset_smart"] as const;
const EVENT_TABLES = ["local_asset", "local_album_asset", "local_album", "local_variant", "local_stack_member"] as const;

export type LibraryProgress = {
  walking: boolean;
  files: number;
  pending: number;
  places: number;
  placesFailed: boolean;
  fingerprinting: number;
  events: number;
  smart: number;
  text: number;
};

const isWindows = navigator.userAgent.includes("Windows");
const SEP = isWindows ? "\\" : "/";

export function normalizeDir(path: string): string {
  const p = isWindows ? path.replaceAll("/", "\\") : path;
  const trimmed = p.replace(/[\\/]+$/, "");
  return trimmed === "" || trimmed.endsWith(":") ? p : trimmed;
}

const samePath = (a: string, b: string) => (isWindows ? a.toLowerCase() === b.toLowerCase() : a === b);

export function isWithin(path: string, dir: string): boolean {
  if (samePath(path, dir)) return true;
  const d = dir.endsWith(SEP) ? dir.slice(0, -1) : dir;
  return path.length > d.length && path[d.length] === SEP && samePath(path.slice(0, d.length), d);
}

const titleOf = (path: string) => path.split(/[\\/]/).filter(Boolean).pop() ?? path;

const walked = (f: FsEntry): WalkedFile => f;

let lane: Promise<unknown> = Promise.resolve();

function inLane<T>(step: () => Promise<T>): Promise<T> {
  const run = lane.then(step);
  lane = run.catch(() => undefined);
  return run;
}

async function restat(paths: readonly string[]): Promise<{ present: FsEntry[]; gone: string[]; respelled: FsRenamed[] }> {
  const present = new Map<string, FsEntry>();
  const gone: string[] = [];
  const respelled: FsRenamed[] = [];
  const unique = [...new Set(paths)];
  for (let i = 0; i < unique.length; i += STAT_CHUNK) {
    const part = unique.slice(i, i + STAT_CHUNK);
    const stats = await statPaths(part);
    part.forEach((path, j) => {
      const entry = stats[j];
      if (!entry) {
        gone.push(path);
        return;
      }
      present.set(entry.path, entry);
      if (entry.path !== path && entry.path.toLowerCase() === path.toLowerCase()) respelled.push({ from: path, to: entry.path, dir: false });
    });
  }
  return { present: [...present.values()], gone, respelled };
}

async function renamePaths(root: FolderRoot, renames: readonly FsRenamed[]): Promise<void> {
  if (renames.length > 0) await renameLocalPaths(db, root, renames, await editsReplacedBy(renames));
}

async function syncPaths(root: FolderRoot, paths: readonly string[]): Promise<void> {
  const { present, gone, respelled } = await restat(paths);
  await renamePaths(root, respelled);
  if (present.length > 0) {
    await moveEditsWithTheirFiles(present, async path => (await rootOf(path))?.path ?? null);
    await upsertWalkedFiles(db, root, present.map(walked));
  }
  if (gone.length > 0) {
    await carryFlagsOfGone(db, gone);
    await removeLocalPaths(db, gone);
  }
  if (gone.length > 0 || respelled.length > 0) wakeStacksSoon();
}

export function writeLooseFile(entry: FsEntry): Promise<string> {
  return inLane(() => upsertLooseFile(db, entry));
}

async function readPathAgain(path: string): Promise<void> {
  const root = await rootOf(path);
  if (root) return syncPaths(root, [path]);
  const row = await localAssetByUri(db, path);
  const [entry] = await statPaths([path]);
  if (row && entry) await upsertLooseFile(db, entry);
}

export function syncPath(path: string): Promise<void> {
  return inLane(() => readPathAgain(path));
}

export function changingFile<T>(path: string, change: () => Promise<T>, followed: () => Promise<void>): Promise<T> {
  return inLane(async () => {
    const result = await change();
    await followed();
    await readPathAgain(path);
    return result;
  });
}

const versionsOf = (rows: readonly ({ uri: string } & FileVersion)[]): Map<string, FileVersion> =>
  new Map(rows.map(r => [r.uri, { size_bytes: r.size_bytes, modified_at: r.modified_at, sidecar_modified_at: r.sidecar_modified_at }]));

const walking = new Set<string>();
const progressListeners = new Set<(p: LibraryProgress) => void>();
let progressTimer = 0;
let lastProgress: LibraryProgress | null = null;

export function onLibraryProgress(listener: (p: LibraryProgress) => void): () => void {
  progressListeners.add(listener);
  reportProgress();
  return () => progressListeners.delete(listener);
}

function publishProgress(next: LibraryProgress): void {
  lastProgress = next;
  for (const l of progressListeners) l(next);
}

function reportModels(): void {
  if (lastProgress !== null) publishProgress({ ...lastProgress, ...packWorkLeft() });
}

function reportProgress(): void {
  if (progressTimer || progressListeners.size === 0) return;
  progressTimer = window.setTimeout(() => {
    progressTimer = 0;
    void Promise.all([libraryProgress(db), countPendingPlaces(db), countLocalEventWork(db)]).then(
      ([p, places, events]) => {
        publishProgress({
          walking: walking.size > 0,
          files: p.files,
          pending: p.pendingMetadata,
          places: placesFailed ? 0 : places,
          placesFailed,
          fingerprinting: p.pendingHashes,
          events,
          ...packWorkLeft(),
        });
      },
      () => undefined,
    );
  }, 250);
}

function worker(pass: () => Promise<boolean>, report: () => void = reportProgress): () => void {
  let running = false;
  let again = false;
  const wake = () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    void (async () => {
      do {
        again = false;
        try {
          while (await pass()) report();
        } catch (e) {
          console.warn("[library]", e);
        }
      } while (again);
      running = false;
      report();
    })();
  };
  return wake;
}

let metadataWritten = false;
let unreadTimer: ReturnType<typeof setTimeout> | null = null;
let unreadWait = 0;
let retrying = false;

async function retryUnreadDetails(): Promise<void> {
  if (unreadTimer !== null) clearTimeout(unreadTimer);
  unreadTimer = null;
  retrying = true;
  await retryMetadata(db).then(wakeMetadata, retryUnreadLater);
}

function retryUnreadLater(): void {
  if (!retrying && unreadTimer !== null) {
    clearTimeout(unreadTimer);
    unreadTimer = null;
  }
  if (!retrying) unreadWait = 0;
  if (unreadTimer !== null) return;
  unreadWait = Math.min(Math.max(unreadWait * 2, UNREAD_FIRST_MS), UNREAD_MAX_MS);
  unreadTimer = setTimeout(() => void retryUnreadDetails(), unreadWait);
}

const awayRoots = new Set<string>();

function reachable(root: FolderRoot): void {
  if (awayRoots.delete(root.id) && unreadTimer !== null) void retryUnreadDetails();
}

const readGuard = createReadGuard({ get: () => getMeta(db, READING_KEY), set: value => setMeta(db, READING_KEY, value ?? "") });

async function metadataPass(): Promise<boolean> {
  const batch = readGuard.next(await pendingMetadata(db, META_BATCH));
  if (batch.length === 0) {
    await readGuard.idle();
    retrying = false;
    if (metadataWritten) {
      metadataWritten = false;
      wakeStacksSoon();
    }
    return false;
  }
  const paths = batch.flatMap(r => (r.uri ? [r.uri] : []));
  await readGuard.reading(batch);
  const metas = await readMetadata(paths);
  const read: FileMetadata[] = [];
  const failed: string[] = [];
  const unread: string[] = [];
  metas.forEach((m, i) => {
    if (m?.unread === "file") unread.push(m.path);
    else if (m) read.push({ ...m, sidecarUnread: m.unread === "sidecar" });
    else if (paths[i] !== undefined) failed.push(paths[i]);
  });
  await applyFileMetadata(db, read, failed, versionsOf(batch), unread);
  readGuard.read(batch);
  if (unread.length > 0 || read.some(m => m.sidecarUnread)) retryUnreadLater();
  metadataWritten = true;
  wakePlaces();
  wakeScreenshots();
  wakeModels();
  return true;
}

let placesFailed = false;

async function placePass(): Promise<boolean> {
  const batch = await pendingPlaces(db, PLACE_BATCH);
  if (batch.length === 0) return false;
  const points = batch.flatMap(r => (hasPosition(r) && r.latitude !== null && r.longitude !== null ? [{ lat: r.latitude, lon: r.longitude }] : []));
  let found: (Place | null)[] = [];
  if (points.length > 0) {
    try {
      found = await placesLookup(points);
    } catch (e) {
      console.warn("[library] places:", e);
      placesFailed = true;
      return false;
    }
  }
  placesFailed = false;
  let next = 0;
  const results = batch.map(r => ({ ...r, place: hasPosition(r) ? (found[next++] ?? null) : null }));
  await applyPlaces(db, results);
  return true;
}

let smartVersion: SmartInfo | null = null;
let smartLeft = 0;
let smartRecount = true;
let textVersion: string | null = null;
let textLeft = 0;
let textRecount = true;
let walksDone = 0;

const packWorkLeft = () => ({ smart: smartFeature.runs() ? smartLeft : 0, text: textFeature.runs() ? textLeft : 0 });

const rest = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), c => c.charCodeAt(0));

const toBase64 = (bytes: Uint8Array): string => btoa(String.fromCharCode(...bytes));

type Answer<T> = { reply: T; walked: boolean; rested(): Promise<void> };

async function askModel<T extends { onBattery: boolean }>(feature: PackFeature, run: number, ask: () => Promise<T>): Promise<Answer<T> | null> {
  if (run !== feature.run()) return null;
  const walksBefore = walksDone;
  const started = performance.now();
  try {
    const reply = await ask();
    if (run !== feature.run()) return null;
    const rested = () =>
      reply.onBattery ? rest(Math.min((performance.now() - started) * BATTERY_REST, BATTERY_REST_MAX_MS)) : Promise.resolve();
    return { reply, walked: walksBefore !== walksDone, rested };
  } catch (e) {
    if (run !== feature.run()) return null;
    console.warn(`[library] ${feature.id}:`, e);
    feature.setFailed(errorText(e));
    return null;
  }
}

const embedBatch = (batch: readonly PendingEmbedding[]): Promise<EmbedReply> =>
  smartEmbed(batch.map(r => ({ id: r.id, path: r.uri, embedding: r.embedding ? toBase64(r.embedding) : null })));

const readBatch = (batch: readonly PendingText[]): Promise<TextReply> => textRead(batch.map(r => ({ id: r.id, path: r.uri })));

async function smartPass(): Promise<boolean> {
  if (!smartFeature.runs()) return false;
  const run = smartFeature.run();
  smartVersion ??= await smartInfo();
  const { model } = smartVersion;
  if (smartRecount) {
    smartRecount = false;
    await adoptSmartVersion(db, smartVersion);
    smartLeft = await countPendingEmbeddings(db);
    reportModels();
  }
  const batch = await pendingEmbeddings(db, model, SMART_BATCH);
  if (batch.length === 0) {
    smartLeft = 0;
    return false;
  }
  const answer = await askModel(smartFeature, run, () => embedBatch(batch));
  if (answer === null) return false;
  const found = new Map(answer.reply.results.map(r => [r.id, r]));
  const results = batch.map(r => {
    const got = found.get(r.id);
    return {
      id: r.id,
      sizeBytes: r.size_bytes,
      modifiedAt: r.modified_at,
      outcome: got?.outcome ?? "retry",
      embedding: got?.embedding ? fromBase64(got.embedding) : null,
      things: got?.things ?? [],
    };
  });
  const settled = answer.walked ? results.filter(r => r.outcome !== "retry") : results;
  await applyEmbeddings(db, model, settled);
  smartLeft = Math.max(0, smartLeft - settled.length);
  wakeDocuments();
  await answer.rested();
  return smartFeature.runs();
}

async function textPass(): Promise<boolean> {
  if (!textFeature.runs()) return false;
  const run = textFeature.run();
  textVersion ??= await textModel();
  if (textRecount) {
    textRecount = false;
    await adoptTextVersion(db, textVersion);
    textLeft = await countPendingTexts(db);
    reportModels();
  }
  const batch = await pendingTexts(db, TEXT_BATCH);
  if (batch.length === 0) {
    textLeft = 0;
    return false;
  }
  const answer = await askModel(textFeature, run, () => readBatch(batch));
  if (answer === null) return false;
  const found = new Map(answer.reply.results.map(r => [r.id, r]));
  const results = batch.map(r => {
    const got = found.get(r.id);
    return { id: r.id, sizeBytes: r.size_bytes, modifiedAt: r.modified_at, outcome: got?.outcome ?? "retry", found: got?.found ?? null };
  });
  const settled = answer.walked ? results.filter(r => r.outcome !== "retry") : results;
  await applyTexts(db, settled);
  textLeft = Math.max(0, textLeft - settled.length);
  wakeDocuments();
  await answer.rested();
  return textFeature.runs();
}

const modelPass = async (): Promise<boolean> => (await smartPass()) || textPass();

const DOCUMENT_BATCH = 200;

async function documentPass(): Promise<boolean> {
  return (await classifyDocuments(db, DOCUMENT_BATCH)) > 0;
}

const SCREENSHOT_BATCH = 500;

async function screenshotPass(): Promise<boolean> {
  return (await classifyScreenshots(db, SCREENSHOT_BATCH)) > 0;
}

const STACK_DELAY_MS = 1500;
let stackTimer: ReturnType<typeof setTimeout> | null = null;

export async function stackPass(): Promise<boolean> {
  const plan = planStackLayout(await stackCandidates(db));
  await writeStackLayout(db, await storedStackLayout(db), plan);
  return false;
}

const wakeStacks = worker(stackPass);

export function wakeStacksSoon(): void {
  if (stackTimer !== null) return;
  stackTimer = setTimeout(() => {
    stackTimer = null;
    wakeStacks();
  }, STACK_DELAY_MS);
}

let hashUser: number | null = null;
let afterHashes: () => void = () => undefined;
let accountLane: Promise<unknown> = Promise.resolve();

function inAccountLane<T>(step: () => Promise<T>): Promise<T> {
  const run = accountLane.then(step);
  accountLane = run.catch(() => undefined);
  return run;
}

async function backUpHashed(uris?: readonly string[]): Promise<void> {
  const queued = await inAccountLane(async () => {
    const userId = hashUser;
    if (userId === null) return 0;
    await fillServerHashes(db, userId, uris);
    return enqueueBackups(db);
  });
  if (queued > 0) afterHashes();
}

export function fingerprintWants(row: { needs_md5: number; needs_phash: number }, signedIn: boolean): { md5: boolean; phash: boolean } {
  const md5 = row.needs_md5 === 1;
  return { md5, phash: row.needs_phash === 1 && !(md5 && signedIn) };
}

let md5sWritten = false;

async function fingerprintPass(): Promise<boolean> {
  const batch = await pendingFingerprints(db, HASH_BATCH);
  if (batch.length === 0) {
    await backUpHashed([]);
    if (md5sWritten) {
      md5sWritten = false;
      wakeStacksSoon();
    }
    return false;
  }
  const results: FingerprintResult[] = [];
  const unreadable: string[] = [];
  let next = 0;
  const lane = async () => {
    while (next < batch.length) {
      const row = batch[next++];
      if (!row?.uri) continue;
      const wants = fingerprintWants(row, hashUser !== null);
      try {
        const found = await fingerprintFile(row.uri, wants);
        results.push({
          path: row.uri,
          md5: found.md5 ?? undefined,
          md5Failed: wants.md5 && found.md5 === null && !found.md5Retry,
          md5Retry: wants.md5 && found.md5Retry,
          phash: found.phash ?? undefined,
          phashFailed: wants.phash && found.phash === null && !found.phashRetry,
          phashRetry: wants.phash && found.phashRetry,
        });
      } catch {
        unreadable.push(row.uri);
      }
    }
  };
  await Promise.all(Array.from({ length: HASH_CONCURRENCY }, lane));
  const claimed = versionsOf(batch);
  await setFingerprints(db, results, Date.now(), claimed);
  if (results.some(r => r.md5 !== undefined)) md5sWritten = true;
  if (unreadable.length > 0) await markFingerprintUnreadable(db, unreadable, claimed);
  await backUpHashed(results.map(r => r.path));
  if (results.some(r => r.md5 !== undefined)) void syncLocalFlags().catch(() => 0);
  return true;
}

const wakePlaces = worker(placePass);
const wakeEvents = worker(() => rebuildLocalEvents(db));

export function afterQuiet(run: () => void, quietMs: number, maxWaitMs: number, now: () => number = Date.now): () => void {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let first = 0;
  return () => {
    const at = now();
    if (timer === null) first = at;
    else clearTimeout(timer);
    timer = setTimeout(
      () => {
        timer = null;
        run();
      },
      Math.max(0, Math.min(quietMs, first + maxWaitMs - at)),
    );
  };
}

const nudgeEvents = afterQuiet(wakeEvents, EVENTS_QUIET_MS, EVENTS_MAX_WAIT_MS);
const wakeMetadata = worker(metadataPass);
const wakeScreenshots = worker(screenshotPass);
const wakeHashes = worker(fingerprintPass);
const runModels = worker(modelPass, reportModels);
const wakeDocuments = worker(documentPass, () => undefined);

function wakeModels(): void {
  wakeDocuments();
  if (!smartFeature.runs() && !textFeature.runs()) return;
  smartRecount = true;
  textRecount = true;
  runModels();
}

const nudgeModels = afterQuiet(wakeModels, SMART_QUIET_MS, SMART_MAX_WAIT_MS);

async function retryUnread(root: FolderRoot): Promise<void> {
  walksDone += 1;
  const again = (await retryEmbeddings(db, root.id)) + (await retryTexts(db, root.id));
  if (again > 0) wakeModels();
}

export async function setLibraryAccount(account: { url: string; userId: number } | null): Promise<void> {
  await inAccountLane(async () => {
    if (account) {
      const key = `${account.url}|${account.userId}`;
      const before = await getMeta(db, ACCOUNT_KEY);
      if (before !== key) {
        if (before !== null) await switchFolderAccount(db, account.userId);
        await setMeta(db, ACCOUNT_KEY, key);
      }
    }
    hashUser = account?.userId ?? null;
  });
  if (hashUser !== null) await backUpHashed();
  wakeHashes();
}

export async function renameForNewPlaceData(): Promise<boolean> {
  const version = await placesVersion();
  if ((await getMeta(db, PLACES_VERSION_KEY)) === version) return false;
  await requestPlaceLookups(db);
  await setMeta(db, PLACES_VERSION_KEY, version);
  return true;
}

export function placesChanged(): void {
  wakePlaces();
}

export function onBackupWork(listener: () => void): void {
  afterHashes = listener;
}

let rootsCache: FolderRoot[] = [];

async function roots(): Promise<FolderRoot[]> {
  rootsCache = await folderRoots(db);
  return rootsCache;
}

const rescans = new Set<string>();
const RESCAN_FIRST_MS = 30_000;
const RESCAN_MAX_MS = 15 * 60_000;
const SAFETY_WALK_MS = 15 * 60_000;
const lastLoss = new Map<string, { at: number; wait: number }>();

function rescan(root: FolderRoot): void {
  if (walking.has(root.id)) rescans.add(root.id);
  else void scan(root);
}

export function lossBackoff(rootId: string, now: number): number {
  const before = lastLoss.get(rootId);
  const wait =
    before === undefined || now - before.at > RESCAN_MAX_MS * 2 ? 0 : Math.min(Math.max(before.wait * 2, RESCAN_FIRST_MS), RESCAN_MAX_MS);
  lastLoss.set(rootId, { at: now + wait, wait });
  return wait;
}

async function recover(root: FolderRoot): Promise<void> {
  await watchRoot(root.path).catch((e: unknown) => console.warn(`[library] can't watch ${root.path} again:`, e));
  rescan(root);
}

const dirStamps = new Map<string, Map<string, number>>();

const recordDirs = (into: Map<string, number>, changed?: string[]) => (dirs: DirStamp[]) => {
  for (const d of dirs) {
    into.set(d.path, d.mtimeMs);
    if (!d.skipped) changed?.push(d.path);
  }
};

type KnownFile = { uri: string; size_bytes: number | null; modified_at: number | null; sidecar_modified_at: number | null };

const isFresh = (known: ReadonlyMap<string, KnownFile>, f: FsEntry) => {
  const k = known.get(f.path);
  return !k || k.size_bytes !== f.size || k.modified_at !== f.mtimeMs || k.sidecar_modified_at !== f.sidecarMs;
};

export async function safetyWalk(root: FolderRoot): Promise<"skipped" | "full" | "changed folders"> {
  if (walking.has(root.id)) return "skipped";
  const before = dirStamps.get(root.id);
  if (!before || before.size === 0) {
    await scan(root);
    return "full";
  }
  walking.add(root.id);
  try {
    const files: FsEntry[] = [];
    const now = new Map<string, number>();
    const changed: string[] = [];
    await walkRoot(
      root.path,
      batch => {
        files.push(...batch);
      },
      { since: Object.fromEntries(before), onDirs: recordDirs(now, changed) },
    );
    const removed = [...before.keys()].filter(d => !now.has(d));
    await inLane(async () => {
      const known = new Map((await knownFilesIn(db, root.id, changed)).map(f => [f.uri, f]));
      const seen = new Set(files.map(f => f.path));
      const gone = [...known.keys()].filter(uri => !seen.has(uri));
      const under =
        removed.length === 0
          ? []
          : (await knownFolderFiles(db, root.id)).map(f => f.uri).filter(uri => removed.some(d => isWithin(uri, d)));
      await syncPaths(root, [...files.filter(f => isFresh(known, f)).map(f => f.path), ...gone, ...under]);
    });
    if (now.size > 0) dirStamps.set(root.id, now);
    reachable(root);
    await retryUnread(root);
  } catch (e) {
    awayRoots.add(root.id);
    console.warn(`[library] can't read ${root.path}:`, e);
  } finally {
    walking.delete(root.id);
    if (rescans.delete(root.id)) void scan(root);
    wakeMetadata();
    wakeHashes();
    reportProgress();
  }
  return "changed folders";
}

async function scan(root: FolderRoot): Promise<void> {
  walking.add(root.id);
  reportProgress();
  const t0 = performance.now();
  try {
    const known = new Map((await inLane(() => knownFolderFiles(db, root.id))).map(f => [f.uri, f]));
    const walked = new Map<string, FsEntry>();
    const stamps = new Map<string, number>();
    let written = 0;
    const total = await walkRoot(root.path, async files => {
      for (const f of files) walked.set(f.path, f);
      const fresh = files.filter(f => isFresh(known, f));
      if (fresh.length > 0) {
        await inLane(() => syncPaths(root, fresh.map(f => f.path)));
        written += fresh.length;
        wakeMetadata();
        reportProgress();
      }
    }, { onDirs: recordDirs(stamps) });
    const gone = await inLane(async () => {
      const rows = new Map((await knownFolderFiles(db, root.id)).map(f => [f.uri, f]));
      const missing = [...rows.keys()].filter(uri => !walked.has(uri));
      const stale = [...walked.values()].filter(f => isFresh(rows, f)).map(f => f.path);
      if (missing.length + stale.length > 0) await syncPaths(root, [...stale, ...missing]);
      return missing;
    });
    dirStamps.set(root.id, stamps);
    reachable(root);
    await retryUnread(root);
    if (localStorage.getItem("lpLibraryTrace")) {
      console.info(`[library] walked ${root.path}: ${total} files, ${written} new/changed, ${gone.length} gone in ${Math.round(performance.now() - t0)} ms`);
    }
  } catch (e) {
    awayRoots.add(root.id);
    console.warn(`[library] can't read ${root.path}:`, e);
  } finally {
    walking.delete(root.id);
    if (rescans.delete(root.id)) void scan(root);
    wakeMetadata();
    wakeHashes();
    reportProgress();
  }
}

async function applyChanges(c: FsChanges): Promise<void> {
  const root = rootsCache.find(r => samePath(r.path, c.root)) ?? (await roots()).find(r => samePath(r.path, c.root));
  if (!root) return;
  if (c.rescan) {
    const wait = lossBackoff(root.id, Date.now());
    if (wait === 0) await recover(root);
    else window.setTimeout(() => void recover(root), wait);
  }
  await inLane(async () => {
    await renamePaths(root, c.renamed);
    const files = c.renamed.filter(r => !r.dir).flatMap(r => [r.from, r.to]);
    await syncPaths(root, [...c.removed, ...c.created.map(f => f.path), ...c.modified.map(f => f.path), ...files]);
  });
  wakeMetadata();
  wakeScreenshots();
  wakeHashes();
  reportProgress();
}

let backupDefault = false;

export async function setRootsBackup(on: boolean): Promise<void> {
  backupDefault = on;
  for (const r of await roots()) if ((r.backup_selection === 1) !== on) await setFolderBackup(db, r.id, on);
  if (on) wakeHashes();
}

export async function addRoot(path: string): Promise<FolderRoot> {
  const wanted = normalizeDir(path);
  const existing = await roots();
  const holder = existing.find(r => isWithin(wanted, r.path));
  if (holder) return holder;
  const watched = await watchRoot(wanted);
  const id = await addFolderRoot(db, { id: crypto.randomUUID(), path: watched, title: titleOf(watched), backup: backupDefault });
  for (const inner of existing.filter(r => isWithin(r.path, watched))) {
    await unwatchRoot(inner.path).catch(() => false);
    await mergeFolderRoot(db, inner.id, id);
  }
  const root = (await roots()).find(r => r.id === id);
  if (!root) throw new Error(t("errors.folderVanished"));
  void scan(root);
  return root;
}

export async function removeRoot(id: string): Promise<void> {
  const root = (await roots()).find(r => r.id === id);
  if (root) await unwatchRoot(root.path).catch(() => false);
  await removeFolderRoot(db, id);
  wakeStacksSoon();
  await roots();
  reportProgress();
}

export async function rootOf(path: string): Promise<FolderRoot | null> {
  return (await roots()).find(r => isWithin(path, r.path)) ?? null;
}

let started = false;

export function startLibrary(): void {
  if (started || !inTauri) return;
  started = true;
  onFsChanged(c => {
    applyChanges(c).catch((e: unknown) => console.warn("[library] change batch:", e));
  });
  hub.watch(EVENT_TABLES, nudgeEvents);
  hub.watch(SMART_TABLES, nudgeModels);
  for (const feature of [smartFeature, textFeature]) {
    feature.onChange(() => {
      wakeModels();
      reportProgress();
    });
  }
  void (async () => {
    await giveUpMetadata(db, await readGuard.start());
    if ((await getMeta(db, META_READER_KEY)) !== META_READER_VERSION) {
      await requestMetadataReread(db);
      await setMeta(db, META_READER_KEY, META_READER_VERSION);
    }
    if ((await getMeta(db, VIDEO_DETAILS_KEY)) === null) {
      await requestVideoDetails(db);
      await setMeta(db, VIDEO_DETAILS_KEY, "1");
    }
    await retryMetadata(db);
    await renameForNewPlaceData().catch((e: unknown) => console.warn("[library] place names version:", e));
    wakePlaces();
    await retryFingerprints(db);
    const all = await roots();
    for (const r of all) await watchRoot(r.path).catch((e: unknown) => console.warn(`[library] can't watch ${r.path}:`, e));
    wakeMetadata();
    wakeScreenshots();
    wakeHashes();
    wakeStacksSoon();
    nudgeEvents();
    for (const r of all) await scan(r);
  })();
  if (isWindows) {
    window.setInterval(() => {
      void roots().then(async all => {
        for (const r of all) {
          if (walking.has(r.id)) continue;
          await watchRoot(r.path).catch((e: unknown) => console.warn(`[library] can't watch ${r.path} again:`, e));
          await safetyWalk(r);
        }
      });
    }, SAFETY_WALK_MS);
  }
}
