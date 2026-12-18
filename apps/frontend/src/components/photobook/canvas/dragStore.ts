import { useSyncExternalStore } from "react";
import type { FocusZoom } from "../layout/placement";
import type { Box } from "../layout/sizes";
import type { Guide } from "../layout/snapping";

export type LiveDrag =
  | Readonly<{ kind: "move"; ids: readonly string[]; dx: number; dy: number; guides: readonly Guide[] }>
  | Readonly<{ kind: "resize"; id: string; box: Box; guides: readonly Guide[] }>
  | Readonly<{ kind: "look"; id: string; look: FocusZoom }>
  | Readonly<{ kind: "marquee"; box: Box; hits: readonly string[] }>;

export type DragStore = Readonly<{
  get: () => LiveDrag | null;
  latest: () => LiveDrag | null;
  set: (drag: LiveDrag | null) => void;
  subscribe: (listener: () => void) => () => void;
}>;

export function createDragStore(): DragStore {
  let current: LiveDrag | null = null;
  let frame: number | null = null;
  let pending: LiveDrag | null = null;
  const listeners = new Set<() => void>();
  const publish = () => {
    frame = null;
    current = pending;
    listeners.forEach(listener => listener());
  };
  return {
    get: () => current,
    latest: () => pending,
    set: drag => {
      pending = drag;
      if (drag === null || typeof requestAnimationFrame !== "function") {
        if (frame !== null) cancelAnimationFrame(frame);
        publish();
        return;
      }
      frame ??= requestAnimationFrame(publish);
    },
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export function useLiveDrag<T>(store: DragStore, select: (drag: LiveDrag | null) => T): T {
  return useSyncExternalStore(store.subscribe, () => select(store.get()));
}

export function dragOf(drag: LiveDrag | null, itemId: string): LiveDrag | null {
  if (drag === null) return null;
  if (drag.kind === "move") return drag.ids.includes(itemId) ? drag : null;
  if (drag.kind === "marquee") return null;
  return drag.id === itemId ? drag : null;
}
