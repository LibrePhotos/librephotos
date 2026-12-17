import { createContext, useContext } from "react";
import type { MovieEditorModel } from "./useMovieEditor";

export type EditorLayout = "desktop" | "phone";

export type TimelineView = Readonly<{
  pps: number;
  setPps: (pps: number) => void;
  snapping: boolean;
  toggleSnapping: () => void;
  fit: () => void;
}>;

export const MovieEditorContext = createContext<MovieEditorModel | null>(null);
export const TimelineViewContext = createContext<TimelineView | null>(null);
export const EditorLayoutContext = createContext<EditorLayout>("desktop");

export function useEditor(): MovieEditorModel {
  const editor = useContext(MovieEditorContext);
  if (editor === null) throw new Error("useEditor outside the movie editor");
  return editor;
}

export function useTimelineView(): TimelineView {
  const view = useContext(TimelineViewContext);
  if (view === null) throw new Error("useTimelineView outside the movie editor");
  return view;
}

export function useEditorLayout(): EditorLayout {
  return useContext(EditorLayoutContext);
}
