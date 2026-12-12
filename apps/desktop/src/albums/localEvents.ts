import { localEventById, localEventPhotos, localEvents, localEventTitleParts, parseEventPlaces, type LocalEventRow, type LocalEventTitleParts } from "@librephotos/local-db";
import { db } from "../db/database";
import { createLiveStore } from "../db/live";
import { inTauri, type FileEntry, type FileKind } from "../ipc";
import { fileOf, type LibraryFile } from "../library/api";
import { oneAtATime } from "./localAlbumModel";

export type LocalEvent = {
  id: number;
  startMs: number;
  endMs: number;
  count: number;
  places: string[];
  parts: LocalEventTitleParts;
  cover: FileEntry | null;
};

export type LocalEventPage = { event: LocalEvent | null; files: LibraryFile[] };

export const LOCAL_EVENT_TABLES = ["local_event", "local_asset", "local_variant", "local_stack", "local_stack_member"] as const;

const KINDS: readonly FileKind[] = ["image", "raw", "video"];
const RELOAD_GAP_MS = 1500;

function coverOf(row: LocalEventRow): FileEntry | null {
  if (row.cover_uri === null) return null;
  const path = row.cover_uri;
  return { path, name: path.split(/[\\/]/).pop() ?? path, size: 0, modifiedMs: row.cover_modified_at ?? 0, kind: KINDS.find(k => k === row.cover_type) ?? "image" };
}

export function localEventOf(row: LocalEventRow): LocalEvent {
  const places = parseEventPlaces(row.places);
  return {
    id: row.id,
    startMs: row.start_at,
    endMs: row.end_at,
    count: row.photo_count,
    places,
    parts: localEventTitleParts({ start_at: row.start_at, end_at: row.end_at, places }),
    cover: coverOf(row),
  };
}

export async function loadLocalEvents(): Promise<LocalEvent[]> {
  if (!inTauri) return [];
  return (await localEvents(db)).map(localEventOf);
}

export async function loadLocalEventPage(id: number): Promise<LocalEventPage> {
  if (!inTauri) return { event: null, files: [] };
  const [row, photos] = await Promise.all([localEventById(db, id), localEventPhotos(db, id)]);
  return { event: row ? localEventOf(row) : null, files: row ? photos.map(fileOf) : [] };
}

const listStore = createLiveStore<LocalEvent[] | null>(null, Number.POSITIVE_INFINITY, RELOAD_GAP_MS);
const pageStore = createLiveStore<LocalEventPage | null>(null, 4, RELOAD_GAP_MS);
const loadList = oneAtATime(loadLocalEvents);
const PAGE_LOADS = 8;
const pageLoads = new Map<number, () => Promise<LocalEventPage>>();

function pageLoad(id: number): () => Promise<LocalEventPage> {
  const held = pageLoads.get(id);
  if (held) return held;
  const load = oneAtATime(() => loadLocalEventPage(id));
  pageLoads.set(id, load);
  for (const old of pageLoads.keys()) {
    if (pageLoads.size <= PAGE_LOADS) break;
    pageLoads.delete(old);
  }
  return load;
}

export function useLocalEvents(): LocalEvent[] | null {
  return listStore.use("local-events", LOCAL_EVENT_TABLES, loadList)[0];
}

export function useLocalEventPage(id: number): LocalEventPage | null {
  return pageStore.use(`local-event:${id}`, LOCAL_EVENT_TABLES, pageLoad(id))[0];
}
