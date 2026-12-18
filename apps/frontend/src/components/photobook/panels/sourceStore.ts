import { useCallback, useSyncExternalStore } from "react";
import type { PhotoSourceId } from "./photoSource";

const sources = new Map<string, PhotoSourceId>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePhotoSourceChoice(bookId: string): [PhotoSourceId, (source: PhotoSourceId) => void] {
  const source = useSyncExternalStore(subscribe, () => sources.get(bookId) ?? "library");
  const choose = useCallback(
    (next: PhotoSourceId) => {
      sources.set(bookId, next);
      listeners.forEach(listener => listener());
    },
    [bookId]
  );
  return [source, choose];
}
