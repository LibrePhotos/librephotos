import { getMeta, setMeta, type AssetPlace, type LocalMapPoints } from "@librephotos/local-db";
import { useCallback, useEffect, useRef, useState } from "react";
import { db, hub } from "../db/database";
import { createLiveStore, spaced } from "../db/live";
import { backupStats, onBackupChange } from "../server/backup";
import { onSessionChange } from "../server/session";
import {
  OFFLINE_STATUS,
  libraryFiles,
  libraryMemoriesFor,
  libraryPlaceOf,
  libraryMapPoints,
  libraryPlaces,
  libraryRoots,
  libraryStatus,
  onServerStatus,
  serverState,
  type LibraryFile,
  type LibraryProgress,
  type LibraryStatus,
  type LibraryView,
  type Memory,
  type PlaceCountry,
  type Root,
  type ServerStatus,
} from "./api";
import { onLibraryProgress } from "./indexer";
import { sameMapPoints } from "./map/clusters";
import { inTauri } from "../ipc";
import {
  DEFAULT_PHOTO_SIZE,
  NO_LIBRARY_FILTER,
  filterJson,
  filterKey,
  parseFilter,
  parseOrder,
  parsePhotoSize,
  type LibraryFilter,
  type LibraryOrder,
} from "./viewOptions";

const FILE_TABLES = ["local_asset", "local_album_asset", "upload_queue", "remote_photo"] as const;
const ROOT_TABLES = ["local_album", "local_album_asset", "local_asset"] as const;

function useReloading<T>(
  load: () => Promise<T>,
  subscribe: (reload: () => void) => () => void,
  initial: T,
  ms: number,
): [T, () => void] {
  const [value, setValue] = useState<T>(initial);
  const loadRef = useRef(load);
  loadRef.current = load;
  const seq = useRef(0);
  const timer = useRef(0);
  const last = useRef(0);
  const run = useCallback(() => {
    const mine = ++seq.current;
    last.current = performance.now();
    loadRef.current().then(
      v => {
        if (mine === seq.current) setValue(v);
      },
      () => undefined,
    );
  }, []);
  const schedule = useCallback(() => {
    if (timer.current) return;
    const wait = Math.max(0, ms - (performance.now() - last.current));
    timer.current = window.setTimeout(() => {
      timer.current = 0;
      run();
    }, wait);
  }, [ms, run]);
  useEffect(() => {
    run();
    const stop = subscribe(schedule);
    return () => {
      stop();
      window.clearTimeout(timer.current);
      timer.current = 0;
    };
  }, [run, schedule, subscribe, load]);
  return [value, run];
}

async function serverStatus(): Promise<ServerStatus> {
  const state = await serverState();
  const stats = backupStats();
  return { ...state, ...stats, error: stats.error ?? state.error };
}

function onAnyServerChange(handler: () => void): () => void {
  const stops = [onServerStatus(handler), onBackupChange(handler), onSessionChange(handler), hub.watch(FILE_TABLES, handler)];
  return () => stops.forEach(stop => stop());
}

export function useServerStatus(): [ServerStatus, () => void] {
  return useReloading(serverStatus, onAnyServerChange, OFFLINE_STATUS, 250);
}

const rootsStore = createLiveStore<Root[]>([]);
const filesStore = createLiveStore<LibraryFile[] | null>(null, 2);
const statusStore = createLiveStore<LibraryStatus | null>(null);

const DOCUMENT_TABLES = ["local_document"] as const;
const DOCUMENTS_GAP_MS = 10_000;

function useDocumentChanges(on: boolean, reload: () => void): void {
  useEffect(() => {
    if (!on) return;
    const gate = spaced(() => Promise.resolve(reload()), DOCUMENTS_GAP_MS);
    const unwatch = hub.watch(DOCUMENT_TABLES, gate.wake);
    return () => {
      unwatch();
      gate.stop();
    };
  }, [on, reload]);
}

export function useRoots(): [Root[], () => void] {
  return rootsStore.use("roots", ROOT_TABLES, libraryRoots);
}

export function useLibraryFiles(rootId: string | null, view: LibraryView | null): [LibraryFile[] | null, () => void] {
  const key = view === null ? "files:waiting" : `files:${rootId ?? "*"}|${view.photos}|${view.order}|${filterKey(view.filter)}`;
  const load = () => (view === null ? Promise.resolve(null) : libraryFiles(rootId, view));
  const [files, reload] = filesStore.use(key, view === null ? [] : FILE_TABLES, load);
  useDocumentChanges(view?.photos === "documents", reload);
  return [files, reload];
}

