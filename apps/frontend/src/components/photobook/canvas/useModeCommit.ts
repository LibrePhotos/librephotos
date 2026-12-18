import { useEffect, useRef } from "react";
import { useBook } from "../editor/EditorContext";
import type { DragStore } from "./dragStore";
import { lookChange } from "./gestures";

export function useRepositionCommit(store: DragStore): void {
  const editor = useBook();
  const repositioning = editor.selection.reposition;
  const commands = useRef(editor.commands);
  useEffect(() => {
    commands.current = editor.commands;
  });
  useEffect(() => {
    if (repositioning === null) return;
    return () => {
      const live = store.latest();
      if (live?.kind !== "look" || live.id !== repositioning) return;
      store.set(null);
      commands.current.change(lookChange(repositioning, live.look));
    };
  }, [repositioning, store]);
}
