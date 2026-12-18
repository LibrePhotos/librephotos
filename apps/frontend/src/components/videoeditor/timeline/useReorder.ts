import { useCallback, useRef, useState } from "react";
import { moveClip } from "../document/operations";
import { useEditor } from "../editor/EditorContext";
import { clipsSelection } from "../editor/selection";
import { trackDrag } from "./drag";
import type { TimelineFrame } from "./frame";
import type { Box } from "./geometry";
import { edgeSpeed, placeAt, type ReorderGrip } from "./reorder";

export type ReorderState = Readonly<{ id: string; from: number; index: number; squares: boolean; width: number }>;

type Point = Readonly<{ clientX: number; clientY: number }>;

function trackTouch(handlers: Readonly<{ move: (clientX: number) => void; end: (cancelled: boolean) => void }>) {
  const onMove = (event: TouchEvent) => {
    if (event.cancelable) event.preventDefault();
    const touch = event.touches[0];
    if (touch !== undefined) handlers.move(touch.clientX);
  };
  const finish = (cancelled: boolean) => {
    window.removeEventListener("touchmove", onMove);
    window.removeEventListener("touchend", onEnd);
    window.removeEventListener("touchcancel", onCancel);
    handlers.end(cancelled);
  };
  const onEnd = () => finish(false);
  const onCancel = () => finish(true);
  window.addEventListener("touchmove", onMove, { passive: false });
  window.addEventListener("touchend", onEnd);
  window.addEventListener("touchcancel", onCancel);
}

export function useReorder(frame: TimelineFrame) {
  const editor = useEditor();
  const [state, setState] = useState<ReorderState | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const active = useRef(false);
  const isActive = useCallback(() => active.current, []);
  const start = useCallback(
    (point: Point, clipId: string, boxes: readonly Box[], squares: boolean) => {
      const from = editor.document.clips.findIndex(clip => clip.id === clipId);
      const box = boxes[from];
      if (box === undefined) return;
      const contentLeft = () => frame.content.current?.getBoundingClientRect().left ?? 0;
      const grip: ReorderGrip = {
        boxes,
        from,
        grab: squares ? box.width / 2 : point.clientX - contentLeft() - box.left,
        width: box.width,
      };
      let index = from;
      let lastX = point.clientX;
      let loop: number | null = null;
      const place = (clientX: number) => {
        lastX = clientX;
        const next = placeAt(grip, clientX - contentLeft());
        if (ghost.current !== null) ghost.current.style.transform = `translateX(${next.ghostLeft}px)`;
        if (next.index !== index) {
          index = next.index;
          setState(current => (current === null ? current : { ...current, index }));
        }
      };
      const tick = () => {
        loop = null;
        if (!active.current) return;
        const scroller = frame.scroller.current;
        if (scroller === null) return;
        const rect = scroller.getBoundingClientRect();
        const speed = edgeSpeed(lastX, rect.left, rect.right);
        if (speed === 0) return;
        scroller.scrollLeft += speed;
        place(lastX);
        loop = requestAnimationFrame(tick);
      };
      const end = (cancelled: boolean) => {
        active.current = false;
        if (loop !== null) cancelAnimationFrame(loop);
        loop = null;
        setState(null);
        if (!cancelled && index !== from) {
          editor.commands.change(document => moveClip(document, clipId, index), clipsSelection([clipId]));
        }
      };
      active.current = true;
      editor.skimming.stop();
      editor.commands.select(clipsSelection([clipId]));
      setState({ id: clipId, from, index: from, squares, width: box.width });
      const follow = (clientX: number) => {
        loop ??= requestAnimationFrame(tick);
        place(clientX);
      };
      if (squares) {
        trackTouch({ move: follow, end });
        return;
      }
      trackDrag(point, { move: (_dx, _dy, event) => follow(event.clientX), end });
    },
    [editor, frame.content, frame.scroller]
  );
  return { state, ghost, start, isActive };
}

export type Reorder = ReturnType<typeof useReorder>;
