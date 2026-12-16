import { useCallback, useEffect, useMemo, useReducer, useRef, useSyncExternalStore } from "react";
import type { Notify, ToastAction } from "../chrome/Overlays";
import type { BulkOptions, BulkResult } from "../lib/runBounded";
import type { LibraryFile } from "./api";
import type { GridSelection } from "./Grid";
import {
  SELECTION_OFF,
  leftToDo,
  nextSelection,
  rangeAnchor,
  rangeIds,
  reportOf,
  type BulkReport,
  type Selection,
  type SelectionEvent,
} from "./selection";

export type BulkJob = { label: string; finished: number; total: number };
export type JobText = {
  progress: string;
  done(result: BulkResult<LibraryFile>): string;
  failed(result: BulkResult<LibraryFile>): string;
  action?(result: BulkResult<LibraryFile>): ToastAction | undefined;
};

type JobState = { job: BulkJob | null; report: BulkReport | null };

let jobState: JobState = { job: null, report: null };
let stopRequested = false;
const listeners = new Set<() => void>();

function setJobState(next: Partial<JobState>): void {
  jobState = { ...jobState, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const jobSnapshot = () => jobState;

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
  notify: Notify,
): LibrarySelection {
  const [selection, rawDispatch] = useReducer(nextSelection, SELECTION_OFF);
  const { job, report } = useSyncExternalStore(subscribe, jobSnapshot);
  const listRef = useRef(list);
  listRef.current = list;
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  const userEdits = useRef(0);
  const mounted = useRef(true);
  const notifyRef = useRef(notify);
  notifyRef.current = notify;

  const dispatch = useCallback((event: SelectionEvent) => {
    userEdits.current++;
    rawDispatch(event);
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const listed = useMemo(() => new Set(list.map(f => f.id)), [list]);
  useEffect(() => rawDispatch({ type: "listChanged", ids: listed }), [listed]);
  useEffect(() => {
    dispatch({ type: "clear" });
    if (jobState.job === null) setJobState({ report: null });
  }, [scope, dispatch]);
  const wasSelecting = useRef(selection.selecting);
  useEffect(() => {
    if (wasSelecting.current !== selection.selecting && jobState.job === null) setJobState({ report: null });
    wasSelecting.current = selection.selecting;
  }, [selection.selecting]);

  const selectedSet = useMemo(() => new Set(selection.ids), [selection.ids]);
  const selected = useMemo(() => list.filter(f => selectedSet.has(f.id)), [list, selectedSet]);

  const onSelect = useCallback(
    (index: number, range: boolean) => {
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
    },
    [dispatch],
  );

  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || overlayOpen()) return;
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "a") {
        e.preventDefault();
        dispatch({ type: "selectAll", ids: listRef.current.map(f => f.id) });
      } else if (e.key === "Escape" && selectionRef.current.selecting) {
        e.preventDefault();
        if (jobState.job === null) dispatch({ type: "clear" });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [enabled, dispatch]);

  const run = useCallback<LibrarySelection["run"]>((text, files, start) => {
    if (files.length === 0 || jobState.job !== null) return;
    stopRequested = false;
    const editsAtStart = userEdits.current;
    setJobState({ report: null, job: { label: text.progress, finished: 0, total: files.length } });
    void start({
      onProgress: p =>
        setJobState({
          job: jobState.job ? { label: p.label ?? jobState.job.label, finished: p.finished, total: p.total } : null,
        }),
      shouldStop: () => stopRequested,
    })
      .then(result => {
        const left = leftToDo(result);
        const untouched = mounted.current && userEdits.current === editsAtStart;
        if (untouched) rawDispatch(left.length === 0 ? { type: "clear" } : { type: "only", ids: left });
        const problems = result.failed.length + result.partial.length;
        if (problems === 0) {
          notifyRef.current(text.done(result), "info", text.action?.(result));
          return;
        }
        const title = text.failed(result);
        notifyRef.current(title, "error");
        setJobState({ report: reportOf(result, title, untouched ? left.length : 0) });
      })
      .catch((err: unknown) => notifyRef.current(String(err), "error"))
      .finally(() => setJobState({ job: null }));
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
    dismissReport: useCallback(() => setJobState({ report: null }), []),
    stop: useCallback(() => {
      stopRequested = true;
    }, []),
    selectAll: useCallback(() => dispatch({ type: "selectAll", ids: listRef.current.map(f => f.id) }), [dispatch]),
    run,
  };
}