const PLACES_GAP_MS = 2000;
const placesStore = createLiveStore<PlaceCountry[] | null>(null, Number.POSITIVE_INFINITY, PLACES_GAP_MS);
const placeStore = createLiveStore<AssetPlace | null>(null, 8);
const PLACE_TABLES = ["local_asset"] as const;

const MAP_TABLES = ["local_asset", "local_album_asset", "local_stack", "local_stack_member", "local_variant"] as const;
const mapStore = createLiveStore<LocalMapPoints | null>(null, 1, PLACES_GAP_MS);

export function useLibraryPlaces(on: boolean): PlaceCountry[] | null {
  return placesStore.use(on ? "places" : "places:off", on ? MAP_TABLES : [], () => (on ? libraryPlaces() : Promise.resolve(null)))[0];
}

let lastMapPoints: LocalMapPoints | null = null;

async function mapPointsOnce(): Promise<LocalMapPoints> {
  const next = await libraryMapPoints();
  if (!sameMapPoints(lastMapPoints, next)) lastMapPoints = next;
  return lastMapPoints ?? next;
}

export function useLibraryMapPoints(): LocalMapPoints | null {
  return mapStore.use("map", MAP_TABLES, mapPointsOnce)[0];
}

export function useLibraryPlaceOf(path: string | null): AssetPlace | null {
  return placeStore.use(`place:${path ?? ""}`, path === null ? [] : PLACE_TABLES, () => (path === null ? Promise.resolve(null) : libraryPlaceOf(path)))[0];
}

const memoriesStore = createLiveStore<Memory[] | null>(null, 2);
const MEMORY_TABLES = ["local_asset", "local_album_asset"] as const;

export function useMemories(size: number | null): Memory[] | null {
  const today = new Date().toDateString();
  const key = size === null ? "memories:off" : `memories:${size}|${today}`;
  const load = () => (size === null ? Promise.resolve(null) : libraryMemoriesFor(size));
  const [memories, reload] = memoriesStore.use(key, size === null ? [] : MEMORY_TABLES, load);
  useDocumentChanges(size !== null, reload);
  return memories;
}

export type ViewPrefs = { loaded: boolean; photoSize: number; order: LibraryOrder; defaultFilter: LibraryFilter };

const PREF_KEYS = { photoSize: "desktop_photo_size", order: "desktop_library_order", filter: "desktop_timeline_filter" } as const;
const NO_PREFS: ViewPrefs = { loaded: false, photoSize: DEFAULT_PHOTO_SIZE, order: "newest", defaultFilter: NO_LIBRARY_FILTER };
let browserPrefs: ViewPrefs = { ...NO_PREFS, loaded: true };

async function loadViewPrefs(): Promise<ViewPrefs> {
  if (!inTauri) return browserPrefs;
  const [size, order, filter] = await Promise.all([
    getMeta(db, PREF_KEYS.photoSize),
    getMeta(db, PREF_KEYS.order),
    getMeta(db, PREF_KEYS.filter),
  ]);
  return { loaded: true, photoSize: parsePhotoSize(size), order: parseOrder(order), defaultFilter: parseFilter(filter) };
}

export type ViewPrefsPatch = Partial<Pick<ViewPrefs, "photoSize" | "order" | "defaultFilter">>;

async function saveViewPrefs(patch: ViewPrefsPatch): Promise<void> {
  if (!inTauri) {
    browserPrefs = { ...browserPrefs, ...patch };
    return;
  }
  if (patch.photoSize !== undefined) await setMeta(db, PREF_KEYS.photoSize, String(patch.photoSize));
  if (patch.order !== undefined) await setMeta(db, PREF_KEYS.order, patch.order);
  if (patch.defaultFilter !== undefined) await setMeta(db, PREF_KEYS.filter, filterJson(patch.defaultFilter));
}

const prefsStore = createLiveStore<ViewPrefs>(NO_PREFS);

export function useViewPrefs(): [ViewPrefs, (patch: ViewPrefsPatch) => Promise<void>] {
  const [prefs, reload] = prefsStore.use("view-prefs", ["app_meta"], loadViewPrefs);
  const save = useCallback(
    async (patch: ViewPrefsPatch) => {
      await saveViewPrefs(patch);
      reload();
    },
    [reload],
  );
  return [prefs, save];
}

export function useLibraryProgress(): LibraryProgress | null {
  const [p, setP] = useState<LibraryProgress | null>(null);
  useEffect(() => onLibraryProgress(setP), []);
  return p;
}

export function useLibraryStatus(path: string | null): LibraryStatus | null {
  const load = useCallback(
    () => (path ? libraryStatus(path) : Promise.resolve<LibraryStatus>({ root: null, file: null })),
    [path],
  );
  return statusStore.use(`status:${path ?? ""}`, [...FILE_TABLES, ...ROOT_TABLES], load)[0];
}
