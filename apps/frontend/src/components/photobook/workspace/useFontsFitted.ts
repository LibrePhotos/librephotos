import { useEffect, useRef } from "react";
import { bookMeasure, refreshBookMeasure } from "../canvas/measure";
import { fitTextHeights } from "../document/textFit";
import type { BookEditorModel } from "../editor/useBookEditor";
import { loadBookFonts } from "../text/fonts";

export function useFontsFitted(editor: BookEditorModel): void {
  const latest = useRef(editor);
  useEffect(() => {
    latest.current = editor;
  });
  useEffect(() => {
    let live = true;
    const texts = latest.current.document.pages.flatMap(page =>
      page.items.flatMap(item => (item.kind === "text" ? [item] : []))
    );
    void loadBookFonts(texts).then(() => {
      if (!live) return;
      refreshBookMeasure();
      const current = latest.current;
      if (current.canUndo || current.gesture) return;
      const fitted = fitTextHeights(current.document, bookMeasure());
      if (fitted !== current.document) current.commands.reset(fitted, current.selection);
    });
    return () => {
      live = false;
    };
  }, []);
}
