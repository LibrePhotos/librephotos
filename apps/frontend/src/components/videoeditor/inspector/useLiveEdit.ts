import type { MovieDocument } from "@librephotos/api-client";
import { useRef } from "react";
import { useEditor } from "../editor/EditorContext";

export type LiveEdit = Readonly<{
  onLive: (value: number) => void;
  onCommit: () => void;
  onSet: (value: number) => void;
  onReset: () => void;
}>;

export function useLiveEdit(
  apply: (document: MovieDocument, value: number) => MovieDocument,
  origin: number
): LiveEdit {
  const { commands } = useEditor();
  const live = useRef(false);
  return {
    onLive: value => {
      if (!live.current) {
        commands.begin();
        live.current = true;
      }
      commands.preview(document => apply(document, value));
    },
    onCommit: () => {
      if (!live.current) return;
      live.current = false;
      commands.end();
    },
    onSet: value => commands.change(document => apply(document, value)),
    onReset: () => {
      if (live.current) {
        live.current = false;
        commands.cancel();
      }
      commands.change(document => apply(document, origin));
    },
  };
}
