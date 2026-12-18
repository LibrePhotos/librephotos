import type { PhotoBookDocument } from "@librephotos/api-client";
import { useEffect, useRef } from "react";
import { bookMeasure, refreshBookMeasure } from "../canvas/measure";
import { fitTextHeights } from "../document/textFit";
import type { BookEditorModel } from "../editor/useBookEditor";
import { loadBookFonts } from "../text/fonts";
import { fitOnlyEdit } from "./fitBaseline";

export function useFontsFitted(editor: BookEditorModel): void {
  const latest = useRef(editor);
  const fittedDocument = useRef<PhotoBookDocument | null>(null);
  useEffect(() => {
    latest.current = editor;
    const fitted = fittedDocument.current;
    if (fitted === null || editor.document !== fitted) return;
    fittedDocument.current = null;
    const { autosave } = editor.save;
    const state = autosave.state.get();
    if (autosave.draft()?.document === fitted && fitOnlyEdit(state)) {
      autosave.reloaded({ title: editor.title, document: fitted }, state.base);
    }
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
      if (fitted === current.document) return;
      fittedDocument.current = fitted;
      current.commands.reset(fitted, current.selection);
    });
    return () => {
      live = false;
    };
  }, []);
}
