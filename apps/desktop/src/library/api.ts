import {
  NO_LIBRARY_FILTER,
  folderRoots,
  libraryMemories as localMemories,
  localAssetByUri,
  localAssetsByHash,
  localBackupCounts,
  refusedUploadCount,
  localTimelinePage,
  recordServerHas,
  requestUpload,
  retryFailed,
  cancelFolderBackups,
  searchLocalAssets,
  localSearchSuggestions,
  localMetadataValues,
  localAssetPlace,
  localPlaces,
  placesInArea,
  localMapPoints,
  localMapSpot,
  countWithPosition,
  setFileHashes,
  smartCandidates,
  localThings,
  localAssetTextBlocks,
  localAssetThings,
  NO_LOCAL_SUGGESTIONS,
  type AssetPlace,
  type LibraryAssetRow,
  type LibraryFilter,
  type LibraryMemory,
  type LibraryMemoryType,
  type LocalMapBounds,
  type LocalMapPoint,
  type LocalMapPoints,
  type LocalMetadataField,
  type LocalSearchFilter,
  type LocalSearchOrder,
  type LocalSearchSuggestions,
  type LocalSuggestionCount,
  type LibraryOrder,
  type LocalTimelineCursor,
  type PhotosView,
  type TextBlock,
} from "@librephotos/local-db";
import { bigThumbnailUrl, endpoints, squareThumbnailUrl } from "@librephotos/api-client/core";
import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { db } from "../db/database";
import { md5File, statPaths } from "../db/seams";
import { shownEditOfRow } from "../edits/shownEdit";
import { t } from "../i18n";
import { inTauri, remoteMediaUrl, smartSearch, smartSimilar, type FileEntry, type FileKind } from "../ipc";
import { wakeBackup } from "../server/backup";
import { serverCall } from "../server/errors";
import { client, serverUrl, signIn, signedInUser, signOut } from "../server/session";
import { cutSemantic, fuseRows, SEMANTIC_TOP_K } from "../smart/fusion";
import { smartFeature, textFeature } from "../smart/state";
import { addRoot, removeRoot, rootOf, setRootsBackup, writeLooseFile, type LibraryProgress } from "./indexer";

export type { LibraryProgress };

export type RemoteState = "unknown" | "checking" | "present" | "absent" | "uploading" | "failed";

export type LibraryFile = FileEntry & {
  id: string;
  width: number | null;
  height: number | null;
  takenMs: number;
  dated: boolean;
  inLibrary: boolean;
  remote: RemoteState;
  md5: string | null;
  rating: number;
  favorite: boolean;
  durationMs: number | null;
  addedMs: number | null;
  hidden: boolean;
  archived: boolean;
  trashedMs: number | null;
  stack?: { id: string; count: number } | null;
  rawVariants?: number;
};

export type Root = { id: string; path: string; fileCount: number; shownCount: number; timelineCount: number };
export type LibraryStatus = { root: Root | null; file: LibraryFile | null };

export type RemoteCounts = {
  total: number;
  unknown: number;
  present: number;
  absent: number;
  uploading: number;
  failed: number;
  refused: number;
  wanted: number;
  pendingBytes: number;
};
export type Upload = { name: string; sent: number; total: number };
export type ServerStatus = {
  connected: boolean;
  url: string | null;
  username: string | null;
  userId: number | null;
  backup: boolean;
  paused: boolean;
  error: string | null;
  counts: RemoteCounts;
  uploads: Upload[];
  rate: number;
  uploadedFiles: number;
  uploadedBytes: number;
};
export type RemoteOf = {
  state: RemoteState;
  photoId: string | null;
  md5: string | null;
  imageHash: string | null;
  inLibrary: boolean;
};
export type HashMatch = { hash: string; file: LibraryFile };

const EMPTY_COUNTS: RemoteCounts = { total: 0, unknown: 0, present: 0, absent: 0, uploading: 0, failed: 0, refused: 0, wanted: 0, pendingBytes: 0 };
export const OFFLINE_STATUS: ServerStatus = {
  connected: false,
  url: null,
  username: null,
  userId: null,
  backup: false,
  paused: false,
  error: null,
  counts: EMPTY_COUNTS,
  uploads: [],
  rate: 0,
  uploadedFiles: 0,
  uploadedBytes: 0,
};

const notInBrowser = () => Promise.reject(new Error(t("errors.desktopOnly")));

const KINDS: readonly FileKind[] = ["image", "raw", "video"];
const kindOf = (kind: string | null): FileKind => KINDS.find(k => k === kind) ?? "image";

const wallClock = (ms: number) => ms - new Date(ms).getTimezoneOffset() * 60_000;

