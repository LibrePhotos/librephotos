import { useMemo, useReducer } from "react";
import { createHistory, historyReducer, type History, type HistoryAction } from "./history";

export type HistoryCommands<D, S> = Readonly<{
  reset: (document: D, selection: S) => void;
  change: (change: (document: D) => D, selection?: S) => void;
  begin: () => void;
  preview: (change: (document: D) => D, selection?: S) => void;
  end: () => void;
  cancel: () => void;
  select: (selection: S) => void;
  undo: () => void;
  redo: () => void;
}>;

type Reducer<D, S> = (history: History<D, S>, action: HistoryAction<D, S>) => History<D, S>;

export function useEditorHistory<D, S>(document: D, selection: S): [History<D, S>, HistoryCommands<D, S>] {
  const reducer: Reducer<D, S> = historyReducer;
  const [history, dispatch] = useReducer(reducer, createHistory(document, selection));
  const commands = useMemo<HistoryCommands<D, S>>(
    () => ({
      reset: (next, nextSelection) => dispatch({ type: "reset", document: next, selection: nextSelection }),
      change: (change, nextSelection) => dispatch({ type: "change", change, selection: nextSelection }),
      begin: () => dispatch({ type: "begin" }),
      preview: (change, nextSelection) => dispatch({ type: "preview", change, selection: nextSelection }),
      end: () => dispatch({ type: "end" }),
      cancel: () => dispatch({ type: "cancel" }),
      select: nextSelection => dispatch({ type: "select", selection: nextSelection }),
      undo: () => dispatch({ type: "undo" }),
      redo: () => dispatch({ type: "redo" }),
    }),
    []
  );
  return [history, commands];
}
