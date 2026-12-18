import { useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import type { BookEditorModel } from "../editor/useBookEditor";
import type { BookPanelId, BookTool, BookView } from "./BookViewContext";
import type { Drafts } from "./drafts";
import { useRedoJump } from "./redoJump";
import { targetPageOf } from "./targetPage";

export function useBookViewState(editor: BookEditorModel, layout: BookView["layout"], drafts: Drafts): BookView {
  const [panel, openPanel] = useState<BookPanelId | null>(layout === "desktop" ? "photos" : null);
  const [guides, setGuides] = useState(false);
  const [tool, setTool] = useState<BookTool>("select");
  const [lastClicked, setTargetPage] = useState<string | null>(null);
  const redo = useRedoJump(editor);
  const redoRef = useRef(redo);
  useEffect(() => {
    redoRef.current = redo;
  });
  const { document, selection } = editor;
  const targetPage = useMemo(() => targetPageOf(document, selection, lastClicked), [document, selection, lastClicked]);
  return useMemo(
    () => ({
      layout,
      panel,
      openPanel,
      guides,
      setGuides,
      tool,
      setTool,
      targetPage,
      setTargetPage,
      settleDrafts: () => flushSync(() => drafts.settle()),
      registerDraft: drafts.register,
      redo: () => redoRef.current(),
    }),
    [layout, panel, guides, tool, targetPage, drafts]
  );
}
