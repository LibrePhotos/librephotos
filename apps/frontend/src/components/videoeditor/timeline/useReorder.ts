import { useCallback, useRef, useState } from "react";
import { moveClip } from "../document/operations";
import { useEditor } from "../editor/EditorContext";
import { clipsSelection } from "../editor/selection";
import { trackDrag } from "./drag";
import type { TimelineFrame } from "./frame";
import { insertionIndex, type Box } from "./geometry";

export type ReorderState = Readonly<{ id: string; from: number; index: number; squares: boolean; width: number }>;

const EDGE = 40;
const SCROLL_STEP = 12;

function stopTouchScroll(event: TouchEvent) {
  if (event.cancelable) event.preventDefault();
}

export function useReorder(frame: TimelineFrame) {
  const editor = useEditor();
  const [state, setState] = useState<ReorderState | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const start = useCallback(
    (
      point: Readonly<{ clientX: number; clientY: number }>,
      clipId: string,
      boxes: readonly Box[],
      squares: boolean
    ) => {
      const from = editor.document.clips.findIndex(clip => clip.id === clipId);
      const box = boxes[from];
      if (box === undefined) return;
      const contentLeft = () => frame.content.current?.getBoundingClientRect().left ?? 0;
      const grab = point.clientX - contentLeft() - box.left;
      let index = from;
      const place = (clientX: number) => {
        const left = clientX - contentLeft() - grab;
        if (ghost.current !== null) ghost.current.style.transform = `translateX(${left}px)`;
        const next = insertionIndex(boxes, left + box.width / 2, from);
        if (next !== index) {
          index = next;
          setState(current => (current === null ? current : { ...current, index }));
        }
        const scroller = frame.scroller.current;
        if (scroller === null) return;
        const rect = scroller.getBoundingClientRect();
        if (clientX < rect.left + EDGE) scroller.scrollLeft -= SCROLL_STEP;
        else if (clientX > rect.right - EDGE) scroller.scrollLeft += SCROLL_STEP;
      };
      editor.skimming.stop();
      editor.commands.select(clipsSelection([clipId]));
      setState({ id: clipId, from, index: from, squares, width: box.width });
      window.addEventListener("touchmove", stopTouchScroll, { passive: false });
      requestAnimationFrame(() => place(point.clientX));
      trackDrag(point, {
        move: (_dx, _dy, event) => place(event.clientX),
        end: cancelled => {
          window.removeEventListener("touchmove", stopTouchScroll);
          setState(null);
          if (!cancelled && index !== from) {
            editor.commands.change(document => moveClip(document, clipId, index), clipsSelection([clipId]));
          }
        },
      });
    },
    [editor, frame.content, frame.scroller]
  );
  return { state, ghost, start };
}