function remoteOf(row: LibraryAssetRow): RemoteState {
  if (row.on_server) return "present";
  switch (row.upload_state) {
    case "uploading":
      return "uploading";
    case "checking":
      return "checking";
    case "failed":
      return "failed";
    case "pending":
      return "absent";
    default:
      return "unknown";
  }
}

export function fileOf(row: LibraryAssetRow): LibraryFile {
  const path = row.uri ?? row.id;
  const created = row.created_at ?? row.modified_at ?? 0;
  const dated = row.dated === 1;
  const edit = shownEditOfRow(row.edit);
  return {
    id: row.id,
    path,
    name: row.name ?? path.split(/[\\/]/).pop() ?? path,
    size: row.size_bytes ?? 0,
    modifiedMs: row.modified_at ?? 0,
    sidecarMs: row.sidecar_modified_at,
    kind: kindOf(row.type),
    width: edit?.width ?? row.width,
    height: edit?.height ?? row.height,
    takenMs: dated ? created : wallClock(created),
    dated,
    inLibrary: row.in_library === 1,
    remote: remoteOf(row),
    md5: row.md5 ?? (row.hash ? row.hash.slice(0, 32) : null),
    rating: row.rating ?? 0,
    favorite: row.favorite === 1,
    durationMs: row.duration_ms,
    addedMs: row.added_at,
    hidden: row.hidden === 1,
    archived: row.archived === 1,
    trashedMs: row.trashed_at,
    stack: row.stack_id !== null && row.stack_count !== null ? { id: row.stack_id, count: row.stack_count } : null,
    rawVariants: row.raw_variant_count,
    edit,
  };
}

export type PlaceTown = { country: string; region: string; town: string; count: number; cover: LibraryFile };
export type PlaceCountry = { country: string; count: number; cover: LibraryFile; towns: PlaceTown[] };

export async function libraryPlaces(): Promise<PlaceCountry[]> {
  if (!inTauri) return [];
  const countries = await localPlaces(db);
  return countries.map(c => ({ ...c, cover: fileOf(c.cover), towns: c.towns.map(town => ({ ...town, cover: fileOf(town.cover) })) }));
}

const NO_MAP_POINTS: LocalMapPoints = { points: [], photoCount: 0, places: { names: [], at: [] } };

const newerFile = (a: LibraryFile, b: LibraryFile): boolean => a.takenMs > b.takenMs;

export const placesInView = (countries: readonly PlaceCountry[], points: LocalMapPoints, area: LocalMapBounds): PlaceCountry[] =>
  placesInArea(countries, points.places, area, newerFile);

export const libraryMapPoints = (): Promise<LocalMapPoints> => (inTauri ? localMapPoints(db) : Promise.resolve(NO_MAP_POINTS));

export const libraryMapSpot = async (points: readonly LocalMapPoint[]): Promise<LibraryFile[]> =>
  inTauri ? (await localMapSpot(db, points)).map(fileOf) : [];

export const libraryPlaceOf = (path: string): Promise<AssetPlace | null> => (inTauri ? localAssetPlace(db, path) : Promise.resolve(null));

export const locatedCount = (paths: readonly string[]): Promise<number> => (inTauri ? countWithPosition(db, paths) : Promise.resolve(0));

export const libraryRoots = async (): Promise<Root[]> =>
  inTauri ? (await folderRoots(db)).map(r => ({ id: r.id, path: r.path, fileCount: r.file_count, shownCount: r.shown_count, timelineCount: r.timeline_count })) : [];

export const addLibraryRoot = async (path: string): Promise<Root> => {
  if (!inTauri) return notInBrowser();
  const r = await addRoot(path);
  return { id: r.id, path: r.path, fileCount: r.file_count, shownCount: r.shown_count, timelineCount: r.timeline_count };
};

export const removeLibraryRoot = (id: string): Promise<void> => (inTauri ? removeRoot(id) : notInBrowser());

const PAGE_ROWS = 5000;

export type LibraryView = { order: LibraryOrder; filter: LibraryFilter; photos: PhotosView };

export const libraryTrash = (): Promise<LibraryFile[]> => libraryFiles(null, { order: "newest", filter: NO_LIBRARY_FILTER, photos: "trash" });

