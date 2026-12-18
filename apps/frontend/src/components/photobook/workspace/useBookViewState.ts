import { useMemo, useState } from "react";
import type { BookEditorModel } from "../editor/useBookEditor";
import type { BookPanelId, BookTool, BookView } from "./BookViewContext";
import { targetPageOf } from "./targetPage";

export function useBookViewState(editor: BookEditorModel, layout: BookView["layout"]): BookView {
  const [panel, openPanel] = useState<BookPanelId | null>(layout === "desktop" ? "photos" : null);
  const [guides, setGuides] = useState(false);
  const [tool, setTool] = useState<BookTool>("select");
  const [lastClicked, setTargetPage] = useState<string | null>(null);
  const { document, selection } = editor;
  const targetPage = useMemo(() => targetPageOf(document, selection, lastClicked), [document, selection, lastClicked]);
  return useMemo(
    () => ({ layout, panel, openPanel, guides, setGuides, tool, setTool, targetPage, setTargetPage }),
    [layout, panel, guides, tool, targetPage]
  );
}
