import type { PhotoBookDocument } from "@librephotos/api-client";
import { useEffect, useRef } from "react";
import { showSpread } from "../editor/selection";
import type { BookEditorModel } from "../editor/useBookEditor";
import { spreadIndexOf } from "../layout/spreads";

export function changedSpread(before: PhotoBookDocument, after: PhotoBookDocument): number | null {
  const count = Math.max(before.pages.length, after.pages.length);
  for (let index = 0; index < count; index += 1) {
    if (before.pages[index] !== after.pages[index]) {
      return spreadIndexOf(Math.min(index, after.pages.length - 1));
    }
  }
  return null;
}

export function useRedoJump(editor: BookEditorModel): () => void {
  const pending = useRef<PhotoBookDocument | null>(null);
  const { document, selection, commands } = editor;
  useEffect(() => {
    const before = pending.current;
    if (before === null || before === document) return;
    pending.current = null;
    const spread = changedSpread(before, document);
    if (spread !== null && spread !== selection.spread) commands.select(showSpread(selection, spread));
  }, [document, selection, commands]);
  return () => {
    pending.current = document;
    commands.redo();
  };
}
