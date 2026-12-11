import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import type { BulkOptions, BulkResult } from "../lib/runBounded";
import type { LibraryFile } from "./api";
import type { GridSelection } from "./Grid";
import { SELECTION_OFF, nextSelection, rangeAnchor, rangeIds, type Selection, type SelectionEvent } from "./selection";

export type BulkJob = { label: string; finished: number; total: number };
export type BulkReport = { title: string; failures: { name: string; error: string }[] };
export type JobText = {
  progress: string;
  done(result: BulkResult<LibraryFile>): string;
  failed(failed: number, total: number): string;
};

function typing(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")
  );
}

const overlayOpen = () => document.querySelector("dialog[open], [role=menu], .popover") !== null;

export type LibrarySelection = {
  selection: Selection;
  dispatch(event: SelectionEvent): void;
  selected: LibraryFile[];
  grid: GridSelection | undefined;
  job: BulkJob | null;
  report: BulkReport | null;
  dismissReport(): void;
  stop(): void;
  selectAll(): void;
  run(text: JobText, files: readonly LibraryFile[], start: (options: BulkOptions) => Promise<BulkResult<LibraryFile>>): void;
};

export function useLibrarySelection(
  list: readonly LibraryFile[],
  enabled: boolean,
  scope: string,
  notify: (text: string, kind?: "error") => void,
): LibrarySelection {
  const [selection, dispatch] = useReducer(nextSelection, SELECTION_OFF);
  const [job, setJob] = useState<BulkJob | null>(null);
  const [report, setReport] = useState<BulkReport | null>(null);
  const listRef = useRef(list);
  listRef.current = list;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const stopRef = useRef(false);
  const mounted = useRef(true);
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const listed = useMemo(() => new Set(list.map(f => f.id)), [list]);
  useEffect(() => dispatch({ type: "listChanged", ids: listed }), [listed]);
  useEffect(() => {
    dispatch({ type: "clear" });
  }, [enabled, scope]);
  useEffect(() => {
    if (!selection.selecting) setReport(null);
  }, [selection.selecting]);

  const selectedSet = useMemo(() => new Set(selection.ids), [selection.ids]);
  const selected = useMemo(() => list.filter(f => selectedSet.has(f.id)), [list, selectedSet]);

  const onSelect = useCallback((index: number, range: boolean) => {
    const file = listRef.current[index];
    if (!file) return;
    if (!range) {
      dispatch({ type: "toggle", id: file.id });
      return;
    }
    const ids = rangeIds(
      listRef.current.map(f => f.id),
      rangeAnchor(selectionRef.current),
      file.id,
    );
    dispatch({ type: "range", ids });
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || overlayOpen()) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        dispatch({ type: "selectAll", ids: listRef.current.map(f => f.id) });
      } else if (e.key === "Escape" && selectionRef.current.selecting) {
        e.preventDefault();
        dispatch({ type: "clear" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled]);

  const run = useCallback<LibrarySelection["run"]>((text, files, start) => {
    if (files.length === 0) return;
    stopRef.current = false;
    setReport(null);
    setJob({ label: text.progress, finished: 0, total: files.length });
    void start({
      onProgress: p => {
        if (mounted.current) setJob(j => (j ? { ...j, finished: p.finished } : j));
      },
      shouldStop: () => stopRef.current,
    })
      .then(result => {
        if (result.failed.length === 0) {
          notifyRef.current(text.done(result));
          if (mounted.current && !result.stopped) dispatch({ type: "clear" });
          return;
        }
        const title = text.failed(result.failed.length, result.total);
        notifyRef.current(title, "error");
        if (!mounted.current) return;
        dispatch({ type: "only", ids: result.failed.map(f => f.item.id) });
        setReport({ title, failures: result.failed.map(f => ({ name: f.item.name, error: f.error })) });
      })
      .catch((err: unknown) => notifyRef.current(String(err), "error"))
      .finally(() => {
        if (mounted.current) setJob(null);
      });
  }, []);

  const grid = useMemo<GridSelection | undefined>(
    () => (enabled ? { selecting: selection.selecting, selected: selectedSet, onSelect } : undefined),
    [enabled, selection.selecting, selectedSet, onSelect],
  );

  return {
    selection,
    dispatch,
    selected,
    grid,
    job,
    report,
    dismissReport: useCallback(() => setReport(null), []),
    stop: useCallback(() => {
      stopRef.current = true;
    }, []),
    selectAll: useCallback(() => dispatch({ type: "selectAll", ids: listRef.current.map(f => f.id) }), []),
    run,
  };
}
