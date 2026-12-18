import type { PhotoBookDocument } from "@librephotos/api-client";
import type { SliderSpec } from "@librephotos/photo-editor/controls/sliderSpec";
import { useRef } from "react";
import { useBook } from "../editor/EditorContext";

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
