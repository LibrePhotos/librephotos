import type { Photo, Tag } from "@librephotos/api-client/core";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { FileEntry } from "../ipc";
import { errorText } from "../lib/infoCache";
import { loadServerPhoto, serverKeyOf, useAccountMatches, useServerPhoto } from "../viewer/serverPhoto";
import { isServerEntry, type ServerEntry } from "../viewer/source";
import { applyEdit, favoriteEdit, favoriteMinRating, type PhotoEdit } from "./photoEdits";
import { begin, caughtUp, EMPTY_OVERLAY, failed, overlayEdit, settled, type Overlay } from "./serverOverlay";
import { clientFor, keywordChange, sendField } from "./serverSync";
import type { EditControls, EditValue } from "./useEditable";

const overlays = new Map<string, Overlay>();
const chains = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
let tick = 0;

function put(key: string, overlay: Overlay): void {
  if (overlay.inflight === 0 && Object.keys(overlay.fields).length === 0) overlays.delete(key);
  else overlays.set(key, overlay);
  tick++;
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const overlayOf = (key: string): Overlay => overlays.get(key) ?? EMPTY_OVERLAY;

export function serverValueOf(
  photo: Pick<Photo, "rating" | "captions_json" | "exif_timestamp">,
  tags: readonly Pick<Tag, "name">[] | null,
  favoriteMin: number,
): EditValue {
  const caption = photo.captions_json?.user_caption;
  const rating = Math.max(0, Math.min(5, photo.rating));
  return {
    rating,
    favorite: rating >= favoriteMin,
    favoriteMin,
    caption: typeof caption === "string" ? caption : "",
    keywords: (tags ?? []).map(t => t.name),
    takenAt: photo.exif_timestamp ? photo.exif_timestamp.slice(0, 19) : null,
  };
}

export function peekOverlay(file: ServerEntry): PhotoEdit {
  const key = serverKeyOf(file);
  return key === null ? {} : overlayEdit(overlayOf(key));
}

async function send(file: ServerEntry, edit: PhotoEdit, keywordsBefore: readonly string[]): Promise<void> {
  const { server, userId, imageHash } = file.server;
  const api = clientFor({ server, userId });
  if (edit.favorite !== undefined) await sendField(api, imageHash, "favorite", edit.favorite);
  else if (edit.rating !== undefined) await sendField(api, imageHash, "rating", edit.rating);
  if (edit.caption !== undefined) await sendField(api, imageHash, "caption", edit.caption);
  if (edit.takenAt !== undefined && edit.takenAt !== "") await sendField(api, imageHash, "takenAt", edit.takenAt);
  if (edit.keywords !== undefined) {
    const change = keywordChange(keywordsBefore, edit.keywords);
    if (change.add.length > 0 || change.remove.length > 0) await sendField(api, imageHash, "keywords", change);
  }
}

export function saveServerEdit(
  file: ServerEntry,
  edit: PhotoEdit,
  keywordsBefore: readonly string[],
  onError: (message: string) => void,
): Promise<boolean> {
  const key = serverKeyOf(file);
  if (key === null) return Promise.resolve(false);
  const started = begin(overlayOf(key), edit);
  put(key, started.overlay);
  const run = (chains.get(key) ?? Promise.resolve()).then(async () => {
    let ok = true;
    try {
      await send(file, edit, keywordsBefore);
    } catch (err) {
      ok = false;
      put(key, failed(overlayOf(key), edit, started.gen));
      onError(errorText(err));
    }
    put(key, settled(overlayOf(key)));
    if (overlayOf(key).inflight === 0) {
      const gen = overlayOf(key).gen;
      const fresh = await loadServerPhoto(file);
      if (fresh && caughtUp(overlayOf(key), gen)) put(key, EMPTY_OVERLAY);
    }
    return ok;
  });
  chains.set(
    key,
    run.then(
      () => undefined,
      () => undefined,
    ),
  );
  return run;
}

export function useServerEditable(file: FileEntry | null, onError: (message: string) => void): EditControls {
  const entry = isServerEntry(file) ? file : null;
  const state = useServerPhoto(entry);
  const matches = useAccountMatches(entry);
  useSyncExternalStore(subscribe, () => tick);
  const [favoriteMin, setFavoriteMin] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    void favoriteMinRating().then(n => live && setFavoriteMin(n));
    return () => {
      live = false;
    };
  }, []);
  const key = entry ? serverKeyOf(entry) : null;
  const data = state.status === "ready" ? state.data : null;
  const owned = matches && entry !== null && data !== null && data.photo.owner.id === entry.server.userId;
  const base = owned && data && favoriteMin !== null ? serverValueOf(data.photo, data.tags, favoriteMin) : null;
  const value = base && key !== null ? applyEdit({ ...base, location: null, appOnly: [], sidecar: null, writableInFile: false }, overlayEdit(overlayOf(key))) : null;
  const valueRef = useRef(value);
  valueRef.current = value;
  const errorRef = useRef(onError);
  errorRef.current = onError;

  const save = useCallback(
    (edit: PhotoEdit): Promise<boolean> => {
      if (!entry || !valueRef.current) return Promise.resolve(false);
      return saveServerEdit(entry, edit, valueRef.current.keywords, m => errorRef.current(m));
    },
    [entry],
  );
  const toggleFavorite = useCallback(() => {
    const v = valueRef.current;
    if (v) void save(favoriteEdit(v, !v.favorite));
  }, [save]);
  const setRating = useCallback(
    (rating: number) => {
      const v = valueRef.current;
      if (v) void save({ rating: v.rating === rating ? 0 : rating });
    },
    [save],
  );
  return { value, save, toggleFavorite, setRating };
}
