import { useEffect, useRef } from "react";
import { useBook } from "../editor/EditorContext";
import { repositionSelection } from "../editor/selection";
import { useBookView } from "../workspace/BookViewContext";
import type { DragStore } from "./dragStore";
import { lookChange } from "./gestures";

export function useRepositionCommit(store: DragStore): void {
  const editor = useBook();
  const { registerDraft } = useBookView();
  const repositioning = editor.selection.reposition;
  const latest = useRef(editor);
  useEffect(() => {
    latest.current = editor;
  });
  useEffect(() => {
    if (repositioning === null) return;
    const pending = () => {
      const live = store.latest();
      return live?.kind === "look" && live.id === repositioning ? live.look : null;
    };
    const commit = (select: boolean) => {
      const look = pending();
      const book = latest.current;
      const after = select ? repositionSelection(book.selection, null) : undefined;
      if (look !== null) store.set(null);
      if (look !== null) book.commands.change(lookChange(repositioning, look), after);
      else if (after !== undefined) book.commands.select(after);
    };
    const discard = () => {
      if (pending() === null) return false;
      store.set(null);
      return true;
    };
    const unregister = registerDraft({ dirty: () => pending() !== null, settle: () => commit(true), discard });
    return () => {
      unregister();
      commit(false);
    };
  }, [repositioning, store, registerDraft]);
}
