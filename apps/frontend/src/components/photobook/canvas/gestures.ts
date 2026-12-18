import type { PhotoBookDocument } from "@librephotos/api-client";
import type { HistoryCommands } from "../../videoeditor/history/useEditorHistory";
import { moveItems, resizeItem } from "../document/items";
import { setZoom } from "../document/photos";
import { fitTextHeight } from "../document/textFit";
import type { BookSelection } from "../editor/selection";
import type { FocusZoom } from "../layout/placement";
import type { Box } from "../layout/sizes";
import { fromSpread, type Side } from "../layout/spreads";
import type { DragStore } from "./dragStore";
import { snapMove, snapResize, type Handle, type SnapContext } from "./geometry";
import { bookMeasure } from "./measure";

export type GestureCommands = Pick<HistoryCommands<PhotoBookDocument, BookSelection>, "begin" | "preview" | "end">;

export type GestureKeys = Readonly<{ free: boolean; keepRatio: boolean }>;

export type Gesture = Readonly<{
  move: (dx: number, dy: number, keys: GestureKeys) => void;
  finish: () => boolean;
  cancel: () => void;
}>;

export function moveGesture(
  commands: GestureCommands,
  store: DragStore,
  ids: readonly string[],
  start: Box,
  snap: SnapContext
): Gesture {
  let started = false;
  let last = { dx: 0, dy: 0 };
  return {
    move: (dx, dy, { free }) => {
      started = true;
      const snapped = free ? { dx, dy, guides: [] } : snapMove(start, dx, dy, snap);
      last = { dx: snapped.dx, dy: snapped.dy };
      store.set({ kind: "move", ids, ...snapped });
    },
    finish: () => {
      store.set(null);
      if (!started) return false;
      const { dx, dy } = last;
      commands.begin();
      commands.preview(document => moveItems(document, ids, dx, dy));
      commands.end();
      return true;
    },
    cancel: () => {
      store.set(null);
      started = false;
    },
  };
}

export type ResizeTarget = Readonly<{ id: string; kind: "photo" | "text"; side: Side; box: Box; pageW: number }>;

export function resizeGesture(
  commands: GestureCommands,
  store: DragStore,
  target: ResizeTarget,
  handle: Handle,
  snap: SnapContext
): Gesture {
  let started = false;
  let last = target.box;
  return {
    move: (dx, dy, { free, keepRatio }) => {
      started = true;
      const context = free ? { ...snap, tolerance: 0 } : snap;
      const snapped = snapResize(target.box, handle, dx, dy, context, keepRatio && target.kind === "photo");
      last = snapped.box;
      store.set({ kind: "resize", id: target.id, box: snapped.box, guides: snapped.guides });
    },
    finish: () => {
      store.set(null);
      if (!started) return false;
      const box = fromSpread(last, target.side, target.pageW);
      commands.begin();
      commands.preview(document => {
        const resized = resizeItem(document, target.id, box);
        return target.kind === "text" ? fitTextHeight(resized, target.id, bookMeasure()) : resized;
      });
      commands.end();
      return true;
    },
    cancel: () => {
      store.set(null);
      started = false;
    },
  };
}

export function lookChange(itemId: string, look: FocusZoom) {
  return (document: PhotoBookDocument) => setZoom(document, itemId, look.zoom, { x: look.focus_x, y: look.focus_y });
}
