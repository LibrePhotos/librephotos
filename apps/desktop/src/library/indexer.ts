import {
  addFolderRoot,
  applyFileMetadata,
  applyPlaces,
  countLocalEventWork,
  countPendingPlaces,
  rebuildLocalEvents,
  hasPosition,
  pendingPlaces,
  requestPlaceLookups,
  enqueueBackups,
  folderRoots,
  getMeta,
  knownFilesIn,
  knownFolderFiles,
  libraryProgress,
  markHashUnreadable,
  mergeFolderRoot,
  pendingHashes,
  pendingMetadata,
  removeFolderRoot,
  requestMetadataReread,
  requestVideoDurations,
  removeLocalPaths,
  renameLocalPaths,
  setFileHashes,
  setFolderBackup,
  setMeta,
  switchFolderAccount,
  upsertWalkedFiles,
  type FileMetadata,
  type FileVersion,
  upsertLooseFile,
  type FolderRoot,
  type WalkedFile,
} from "@librephotos/local-db";
import { db, hub } from "../db/database";
import {
  md5File,
  onFsChanged,
  readMetadata,
  statPaths,
  unwatchRoot,
  walkRoot,
  watchRoot,
  type DirStamp,
  type FsChanges,
  type FsEntry,
} from "../db/seams";
import { t } from "../i18n";
import { inTauri, placesLookup, placesVersion, type Place } from "../ipc";

const META_BATCH = 256;
const PLACE_BATCH = 1024;
const HASH_BATCH = 32;
const HASH_CONCURRENCY = 4;
const ACCOUNT_KEY = "folder_account";
const META_READER_KEY = "desktop_meta_reader";
const META_READER_VERSION = "xmp-1";
const VIDEO_LENGTHS_KEY = "desktop_video_lengths";
const PLACES_VERSION_KEY = "places_data_version";
const STAT_CHUNK = 4096;
const EVENTS_QUIET_MS = 3000;
const EVENTS_MAX_WAIT_MS = 60_000;
const EVENT_TABLES = ["local_asset", "local_album_asset", "local_album"] as const;

export type LibraryProgress = { walking: boolean; files: number; pending: number; places: number; placesFailed: boolean; events: number };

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

async function restat(paths: readonly string[]): Promise<{ present: FsEntry[]; gone: string[] }> {
  const present: FsEntry[] = [];
  const gone: string[] = [];
  const unique = [...new Set(paths)];
  for (let i = 0; i < unique.length; i += STAT_CHUNK) {
    const part = unique.slice(i, i + STAT_CHUNK);
    const stats = await statPaths(part);
    part.forEach((path, j) => {
      const entry = stats[j];
      if (entry) present.push(entry);
      else gone.push(path);
    });
  }
  return { present, gone };
}

async function syncPaths(root: FolderRoot, paths: readonly string[]): Promise<void> {
  const unique = [...new Set(paths)];
  const { present, gone } = await restat(unique);
  const asked = new Set(unique);
  const renames = present
    .filter(entry => !asked.has(entry.path))
    .flatMap(entry => {
      const from = unique.find(p => p !== entry.path && p.toLowerCase() === entry.path.toLowerCase());
      return from === undefined ? [] : [{ from, to: entry.path, dir: false }];
    });
  if (renames.length > 0) await renameLocalPaths(db, root, renames);
  if (present.length > 0) await upsertWalkedFiles(db, root, present.map(walked));
  if (gone.length > 0) await removeLocalPaths(db, gone);
}

export function writeLooseFile(entry: FsEntry): Promise<string> {
  return inLane(() => upsertLooseFile(db, entry));
}

const versionsOf = (rows: readonly ({ uri: string } & FileVersion)[]): Map<string, FileVersion> =>
  new Map(rows.map(r => [r.uri, { size_bytes: r.size_bytes, modified_at: r.modified_at, sidecar_modified_at: r.sidecar_modified_at }]));

const walking = new Set<string>();
const progressListeners = new Set<(p: LibraryProgress) => void>();
let progressTimer = 0;

export function onLibraryProgress(listener: (p: LibraryProgress) => void): () => void {
  progressListeners.add(listener);
  reportProgress();
  return () => progressListeners.delete(listener);
}

