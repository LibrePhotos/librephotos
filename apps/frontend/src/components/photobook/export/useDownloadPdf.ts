import { useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { saveBlob } from "../../../api_client/media/saveMedia";
import { STORAGE_KEYS, useStoredState } from "../../../util/storage";
import { useBook } from "../editor/EditorContext";
import { selectItems } from "../editor/selection";
import { lowResolutionItems } from "../layout/placement";
import { useBookView } from "../workspace/BookViewContext";
import {
  DEFAULT_PDF_CHOICES,
  exportOptionsOf,
  IDLE,
  isAbort,
  pageCountOf,
  pdfFileName,
  pdfPartOf,
  pdfStep,
  shownRun,
  StoredPdfChoices,
  type PartWords,
  type PdfChoices,
  type PdfSource,
} from "./pdfFlow";

const CANCELLED_MS = 2500;

function usePartWords(): PartWords {
  const { t } = useTranslation();
  return useMemo(
    () => ({
      cover: title => t("photoBookEditor.export.coverFile", { title }),
      page: (title, page) => t("photoBookEditor.export.pageFile", { title, page }),
      pages: (title, from, to) => t("photoBookEditor.export.pagesFile", { title, from, to }),
    }),
    [t]
  );
}

export function useDownloadPdf() {
  const editor = useBook();
  const { settleDrafts } = useBookView();
  const [stored, setStored] = useStoredState(STORAGE_KEYS.photoBookPdfChoices, StoredPdfChoices, DEFAULT_PDF_CHOICES);
  const [pages, setPages] = useState<PdfChoices["pages"]>("all");
  const choices: PdfChoices = useMemo(() => ({ ...stored, pages }), [stored, pages]);
  const setChoices = (patch: Partial<PdfChoices>) => {
    const { pages: part, ...rest } = patch;
    if (part !== undefined) setPages(part);
    if (Object.keys(rest).length > 0) setStored(previous => ({ ...previous, ...rest }));
  };
  const [made, dispatch] = useReducer(pdfStep, IDLE);
  const controller = useRef<AbortController | null>(null);
  const shown = useRef(0);
  const words = usePartWords();
  const low = lowResolutionItems(editor.document, editor.photos);
  const options = exportOptionsOf(choices, editor.document, editor.selection.spread);
  const pageCount = pageCountOf(editor.document, options);
  const current: PdfSource = { document: editor.document, title: editor.title, options };
  const run = shownRun(made, current);
  const latest = useRef(current);
  useLayoutEffect(() => {
    latest.current = current;
  });

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (run.state !== "cancelled") return;
    const timer = setTimeout(() => dispatch({ kind: "reset" }), CANCELLED_MS);
    return () => clearTimeout(timer);
  }, [run.state]);

  const start = useCallback(async () => {
    settleDrafts();
    controller.current?.abort();
    const abort = new AbortController();
    controller.current = abort;
    const { document, title } = latest.current;
    const chosen = exportOptionsOf(choices, document, editor.selection.spread);
    const source = { document, title, options: chosen };
    const fileName = pdfFileName(title, pdfPartOf(chosen), words);
    dispatch({ kind: "start", total: pageCountOf(document, chosen) });
    try {
      const result = await editor.exportPdf(
        chosen,
        (done, total) => dispatch({ kind: "progress", done, total }),
        abort.signal
      );
      if (abort.signal.aborted) return;
      saveBlob(result.blob, fileName);
      dispatch({ kind: "finish", fileName, result, source });
    } catch (error) {
      dispatch(isAbort(error) || abort.signal.aborted ? { kind: "cancel" } : { kind: "fail" });
    } finally {
      if (controller.current === abort) controller.current = null;
    }
  }, [choices, editor, words, settleDrafts]);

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
    pageCount,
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
