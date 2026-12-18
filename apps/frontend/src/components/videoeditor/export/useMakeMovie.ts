import {
  endpoints,
  jobKeys,
  movieKeys,
  useApiClient,
  useCancelMovieExportMutation,
  type MovieExport,
  type MovieExportStart,
} from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { mutationErrorMeta } from "../../../api_client/mutationErrors";
import { readStored, STORAGE_KEYS, writeStored } from "../../../util/storage";
import { useEditor } from "../editor/EditorContext";
import { titlePngs } from "../titles/drawTitle";
import { missingClipNumbers, problemOf, type ExportProblem } from "./exportErrors";
import { closeFailure, exportEnded, exportIsActive, saveForExport, showsFailureOnOpen } from "./exportFlow";

const ClosedFailures = z.array(z.string());

const closedFailures = () => readStored(STORAGE_KEYS.movieFailedExportsClosed, ClosedFailures, []);

function useStartExport(movieId: string) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (start: MovieExportStart) => endpoints.startMovieExport(client, movieId, start),
    meta: mutationErrorMeta({ reportsErrors: true }),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: movieKeys.detail(movieId) }),
        queryClient.invalidateQueries({ queryKey: movieKeys.list() }),
        queryClient.invalidateQueries({ queryKey: jobKeys.all }),
      ]),
  });
}

function rememberClosed(exported: MovieExport) {
  const closed = closedFailures();
  const next = closeFailure(exported, closed);
  if (next !== closed) writeStored(STORAGE_KEYS.movieFailedExportsClosed, next);
}

export function useMakeMovie(exported: MovieExport) {
  const editor = useEditor();
  const start = useStartExport(editor.movieId);
  const cancel = useCancelMovieExportMutation(editor.movieId);
  const [problem, setProblem] = useState<ExportProblem | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [hidden, setHidden] = useState(() => !showsFailureOnOpen(exported, closedFailures()));
  const [seenState, setSeenState] = useState(exported.state);
  const active = exportIsActive(exported.state);
  if (seenState !== exported.state) {
    setSeenState(exported.state);
    if (exportEnded(seenState, exported.state)) setHidden(false);
  }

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
      const saved = await saveForExport(editor.save.autosave, document);
      if (saved === null) {
        setProblem({ kind: "unsaved" });
        return;
      }
      const titles = await titlePngs(saved.document);
      await start.mutateAsync({ baseVersion: saved.baseVersion, titles });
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
    hide: () => {
      rememberClosed(exported);
      setHidden(true);
    },
    dismiss: () => {
      rememberClosed(exported);
      setProblem(null);
      setHidden(true);
    },
    make: () => void make(),
    cancel: () => cancel.mutate(),
  };
}

export type MakeMovie = ReturnType<typeof useMakeMovie>;
