import { useCallback, useEffect, useReducer, useRef } from "react";
import { saveBlob } from "../../../api_client/media/saveMedia";
import { STORAGE_KEYS, useStoredState } from "../../../util/storage";
import { useBook } from "../editor/EditorContext";
import { selectItems } from "../editor/selection";
import { lowResolutionItems } from "../layout/placement";
import { fileNameOf } from "../pdf/export";
import { DEFAULT_PDF_CHOICES, exportOptionsOf, IDLE, isAbort, pageCountOf, PdfChoices, pdfStep } from "./pdfFlow";

export function useDownloadPdf() {
  const editor = useBook();
  const [choices, setChoices] = useStoredState(STORAGE_KEYS.photoBookPdfChoices, PdfChoices, DEFAULT_PDF_CHOICES);
  const [run, dispatch] = useReducer(pdfStep, IDLE);
  const controller = useRef<AbortController | null>(null);
  const shown = useRef(0);
  const low = lowResolutionItems(editor.document, editor.photos);

  useEffect(() => () => controller.current?.abort(), []);

  const start = useCallback(async () => {
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const options = exportOptionsOf(choices, editor.document, editor.selection.spread);
    const fileName = fileNameOf(editor.title);
    dispatch({ kind: "start", total: pageCountOf(editor.document, options) });
    try {
      const result = await editor.exportPdf(
        options,
        (done, total) => dispatch({ kind: "progress", done, total }),
        abort.signal
      );
      if (abort.signal.aborted) return;
      saveBlob(result.blob, fileName);
      dispatch({ kind: "finish", fileName, result });
    } catch (error) {
      dispatch(isAbort(error) || abort.signal.aborted ? { kind: "cancel" } : { kind: "fail" });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }, [choices, editor]);

  const cancel = useCallback(() => {
    controller.current?.abort();
    dispatch({ kind: "cancel" });
  }, []);

  const showNextLow = useCallback(() => {
    if (low.length === 0) return;
    const next = low[shown.current % low.length];
    shown.current += 1;
    if (next !== undefined) {
      editor.commands.select(selectItems(editor.document, editor.selection, [next.itemId]));
    }
  }, [low, editor]);

  return {
    choices,
    setChoices,
    run,
    start,
    cancel,
    reset: () => dispatch({ kind: "reset" }),
    saveAgain: () => {
      if (run.state === "done") saveBlob(run.blob, run.fileName);
    },
    lowCount: low.length,
    showNextLow,
  };
}

export type DownloadPdfModel = ReturnType<typeof useDownloadPdf>;