function reportProgress(): void {
  if (progressTimer || progressListeners.size === 0) return;
  progressTimer = window.setTimeout(() => {
    progressTimer = 0;
    void Promise.all([libraryProgress(db), countPendingPlaces(db), countLocalEventWork(db)]).then(
      ([p, places, events]) => {
        const out = { walking: walking.size > 0, files: p.files, pending: p.pendingMetadata, places: placesFailed ? 0 : places, placesFailed, events };
        for (const l of progressListeners) l(out);
      },
      () => undefined,
    );
  }, 250);
}

function worker(pass: () => Promise<boolean>): () => void {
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
          while (await pass()) reportProgress();
        } catch (e) {
          console.warn("[library]", e);
        }
      } while (again);
      running = false;
      reportProgress();
    })();
  };
  return wake;
}

async function metadataPass(): Promise<boolean> {
  const batch = await pendingMetadata(db, META_BATCH);
  if (batch.length === 0) return false;
  const paths = batch.flatMap(r => (r.uri ? [r.uri] : []));
  const metas = await readMetadata(paths);
  const read: FileMetadata[] = [];
  const failed: string[] = [];
  metas.forEach((m, i) => {
    if (m) read.push(m);
    else if (paths[i] !== undefined) failed.push(paths[i]);
  });
  await applyFileMetadata(db, read, failed, versionsOf(batch));
  wakePlaces();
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

let hashUser: number | null = null;
let afterHashes: () => void = () => undefined;

async function hashPass(): Promise<boolean> {
  const userId = hashUser;
  if (userId === null) return false;
  const batch = await pendingHashes(db, HASH_BATCH);
  if (batch.length === 0) {
    if ((await enqueueBackups(db)) > 0) afterHashes();
    return false;
  }
  const hashes: { path: string; md5: string }[] = [];
  const unreadable: string[] = [];
  let next = 0;
  const lane = async () => {
    while (next < batch.length) {
      const path = batch[next++]?.uri;
      if (!path) continue;
      try {
        hashes.push({ path, md5: await md5File(path) });
      } catch {
        unreadable.push(path);
      }
    }
  };
  await Promise.all(Array.from({ length: HASH_CONCURRENCY }, lane));
  await setFileHashes(db, hashes, userId, Date.now(), versionsOf(batch));
  if (unreadable.length > 0) await markHashUnreadable(db, unreadable);
  if ((await enqueueBackups(db)) > 0) afterHashes();
  return userId === hashUser;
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
const wakeHashes = worker(hashPass);

export async function setLibraryAccount(account: { url: string; userId: number } | null): Promise<void> {
  if (account) {
    const key = `${account.url}|${account.userId}`;
    const before = await getMeta(db, ACCOUNT_KEY);
    if (before !== key) {
      if (before !== null) await switchFolderAccount(db, account.userId);
      await setMeta(db, ACCOUNT_KEY, key);
    }
  }
  hashUser = account?.userId ?? null;
  if (hashUser !== null) wakeHashes();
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
  } catch (e) {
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
    if (localStorage.getItem("lpLibraryTrace")) {
      console.info(`[library] walked ${root.path}: ${total} files, ${written} new/changed, ${gone.length} gone in ${Math.round(performance.now() - t0)} ms`);
    }
  } catch (e) {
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
    if (c.renamed.length > 0) await renameLocalPaths(db, root, c.renamed);
    const files = c.renamed.filter(r => !r.dir).flatMap(r => [r.from, r.to]);
    await syncPaths(root, [...c.removed, ...c.created.map(f => f.path), ...c.modified.map(f => f.path), ...files]);
  });
  wakeMetadata();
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
  void (async () => {
    if ((await getMeta(db, META_READER_KEY)) !== META_READER_VERSION) {
      await requestMetadataReread(db);
      await setMeta(db, META_READER_KEY, META_READER_VERSION);
    }
    if ((await getMeta(db, VIDEO_LENGTHS_KEY)) === null) {
      await requestVideoDurations(db);
      await setMeta(db, VIDEO_LENGTHS_KEY, "1");
    }
    await renameForNewPlaceData().catch((e: unknown) => console.warn("[library] place names version:", e));
    wakePlaces();
    const all = await roots();
    for (const r of all) await watchRoot(r.path).catch((e: unknown) => console.warn(`[library] can't watch ${r.path}:`, e));
    wakeMetadata();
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
