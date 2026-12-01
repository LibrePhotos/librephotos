import { useSyncExternalStore } from "react";
import { EMPTY_QUEUE, reduceQueue, type QueueEvent, type QueueState } from "./uploadQueueState";

export type QueueStore = {
  get: () => QueueState;
  dispatch: (event: QueueEvent) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createQueueStore(initial: QueueState = EMPTY_QUEUE): QueueStore {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => state,
    dispatch: event => {
      const next = reduceQueue(state, event);
      if (next === state) return;
      state = next;
      listeners.forEach(listener => listener());
    },
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export const uploadQueueStore: QueueStore = createQueueStore();

export const isRunning = (state: QueueState): boolean => state.run !== "idle";

export function useQueueState(store: QueueStore): QueueState {
  return useSyncExternalStore(store.subscribe, store.get);
}

export function askBeforeLeavingWhileUploading(store: QueueStore = uploadQueueStore): () => void {
  const onBeforeUnload = (event: BeforeUnloadEvent) => event.preventDefault();
  let asking = false;
  const follow = () => {
    const running = isRunning(store.get());
    if (running === asking) return;
    asking = running;
    if (running) window.addEventListener("beforeunload", onBeforeUnload);
    else window.removeEventListener("beforeunload", onBeforeUnload);
  };
  const unsubscribe = store.subscribe(follow);
  follow();
  return () => {
    unsubscribe();
    window.removeEventListener("beforeunload", onBeforeUnload);
  };
}
