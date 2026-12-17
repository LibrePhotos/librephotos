import type { Movie } from "@librephotos/api-client";
import { useMediaQuery } from "@mantine/hooks";
import { useState } from "react";
import { LibraryPicker } from "../browser/LibraryPicker";
import { useMakeMovie } from "../export/useMakeMovie";
import { useMusicFile } from "../inspector/useMusicFile";
import { PhoneLayout } from "../phone/PhoneLayout";
import { ConflictModal } from "./ConflictModal";
import { DesktopLayout } from "./DesktopLayout";
import {
  EditorLayoutContext,
  MovieEditorContext,
  TimelineViewContext,
  useEditor,
  type EditorLayout,
} from "./EditorContext";
import { useEditorActions } from "./useEditorActions";
import { useEditorKeys } from "./useEditorKeys";
import { useMovieEditor } from "./useMovieEditor";
import { useTimelineViewState } from "./useTimelineViewState";

export type MovieWorkspaceProps = Readonly<{
  movie: Movie;
  latest: Movie;
  reload: () => Promise<Movie | null>;
  onClose: () => void;
}>;

function useLayout(): Readonly<{ layout: EditorLayout; compact: boolean }> {
  const landscapePhone = useMediaQuery("(orientation: landscape) and (max-height: 520px)", false) ?? false;
  const wide = useMediaQuery("(min-width: 900px)", true) ?? true;
  if (landscapePhone) return { layout: "desktop", compact: true };
  return { layout: wide ? "desktop" : "phone", compact: false };
}

function Layouts({
  latest,
  onClose,
  layout,
  compact,
}: Readonly<{ latest: Movie; onClose: () => void; layout: EditorLayout; compact: boolean }>) {
  const editor = useEditor();
  const actions = useEditorActions();
  const make = useMakeMovie(latest.export);
  const music = useMusicFile();
  const [picking, setPicking] = useState<number | undefined | null>(null);
  useEditorKeys(actions, picking === null);
  const openPicker = () => setPicking(layout === "phone" ? actions.insertionIndex() : undefined);
  const chooseMusic = () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "audio/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (file !== undefined) music.choose(file);
    };
    input.click();
  };
  const props = { actions, make, onAdd: openPicker, onMusic: chooseMusic, onClose };
  return (
    <>
      {layout === "phone" ? <PhoneLayout {...props} /> : <DesktopLayout {...props} compact={compact} />}
      {picking !== null && <LibraryPicker at={picking} onClose={() => setPicking(null)} />}
      {editor.save.status === "conflict" && <ConflictModal />}
    </>
  );
}

export function MovieWorkspace({ movie, latest, reload, onClose }: MovieWorkspaceProps) {
  const editor = useMovieEditor(movie, reload);
  const { layout, compact } = useLayout();
  const view = useTimelineViewState(editor.timeline.total, layout);
  return (
    <MovieEditorContext.Provider value={editor}>
      <TimelineViewContext.Provider value={view}>
        <EditorLayoutContext.Provider value={layout}>
          <Layouts latest={latest} onClose={onClose} layout={layout} compact={compact} />
        </EditorLayoutContext.Provider>
      </TimelineViewContext.Provider>
    </MovieEditorContext.Provider>
  );
}
