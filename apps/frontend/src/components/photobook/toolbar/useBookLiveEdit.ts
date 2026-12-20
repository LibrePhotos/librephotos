import type { PhotoBookDocument } from "@librephotos/api-client";
import type { SliderSpec } from "@librephotos/photo-editor/controls/sliderSpec";
import { useEffect, useId } from "react";
import { useBook } from "../editor/EditorContext";
import { useBookView } from "../workspace/BookViewContext";
import { editorRun } from "./liveRun";

export type BookLiveEdit = Readonly<{
  onLive: (value: number) => void;
  onCommit: () => void;
  onSet: (value: number) => void;
  onReset: () => void;
}>;

export const sliderSpec = (min: number, max: number, origin: number, step: number): SliderSpec => ({
  min,
  max,
  origin,
  step,
  decimals: step < 1 ? 1 : 0,
  bipolar: false,
});

export function useBookLiveEdit(
  apply: (document: PhotoBookDocument, value: number) => PhotoBookDocument,
  origin: number
): BookLiveEdit {
  const { commands } = useBook();
  const { registerDraft } = useBookView();
  const run = editorRun(commands, registerDraft);
  const key = useId();
  useEffect(() => () => run.flush(), [run]);
  return {
    onLive: value => run.live(key, document => apply(document, value)),
    onCommit: run.commit,
    onSet: value => {
      run.flush();
      commands.change(document => apply(document, value));
    },
    onReset: () => {
      run.cancel();
      commands.change(document => apply(document, origin));
    },
  };
}
