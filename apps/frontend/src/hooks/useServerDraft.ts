import { useEffect, useReducer, useRef } from "react";
import { notification } from "../service/notifications";
import { plainDataEqual } from "../util/helpers";
import { SAVE_TIMEOUT_MS, settleWithin } from "../util/settleWithin";

/**
 * An edit of a value the server stores, as one state machine instead of a local copy that an
 * effect overwrites on every fetch:
 *
 * - `clean`: nothing edited, the server's value shows and follows every fetch;
 * - `editing`: a draft shows, and a fetch (window focus, another save) leaves it alone;
 * - `saving`: the draft is on its way. Only the newest save settles it: an older one finishing
 *   late changes nothing.
 */
export type DraftState<T> =
  { status: "clean" } | { status: "editing"; draft: T; base: T } | { status: "saving"; draft: T; base: T; seq: number };

/** What a settled save leaves: the server's value, or the draft to fix and save again. */
type Outcome = "saved" | "reverted" | "kept";

type SaveOutcome = "saved" | "refused" | "timedOut";

export type DraftAction<T> =
  | { type: "edit"; draft: T; server: T }
  | { type: "update"; update: (current: T) => T; server: T }
  | { type: "save"; draft: T; seq: number; server: T }
  | { type: "settled"; seq: number; outcome: Outcome }
  | { type: "discard" };

const CLEAN = { status: "clean" } as const;

const baseOf = <T>(state: DraftState<T>, server: T): T => (state.status === "clean" ? server : state.base);

export function draftReducer<T>(state: DraftState<T>, action: DraftAction<T>): DraftState<T> {
  switch (action.type) {
    case "edit":
      return { status: "editing", draft: action.draft, base: baseOf(state, action.server) };
    case "update":
      return {
        status: "editing",
        draft: action.update(state.status === "clean" ? action.server : state.draft),
        base: baseOf(state, action.server),
      };
    case "save":
      return { status: "saving", draft: action.draft, base: action.server, seq: action.seq };
    case "settled":
      if (state.status !== "saving" || state.seq !== action.seq) return state;
      return action.outcome === "kept" ? { status: "editing", draft: state.draft, base: state.base } : CLEAN;
    case "discard":
      return CLEAN;
  }
}

export function rebaseFields<T extends object>(server: T, base: T, draft: T): T {
  const edited = Object.entries(draft).filter(([key, value]) => !plainDataEqual(value, Reflect.get(base, key)));
  return { ...server, ...Object.fromEntries(edited) };
}

type Options<T> = Readonly<{
  save: (value: T, stored: T) => Promise<boolean>;
  rebase?: (server: T, base: T, draft: T) => T;
  isEqual?: (a: T, b: T) => boolean;
  /** A refused save keeps the draft to fix (a form with a Save button) instead of showing the server's value. */
  keepOnFailure?: boolean;
  refreshAfterTimeout?: () => unknown;
}>;

/**
 * Edits `server` through `draftReducer`. `commit` saves the draft (or the value given), and skips
 * the request when nothing changed; it resolves whether the value is stored.
 */
export function useServerDraft<T>(
  server: T,
  { save, rebase, isEqual = Object.is, keepOnFailure = false, refreshAfterTimeout }: Options<T>
) {
  const [state, dispatch] = useReducer(draftReducer<T>, CLEAN);
  const lastSeq = useRef(0);
  const inFlight = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const known = useRef(server);
  useEffect(() => {
    known.current = server;
  }, [server]);
  const value = state.status === "clean" ? server : rebase ? rebase(server, state.base, state.draft) : state.draft;

  const commit = async (next: T = value): Promise<boolean> => {
    // While a save runs the server may not hold `next` yet, so even an unchanged value is sent.
    if (inFlight.current === 0 && isEqual(next, server)) {
      dispatch({ type: "discard" });
      return true;
    }
    const seq = ++lastSeq.current;
    dispatch({ type: "save", draft: next, seq, server });
    inFlight.current += 1;
    const run = queue.current.then(async () => {
      const answer = save(next, known.current).then(
        (saved): SaveOutcome => (saved ? "saved" : "refused"),
        (): SaveOutcome => "refused"
      );
      const outcome = await settleWithin(answer, SAVE_TIMEOUT_MS, "timedOut");
      if (outcome === "timedOut") {
        notification.saveUnconfirmed();
        void refreshAfterTimeout?.();
      }
      if (outcome === "saved") known.current = next;
      return outcome === "saved";
    });
    queue.current = run;
    const saved = await run;
    inFlight.current -= 1;
    dispatch({ type: "settled", seq, outcome: saved ? "saved" : keepOnFailure ? "kept" : "reverted" });
    return saved;
  };

  return {
    value,
    status: state.status,
    /** The value shown differs from the server's. */
    dirty: state.status !== "clean" && !isEqual(value, server),
    edit: (draft: T) => dispatch({ type: "edit", draft, server }),
    /** An edit built on the draft as it is when React applies it, so two edits in one event both count. */
    update: (update: (current: T) => T) => dispatch({ type: "update", update, server }),
    commit,
    discard: () => dispatch({ type: "discard" }),
  };
}
