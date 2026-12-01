import { useSyncExternalStore } from "react";
import { onSessionBoundary } from "../../api_client/session";
import { EMPTY_QUEUE, reduceQueue, type QueueEvent, type QueueState } from "./uploadQueueState";

export type QueueStore = {
  get: () => QueueState;
  dispatch: (event: QueueEvent) => void;
  subscribe: (listener: () => void) => () => void;
  session: () => number;
  endSession: () => void;
};

export function createQueueStore(initial: QueueState = EMPTY_QUEUE): QueueStore {
  let state = initial;
  let session = 0;
  const listeners = new Set<() => void>();
  const change = (next: QueueState) => {
    if (next === state) return;
    state = next;
    listeners.forEach(listener => listener());
  };
  return {
    get: () => state,
    dispatch: event => change(reduceQueue(state, event)),
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    session: () => session,
    endSession: () => {
      session += 1;
      change(EMPTY_QUEUE);
    },
  };
}

export type Fence = {
  live: () => boolean;
  cancelled: () => boolean;
  send: (event: QueueEvent) => void;
};

export function fenceFor(store: QueueStore): Fence {
  const session = store.session();
  const live = () => store.session() === session;
  return {
    live,
    cancelled: () => !live() || store.get().run === "cancelling",
    send: event => {
      if (live()) store.dispatch(event);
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

export function clearAtSessionBoundary(store: QueueStore = uploadQueueStore): () => void {
  return onSessionBoundary(() => store.endSession());
}
