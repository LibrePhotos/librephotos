import { useCallback, useState } from "react";
import type { z } from "zod";

/**
 * Every key the app keeps in localStorage, and the only place localStorage is touched. A key is
 * `lp:<area>.<name>.v<N>`: the version goes up when the stored shape changes, and the value under
 * the previous key is moved across once (LEGACY_KEYS), so a user's saved state survives the rename.
 */
export const STORAGE_KEYS = {
  // The order the user picked on each album list (#620)
  albumSortEvents: "lp:albumSort.events.v1",
  albumSortFolders: "lp:albumSort.folders.v1",
  albumSortPeople: "lp:albumSort.people.v1",
  albumSortPlaces: "lp:albumSort.places.v1",
  albumSortTags: "lp:albumSort.tags.v1",
  albumSortThings: "lp:albumSort.things.v1",
  albumSortUserAlbums: "lp:albumSort.userAlbums.v1",
  // The photo editor's copied look (Copy settings): a sparse edit recipe without geometry, or null
  editorCopiedLook: "lp:editor.copiedLook.v1",
  // The photo editor's mode the user last chose: Simple or Advanced
  editorMode: "lp:editor.mode.v1",
  facesCollapsedPersons: "lp:faces.collapsedPersons.v1",
  facesGuideRead: "lp:faces.guideRead.v1",
  facesTabScrollPositions: "lp:faces.tabScrollPositions.v1",
  lightboxWallDisplay: "lp:lightbox.wallDisplay.v1",
  movieFailedExportsClosed: "lp:movies.failedExportsClosed.v1",
  photoBookAlbums: "lp:photoBooks.albums.v1",
  photoBookNewChoices: "lp:photoBooks.newChoices.v1",
  photoBookPdfChoices: "lp:photoBooks.pdfChoices.v1",
  // How tall the user made the Places map (#343)
  placesMapHeight: "lp:places.mapHeight.v1",
  placesMapMode: "lp:places.mapMode.v1",
  photoSortSearch: "lp:photoSort.search.v1",
  photoSortVideos: "lp:photoSort.videos.v1",
  recentlyTaggedPeople: "lp:people.recentlyTagged.v1",
  recentSearches: "lp:search.recent.v1",
  setupGoal: "lp:setup.goal.v1",
  // The pages the user pinned to the sidebar (components/menubars/pinnedDestinations.ts)
  sidebarPinned: "lp:sidebar.pinned.v1",
  // Whether the sidebar lists the recent albums
  sidebarRecentAlbums: "lp:sidebar.recentAlbums.v1",
  suggestedNamesSeen: "lp:nameSuggestions.seen.v1",
} as const;

export type StorageKey = (typeof STORAGE_KEYS)[keyof typeof STORAGE_KEYS];

/** The bare key each value was written under before it was prefixed and versioned. */
const LEGACY_KEYS: Partial<Record<StorageKey, string>> = {
  [STORAGE_KEYS.facesCollapsedPersons]: "faceCollapsedPersons",
  [STORAGE_KEYS.facesTabScrollPositions]: "faceTabScrollPositions",
  [STORAGE_KEYS.recentlyTaggedPeople]: "recentlyTaggedPeople",
};

type Listener = () => void;
const listeners = new Map<StorageKey, Set<Listener>>();

function readRaw(key: StorageKey): string | null {
  const current = localStorage.getItem(key);
  if (current !== null) return current;
  const legacyKey = LEGACY_KEYS[key];
  return legacyKey === undefined ? null : localStorage.getItem(legacyKey);
}

/**
 * Reads a stored value without trusting it. Nothing stored, storage that cannot be read, text that
 * is not JSON and a value the schema rejects all give `fallback`; the schema may also salvage
 * part of a value itself, through its own `.catch()`.
 */
export function readStored<T>(key: StorageKey, schema: z.ZodType<T>, fallback: T): T {
  try {
    const saved = readRaw(key);
    if (!saved) return fallback;
    const parsed: unknown = JSON.parse(saved);
    const result = schema.safeParse(parsed);
    return result.success ? result.data : fallback;
  } catch (e) {
    console.error(`Error reading ${key} from localStorage:`, e);
    return fallback;
  }
}

/** Stores `value` under `key` and tells the subscribers of `key`. A write that fails is logged, not thrown. */
export function writeStored(key: StorageKey, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    const legacyKey = LEGACY_KEYS[key];
    if (legacyKey !== undefined) localStorage.removeItem(legacyKey);
  } catch (e) {
    console.error(`Error saving ${key} to localStorage:`, e);
  }
  listeners.get(key)?.forEach(listener => listener());
}

const LANGUAGE_STORAGE_KEY = "i18nextLng";

export function readStoredLanguage(area: "local" | "session"): string | undefined {
  try {
    return (area === "local" ? localStorage : sessionStorage).getItem(LANGUAGE_STORAGE_KEY) || undefined;
  } catch {
    return undefined;
  }
}

export function writeStoredLanguage(language: string): void {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch (e) {
    console.error(`Error saving ${LANGUAGE_STORAGE_KEY} to localStorage:`, e);
  }
}

const NEW_BUILD_RELOAD_STORAGE_KEY = "lp:newBuildReload.at.v1";

export function readNewBuildReloadTime(): number | undefined {
  try {
    const time = Number(sessionStorage.getItem(NEW_BUILD_RELOAD_STORAGE_KEY));
    return Number.isFinite(time) && time > 0 ? time : undefined;
  } catch {
    return undefined;
  }
}

export function writeNewBuildReloadTime(time: number): boolean {
  try {
    sessionStorage.setItem(NEW_BUILD_RELOAD_STORAGE_KEY, String(time));
    return true;
  } catch {
    return false;
  }
}

function tabValue(key: string) {
  return {
    read: (): string | null => {
      try {
        return sessionStorage.getItem(key);
      } catch {
        return null;
      }
    },
    write: (value: string): void => {
      try {
        sessionStorage.setItem(key, value);
      } catch (e) {
        console.error(`Error saving ${key} to sessionStorage:`, e);
      }
    },
    forget: (): void => {
      try {
        sessionStorage.removeItem(key);
      } catch (e) {
        console.error(`Error removing ${key} from sessionStorage:`, e);
      }
    },
  };
}

export const { read: readOpenKey, write: writeOpenKey, forget: forgetOpenKey } = tabValue("lp:open.key.v1");

export const {
  read: readWindowReset,
  write: writeWindowReset,
  forget: forgetWindowReset,
} = tabValue("lp:window.reset.v1");

/** Calls `listener` after each write to `key` made through writeStored or useStoredState. */
export function subscribeStored(key: StorageKey, listener: Listener): () => void {
  const subscribers = listeners.get(key) ?? new Set<Listener>();
  subscribers.add(listener);
  listeners.set(key, subscribers);
  return () => {
    subscribers.delete(listener);
  };
}

/**
 * React state that is kept in localStorage. The value is read once, when the component mounts;
 * each update is written back in the same step as the state change.
 */
export function useStoredState<T>(
  key: StorageKey,
  schema: z.ZodType<T>,
  fallback: T
): [T, (change: (previous: T) => T) => void] {
  const [value, setValue] = useState<T>(() => readStored(key, schema, fallback));
  const update = useCallback(
    (change: (previous: T) => T) => {
      setValue(previous => {
        const next = change(previous);
        writeStored(key, next);
        return next;
      });
    },
    [key]
  );
  return [value, update];
}
