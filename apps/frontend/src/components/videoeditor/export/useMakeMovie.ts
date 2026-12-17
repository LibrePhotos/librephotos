import { useCancelMovieExportMutation, useStartMovieExportMutation, type MovieExport } from "@librephotos/api-client";
import { useState } from "react";
import { useEditor } from "../editor/EditorContext";
import { titlePngs } from "../titles/drawTitle";
import { missingClipNumbers, problemOf, type ExportProblem } from "./exportErrors";

export function useMakeMovie(exported: MovieExport) {
  const editor = useEditor();
  const start = useStartMovieExportMutation(editor.movieId);
  const cancel = useCancelMovieExportMutation(editor.movieId);
  const [problem, setProblem] = useState<ExportProblem | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [hidden, setHidden] = useState(true);
  const active = exported.state === "queued" || exported.state === "running";

  const make = async () => {
    setHidden(false);
    setProblem(null);
    const { document, media } = editor;
    if (document.clips.length === 0) {
      setProblem({ kind: "empty" });
      return;
    }
    const missing = missingClipNumbers(document, media);
    if (missing.length > 0) {
      setProblem({ kind: "missing", numbers: missing });
      return;
    }
    setPreparing(true);
    try {
      const saved = await editor.save.autosave.flush();
      if (!saved) {
        setProblem({ kind: "unsaved" });
        return;
      }
      const titles = await titlePngs(document);
      await start.mutateAsync({ baseVersion: editor.save.autosave.state.get().base, titles });
    } catch (error) {
      setProblem(problemOf(error, document, media));
    } finally {
      setPreparing(false);
    }
  };

  return {
    exported,
    active: active || preparing,
    preparing,
    problem,
    hidden,
    show: () => setHidden(false),
    hide: () => setHidden(true),
    dismiss: () => {
      setProblem(null);
      setHidden(true);
    },
    make: () => void make(),
    cancel: () => cancel.mutate(),
  };
}

export type MakeMovie = ReturnType<typeof useMakeMovie>;
