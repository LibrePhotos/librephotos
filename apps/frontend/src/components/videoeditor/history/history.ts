export const HISTORY_LIMIT = 200;

export type Snapshot<D, S> = Readonly<{ document: D; selection: S }>;

export type History<D, S> = Readonly<{
  past: readonly Snapshot<D, S>[];
  present: Snapshot<D, S>;
  future: readonly Snapshot<D, S>[];
  gesture: Snapshot<D, S> | null;
}>;

export type HistoryAction<D, S> =
  | Readonly<{ type: "reset"; document: D; selection: S }>
  | Readonly<{ type: "change"; change: (document: D) => D; selection?: S }>
  | Readonly<{ type: "begin" }>
  | Readonly<{ type: "preview"; change: (document: D) => D; selection?: S }>
  | Readonly<{ type: "end" }>
  | Readonly<{ type: "cancel" }>
  | Readonly<{ type: "select"; selection: S }>
  | Readonly<{ type: "undo" }>
  | Readonly<{ type: "redo" }>;

export function createHistory<D, S>(document: D, selection: S): History<D, S> {
  return { past: [], present: { document, selection }, future: [], gesture: null };
}

export const canUndo = <D, S>(history: History<D, S>) => history.gesture !== null || history.past.length > 0;
export const canRedo = <D, S>(history: History<D, S>) => history.gesture === null && history.future.length > 0;

function push<D, S>(history: History<D, S>, before: Snapshot<D, S>, after: Snapshot<D, S>): History<D, S> {
  if (before.document === after.document) {
    return { ...history, present: after, gesture: null };
  }
  const past = [...history.past, before].slice(-HISTORY_LIMIT);
  return { past, present: after, future: [], gesture: null };
}

function settle<D, S>(history: History<D, S>): History<D, S> {
  return history.gesture === null ? history : push(history, history.gesture, history.present);
}

function apply<D, S>(present: Snapshot<D, S>, change: (document: D) => D, selection: S | undefined) {
  return { document: change(present.document), selection: selection ?? present.selection };
}

export function historyReducer<D, S>(history: History<D, S>, action: HistoryAction<D, S>): History<D, S> {
  switch (action.type) {
    case "reset":
      return createHistory(action.document, action.selection);
    case "change": {
      const settled = settle(history);
      return push(settled, settled.present, apply(settled.present, action.change, action.selection));
    }
    case "begin":
      return history.gesture === null ? { ...history, gesture: history.present } : history;
    case "preview": {
      const started = history.gesture === null ? { ...history, gesture: history.present } : history;
      return { ...started, present: apply(started.present, action.change, action.selection) };
    }
    case "end":
      return settle(history);
    case "cancel":
      return history.gesture === null ? history : { ...history, present: history.gesture, gesture: null };
    case "select":
      return { ...history, present: { ...history.present, selection: action.selection } };
    case "undo": {
      if (history.gesture !== null) return { ...history, present: history.gesture, gesture: null };
      const previous = history.past.at(-1);
      if (previous === undefined) return history;
      return {
        past: history.past.slice(0, -1),
        present: previous,
        future: [history.present, ...history.future],
        gesture: null,
      };
    }
    case "redo": {
      const next = history.future[0];
      if (history.gesture !== null || next === undefined) return history;
      return {
        past: [...history.past, history.present],
        present: next,
        future: history.future.slice(1),
        gesture: null,
      };
    }
  }
}
