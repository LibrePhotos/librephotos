import type { BulkPhotoQuery, MediaType, PigPhoto } from "@librephotos/api-client";
import { useCallback, useMemo, useRef, useState } from "react";
import { nextSelection, selectedTiles, SELECTION_OFF } from "./photoListSelection";
import type { ListSelection, SelectionEvent } from "./photoListSelection";

type SelectionState = Readonly<{ scope: string; list: readonly PigPhoto[]; selection: ListSelection }>;

function followList(state: SelectionState, scope: string, list: readonly PigPhoto[]): SelectionState {
  if (state.scope !== scope) return { scope, list, selection: SELECTION_OFF };
  if (state.list === list) return state;
  return { scope, list, selection: nextSelection(state.selection, { type: "listChanged", items: list }) };
}

/**
 * The selection of a photo list (`ListSelection`), changed only through `dispatch`. A change of
 * the media-type or timeline filter ends it: the photos on screen change, so a carried-over
 * selection (its count, or its select-all query) would be stale.
 */
export const usePhotoListSelection = (
  idx2hash: PigPhoto[],
  mediaType: MediaType | undefined,
  photosetQuery: BulkPhotoQuery | undefined,
  ready: boolean
) => {
  // Callers pass photosetQuery as a fresh literal, so compare it by value.
  const scope = `${mediaType ?? ""}|${JSON.stringify(photosetQuery ?? null)}`;
  const [state, setState] = useState<SelectionState>({ scope, list: idx2hash, selection: SELECTION_OFF });
  // Pig's stored callbacks may fire twice before a re-render (shift-click), and the click handler
  // reads the selection outside a render: both go through the ref, which always holds the latest.
  const selectionRef = useRef(state);
  const current = followList(state, scope, ready ? idx2hash : state.list);
  if (current !== state) {
    selectionRef.current = current;
    setState(current);
  }
  const { selection } = current;

  const dispatch = useCallback((event: SelectionEvent) => {
    const latest = selectionRef.current;
    const next = { ...latest, selection: nextSelection(latest.selection, event) };
    selectionRef.current = next;
    setState(next);
  }, []);

  const handleSelection = useCallback((item: PigPhoto) => dispatch({ type: "toggle", item }), [dispatch]);
  const handleSelections = useCallback((items: PigPhoto[]) => dispatch({ type: "addRange", items }), [dispatch]);
  const readSelection = useCallback(() => selectionRef.current.selection, []);

  // Memoised so Pig's selection prop keeps its identity across unrelated re-renders.
  const pigSelectedItems = useMemo(() => [...selectedTiles(selection, idx2hash)], [selection, idx2hash]);

  return { selection, readSelection, dispatch, handleSelection, handleSelections, pigSelectedItems };
};
