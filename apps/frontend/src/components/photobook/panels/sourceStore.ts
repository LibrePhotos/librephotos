import { useCallback, useSyncExternalStore } from "react";
import { albumOfBook } from "../../photobooks/bookAlbum";
import { defaultSource, type PhotoSourceId } from "./photoSource";

const sources = new Map<string, PhotoSourceId>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function sourceOf(bookId: string): PhotoSourceId {
  const chosen = sources.get(bookId);
  if (chosen !== undefined) return chosen;
  const first = defaultSource(albumOfBook(bookId));
  sources.set(bookId, first);
  return first;
}

export function usePhotoSourceChoice(bookId: string): [PhotoSourceId, (source: PhotoSourceId) => void] {
  const source = useSyncExternalStore(subscribe, () => sourceOf(bookId));
  const choose = useCallback(
    (next: PhotoSourceId) => {
      sources.set(bookId, next);
      listeners.forEach(listener => listener());
    },
    [bookId]
  );
  return [source, choose];
}