export async function libraryFiles(rootId: string | null, view: LibraryView): Promise<LibraryFile[]> {
  if (!inTauri) return [];
  const out: LibraryFile[] = [];
  const seen = new Set<string>();
  let cursor: LocalTimelineCursor | null = null;
  do {
    const page: { rows: LibraryAssetRow[]; nextCursor: LocalTimelineCursor | null } = await localTimelinePage(db, {
      rootId,
      order: view.order,
      filter: view.filter,
      view: view.photos,
      limit: PAGE_ROWS,
      cursor,
    });
    for (const row of page.rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      out.push(fileOf(row));
    }
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

export type Memory = {
  id: string;
  type: LibraryMemoryType;
  yearsAgo: number;
  date: string;
  count: number;
  cover: LibraryFile;
  files: LibraryFile[];
};

const memoryOf = (m: LibraryMemory): Memory => ({
  id: m.id,
  type: m.type,
  yearsAgo: m.yearsAgo,
  date: m.date,
  count: m.count,
  cover: fileOf(m.cover),
  files: m.items.map(fileOf),
});

export async function libraryMemoriesFor(size?: number, today?: Date): Promise<Memory[]> {
  if (!inTauri) return [];
  return (await localMemories(db, { size, today })).map(memoryOf);
}

export type LibrarySearchOptions = { rootId?: string | null; filter?: LocalSearchFilter; order?: LocalSearchOrder };

async function meaningMatches(query: string, opts: LibrarySearchOptions): Promise<LibraryAssetRow[]> {
  try {
    const ids = cutSemantic(await smartSearch(query));
    return (await smartCandidates(db, ids, opts)).slice(0, SEMANTIC_TOP_K);
  } catch (e) {
    console.warn("[smart search]", e);
    return [];
  }
}

const MEANING_HEAD_START_MS = 250;

const foundByPacks = () => ({ things: smartFeature.state().enabled, texts: textFeature.state().enabled });

export async function librarySearch(
  query: string,
  opts: LibrarySearchOptions = {},
  wordsFirst: (files: LibraryFile[]) => void = () => undefined,
): Promise<LibraryFile[]> {
  if (!inTauri) return [];
  const words = query.trim();
  const lexical = searchLocalAssets(db, query, { ...opts, limit: 5000, ...foundByPacks() });
  if (!smartFeature.ready() || words === "") return (await lexical).map(fileOf);
  const meaning = meaningMatches(words, opts);
  const found = await lexical;
  const slow = setTimeout(() => wordsFirst(found.map(fileOf)), MEANING_HEAD_START_MS);
  const meant = await meaning;
  clearTimeout(slow);
  return fuseRows(found, meant, opts.order ?? "newest").map(fileOf);
}

export async function librarySimilar(file: LibraryFile): Promise<LibraryFile[]> {
  if (!inTauri || !smartFeature.ready()) return [];
  const ids = (await smartSimilar(file.id)).map(s => s.id);
  return (await smartCandidates(db, ids)).map(fileOf);
}

export type ThingTile = { thing: string; count: number; cover: LibraryFile };

export async function libraryThings(): Promise<ThingTile[]> {
  if (!inTauri) return [];
  return (await localThings(db)).map(x => ({ ...x, cover: fileOf(x.cover) }));
}

export const libraryThingsOf = (path: string): Promise<string[]> => (inTauri ? localAssetThings(db, path) : Promise.resolve([]));

export const libraryTextOf = (path: string, modifiedMs: number): Promise<TextBlock[]> =>
  inTauri ? localAssetTextBlocks(db, path, modifiedMs) : Promise.resolve([]);

export const librarySuggestions = async (query: string): Promise<LocalSearchSuggestions> =>
  inTauri ? localSearchSuggestions(db, query, { things: smartFeature.state().enabled }) : NO_LOCAL_SUGGESTIONS;

export const libraryMetadataValues = async (field: LocalMetadataField): Promise<LocalSuggestionCount[]> =>
  inTauri ? localMetadataValues(db, field) : [];

export async function libraryByHashes(hashes: string[]): Promise<HashMatch[]> {
  if (!inTauri || hashes.length === 0) return [];
  const rows = await localAssetsByHash(db, hashes);
  const out: HashMatch[] = [];
  for (const hash of hashes) {
    const matches = rows.filter(r => r.hash === hash).sort((a, b) => b.in_library - a.in_library);
    const first = matches[0];
    if (first) out.push({ hash, file: fileOf(first) });
  }
  return out;
}

export async function libraryStatus(path: string): Promise<LibraryStatus> {
  if (!inTauri) return { root: null, file: null };
  const r = await rootOf(path);
  const row = await localAssetByUri(db, path);
  return {
    root: r ? { id: r.id, path: r.path, fileCount: r.file_count, shownCount: r.shown_count, timelineCount: r.timeline_count } : null,
    file: row && row.in_library === 1 ? fileOf(row) : null,
  };
}

export type ServerState = Pick<ServerStatus, "connected" | "url" | "username" | "userId" | "backup" | "paused" | "error" | "counts">;

async function backupCounts(): Promise<RemoteCounts> {
  const [c, refused] = await Promise.all([localBackupCounts(db, "folder"), refusedUploadCount(db)]);
  const queued = c.pending + c.checking + c.uploading + c.failed;
  return {
    total: c.total,
    present: c.onServer,
    absent: c.pending,
    uploading: c.uploading,
    failed: c.failed,
    refused,
    unknown: c.checking + (c.total - c.hashed),
    wanted: queued,
    pendingBytes: c.pendingBytes,
  };
}

export async function serverState(): Promise<ServerState> {
  if (!inTauri) return OFFLINE_STATUS;
  const [rust, counts] = await Promise.all([invoke<Omit<ServerState, "counts">>("server_status"), backupCounts()]);
  return { ...rust, counts };
}

export const serverConnect = (url: string, username: string, password: string): Promise<void> => signIn(url, username, password);
export const serverDisconnect = (): Promise<void> => signOut();

export const serverSetBackup = async (on: boolean): Promise<void> => {
  if (!inTauri) return notInBrowser();
  await invoke<void>("server_set_backup", { on });
  await setRootsBackup(on);
  if (!on) await cancelFolderBackups(db);
  wakeBackup();
};
export const serverSetPaused = async (paused: boolean): Promise<void> => {
  if (!inTauri) return notInBrowser();
  await invoke<void>("server_set_paused", { paused });
  wakeBackup();
};
export const serverRetryFailed = async (): Promise<number> => {
  if (!inTauri) return 0;
  const n = await retryFailed(db);
  wakeBackup();
  return n;
};

async function localRow(path: string): Promise<{ row: LibraryAssetRow; md5: string | null }> {
  let row = await localAssetByUri(db, path);
  const [entry] = await statPaths([path]);
  if (!entry) throw new Error(t("editErrors.notMedia", { path }));
  if (!row || row.size_bytes !== entry.size || row.modified_at !== entry.mtimeMs) {
    await writeLooseFile(entry);
    row = await localAssetByUri(db, path);
  }
  if (!row) throw new Error(t("errors.vanished", { path }));
  const userId = signedInUser();
  if (row.hash || userId === null) return { row, md5: row.hash ? row.hash.slice(0, 32) : null };
  const md5 = await md5File(path);
  await setFileHashes(db, [{ path, md5 }], userId, Date.now(), new Map([[path, { size_bytes: entry.size, modified_at: entry.mtimeMs }]]));
  return { row: (await localAssetByUri(db, path)) ?? row, md5 };
}

export const serverUploadFile = async (path: string): Promise<RemoteOf> => {
  if (!inTauri) return notInBrowser();
  const { row, md5 } = await localRow(path);
  await requestUpload(db, row.id);
  wakeBackup();
  return { state: remoteOf(row), photoId: null, md5, imageHash: null, inLibrary: row.in_library === 1 };
};

export async function serverRemoteOf(path: string): Promise<RemoteOf> {
  if (!inTauri) return notInBrowser();
  const { row, md5 } = await localRow(path);
  const userId = signedInUser();
  const local: RemoteOf = {
    state: remoteOf(row),
    photoId: null,
    md5,
    imageHash: md5 && userId !== null ? `${md5}${userId}` : null,
    inLibrary: row.in_library === 1,
  };
  if (userId === null || !md5 || local.state === "uploading") return local;
  const answer = await serverCall(() => endpoints.uploadExists(client, md5, userId));
  if (answer.exists) {
    const photoId = answer.photo_id ?? null;
    await recordServerHas(db, row.id, photoId);
    return { ...local, state: "present", photoId };
  }
  return { ...local, state: local.state === "failed" || local.state === "absent" ? local.state : "absent" };
}

export function remoteThumbUrl(imageHash: string, kind: "square" | "big" = "square"): string {
  const server = serverUrl() ?? "";
  const src = kind === "big" ? bigThumbnailUrl(server, imageHash) : squareThumbnailUrl(server, imageHash);
  return remoteMediaUrl(src);
}

function on<T>(event: string, handler: (payload: T) => void): () => void {
  if (!inTauri) return () => undefined;
  let unlisten: UnlistenFn | null = null;
  let disposed = false;
  void listen<T>(event, e => handler(e.payload)).then(fn => {
    if (disposed) fn();
    else unlisten = fn;
  });
  return () => {
    disposed = true;
    unlisten?.();
  };
}

export const onServerStatus = (handler: () => void) => on<null>("server://status", () => handler());
