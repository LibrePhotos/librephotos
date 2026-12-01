import { useSyncExternalStore } from "react";
import { currentSession, onSessionBoundary, sessionChangedElsewhere } from "../../api_client/session";
import { EMPTY_QUEUE, reduceQueue, type QueueEvent, type QueueState } from "./uploadQueueState";

type QueueOwner = { session: string | null };

export type QueueStore = {
  get: () => QueueState;
  dispatch: (event: QueueEvent) => void;
  subscribe: (listener: () => void) => () => void;
  session: () => number;
  owner: () => QueueOwner | null;
  endSession: () => void;
};

export function createQueueStore(
  initial: QueueState = EMPTY_QUEUE,
  signedIn: () => string | null = currentSession
): QueueStore {
  let state = initial;
  let session = 0;
  let owner: QueueOwner | null = null;
  const listeners = new Set<() => void>();
  const change = (next: QueueState) => {
    if (next === state) return;
    state = next;
    listeners.forEach(listener => listener());
  };
  return {
    get: () => state,
    dispatch: event => {
      if (event.type === "added" && owner === null) owner = { session: signedIn() };
      change(reduceQueue(state, event));
    },
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    session: () => session,
    owner: () => owner,
    endSession: () => {
      session += 1;
      owner = null;
      change(EMPTY_QUEUE);
    },
  };
}

export type Fence = {
  live: () => boolean;
  cancelled: () => boolean;
  send: (event: QueueEvent) => void;
  ownerSession: () => string | null;
};

export function fenceFor(store: QueueStore, signedIn: () => string | null = currentSession): Fence {
  const session = store.session();
  const owner = store.owner();
  const ownerSession = () => owner?.session ?? null;
  const live = () => {
    if (store.session() !== session) return false;
    if (owner === null || owner.session === signedIn()) return true;
    store.endSession();
    sessionChangedElsewhere();
    return false;
  };
  return {
    live,
    ownerSession,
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
