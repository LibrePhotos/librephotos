import { useEffect, useState } from "react";
import { useBook } from "../editor/EditorContext";
import { showSpread } from "../editor/selection";
import { spreadIndexOf } from "../layout/spreads";
import { useBookView } from "./BookViewContext";

export function pageIndexFor(current: number, spread: number, pageCount: number): number {
  const clamped = Math.min(Math.max(0, current), pageCount - 1);
  if (spreadIndexOf(clamped) === spread) return clamped;
  return Math.min(pageCount - 1, Math.max(0, spread * 2 - 1));
}

export function usePhonePage() {
  const editor = useBook();
  const view = useBookView();
  const { document, selection, commands } = editor;
  const [chosen, setChosen] = useState(0);
  const index = pageIndexFor(chosen, selection.spread, document.pages.length);
  const pageId = document.pages[index]?.id ?? "";
  const { setTargetPage } = view;
  useEffect(() => {
    if (pageId !== "") setTargetPage(pageId);
  }, [pageId, setTargetPage]);
  const go = (next: number) => {
    const target = Math.min(document.pages.length - 1, Math.max(0, next));
    setChosen(target);
    const spread = spreadIndexOf(target);
    if (spread !== selection.spread || selection.items.length > 0) {
      commands.select(showSpread(selection, spread));
    }
  };
  return { index, pageId, go };
}
