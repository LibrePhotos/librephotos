import type { Movie } from "@librephotos/api-client";
import { useState } from "react";
import { LibraryPicker } from "../browser/LibraryPicker";
import { useMakeMovie } from "../export/useMakeMovie";
import { useMusicFile } from "../inspector/useMusicFile";
import { PhoneLayout } from "../phone/PhoneLayout";
import { useMovieLeaveGuard } from "../persistence/useMovieLeaveGuard";
import { ConflictModal } from "./ConflictModal";
import { DesktopLayout } from "./DesktopLayout";
import {
  EditorLayoutContext,
  MovieEditorContext,
  TimelineViewContext,
  useEditor,
  type EditorLayout,
} from "./EditorContext";
import { LeaveModal } from "./LeaveModal";
import { useEditorActions } from "./useEditorActions";
import { useEditorKeys } from "./useEditorKeys";
import { useEditorLayoutChoice } from "./useEditorLayoutChoice";
import { useMovieEditor } from "./useMovieEditor";
import { useTimelineViewState } from "./useTimelineViewState";

export type MovieWorkspaceProps = Readonly<{
  movie: Movie;
  latest: Movie;
  reload: () => Promise<Movie | null>;
  onClose: () => void;
}>;

function Layouts({
  latest,
  onClose,
  layout,
}: Readonly<{ latest: Movie; onClose: () => void; layout: EditorLayout }>) {
  const editor = useEditor();
  const actions = useEditorActions();
  const make = useMakeMovie(latest.export);
  const music = useMusicFile();
  const [picking, setPicking] = useState<number | undefined | null>(null);
  const guard = useMovieLeaveGuard(editor.save.autosave);
  useEditorKeys(actions, picking === null && !guard.asking && editor.save.status !== "conflict");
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
      {layout === "phone" ? <PhoneLayout {...props} /> : <DesktopLayout {...props} />}
      {picking !== null && <LibraryPicker at={picking} onClose={() => setPicking(null)} />}
      {editor.save.status === "conflict" && <ConflictModal />}
      <LeaveModal guard={guard} />
    </>
  );
}

export function MovieWorkspace({ movie, latest, reload, onClose }: MovieWorkspaceProps) {
  const editor = useMovieEditor(movie, reload);
  const layout = useEditorLayoutChoice();
  const view = useTimelineViewState(editor.timeline.total, layout);
  return (
    <MovieEditorContext.Provider value={editor}>
      <TimelineViewContext.Provider value={view}>
        <EditorLayoutContext.Provider value={layout}>
          <Layouts latest={latest} onClose={onClose} layout={layout} />
        </EditorLayoutContext.Provider>
      </TimelineViewContext.Provider>
    </MovieEditorContext.Provider>
  );
}
