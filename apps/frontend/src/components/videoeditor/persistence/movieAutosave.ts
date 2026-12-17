import type { MovieDocument } from "@librephotos/api-client";
import { createStore, type Store } from "../playback/store";
import {
  autosaveReducer,
  canSend,
  initialAutosave,
  statusOf,
  type AutosaveEvent,
  type AutosaveState,
} from "./autosaveState";

export type MovieDraft = Readonly<{ title: string; document: MovieDocument }>;

export type SaveOutcome =
  | Readonly<{ kind: "saved"; version: number }>
  | Readonly<{ kind: "conflict"; stored: number | null }>
  | Readonly<{ kind: "failed"; code: string }>;

export type SaveMovie = (draft: MovieDraft, baseVersion: number) => Promise<SaveOutcome>;

export type MovieAutosave = Readonly<{
  edit: (draft: MovieDraft) => void;
  flush: () => Promise<boolean>;
  draft: () => MovieDraft | null;
  replace: () => void;
  reloaded: (draft: MovieDraft, version: number) => void;
  state: Store<AutosaveState>;
  dispose: () => void;
}>;

export type AutosaveOptions = Readonly<{
  save: SaveMovie;
  version: number;
  delayMs?: number;
  retryMs?: number;
  setTimer?: (callback: () => void, ms: number) => number;
  clearTimer?: (handle: number) => void;
}>;

export const AUTOSAVE_DELAY_MS = 1500;
export const AUTOSAVE_RETRY_MS = 10000;

export function createMovieAutosave(options: AutosaveOptions): MovieAutosave {
  const setTimer = options.setTimer ?? ((callback, ms) => window.setTimeout(callback, ms));
  const clearTimer = options.clearTimer ?? (handle => window.clearTimeout(handle));
  const delay = options.delayMs ?? AUTOSAVE_DELAY_MS;
  const retry = options.retryMs ?? AUTOSAVE_RETRY_MS;
  const state = createStore(initialAutosave(options.version));
  let draft: MovieDraft | null = null;
  let timer: number | null = null;
  let flight: Promise<void> | null = null;
  let disposed = false;

  const dispatch = (event: AutosaveEvent) => state.set(autosaveReducer(state.get(), event));

  const cancelTimer = () => {
    if (timer !== null) clearTimer(timer);
    timer = null;
  };

  const schedule = (ms: number) => {
    cancelTimer();
    if (disposed) return;
    timer = setTimer(() => {
      timer = null;
      void send();
    }, ms);
  };

  const send = (): Promise<void> => {
    if (flight !== null) return flight;
    const current = state.get();
    if (!canSend(current) || draft === null) return Promise.resolve();
    cancelTimer();
    dispatch({ type: "sent" });
    const sent = draft;
    flight = options
      .save(sent, current.base)
      .catch((): SaveOutcome => ({ kind: "failed", code: "network" }))
      .then(outcome => {
        flight = null;
        if (outcome.kind === "saved") dispatch({ type: "saved", version: outcome.version });
        else if (outcome.kind === "conflict") dispatch({ type: "conflicted", stored: outcome.stored });
        else dispatch({ type: "failed", code: outcome.code });
        const after = state.get();
        if (disposed) return;
        if (after.failed !== null && canSend(after)) schedule(retry);
        else if (canSend(after)) schedule(delay);
      });
    return flight;
  };

  const flush = async (): Promise<boolean> => {
    cancelTimer();
    if (flight !== null) await flight;
    if (canSend(state.get())) await send();
    if (canSend(state.get()) && state.get().failed === null) await send();
    return statusOf(state.get()) === "saved";
  };

  return {
    edit: next => {
      draft = next;
      dispatch({ type: "edited" });
      if (flight === null && state.get().conflict === null) schedule(delay);
    },
    flush,
    draft: () => draft,
    replace: () => {
      dispatch({ type: "replace" });
      if (canSend(state.get())) void send();
    },
    reloaded: (next, version) => {
      cancelTimer();
      draft = next;
      dispatch({ type: "reloaded", version });
    },
    state,
    dispose: () => {
      disposed = true;
      cancelTimer();
    },
  };
}
