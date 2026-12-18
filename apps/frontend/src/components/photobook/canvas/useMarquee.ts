import { useEffect, useRef, type RefObject } from "react";
import { useBook } from "../editor/EditorContext";
import { selectItems } from "../editor/selection";
import type { DragStore } from "./dragStore";
import { marqueeBox, marqueeHits } from "./geometry";
import { pointIn, type StageModel } from "./stageModel";

const MARQUEE_PX = 4;
const NOT_BACKGROUND =
  "[data-item], [data-handle], [data-floating], [data-reposition], textarea, input, button, [role=slider], [data-strip]";

export function useMarquee(model: StageModel, stage: RefObject<HTMLDivElement | null>, store: DragStore): void {
  const editor = useBook();
  const latest = useRef({ editor, model });
  useEffect(() => {
    latest.current = { editor, model };
  });
  useEffect(() => {
    const element = stage.current;
    const viewport = element?.closest<HTMLElement>("[data-viewport]");
    if (element === null || viewport === null || viewport === undefined) return;
    const onDown = (event: PointerEvent) => {
      if (event.button !== 0 || event.pointerType === "touch" || viewport.dataset.panning !== undefined) return;
      if (!(event.target instanceof Element) || event.target.closest(NOT_BACKGROUND) !== null) return;
      const start = pointIn(latest.current.model, element, event.clientX, event.clientY);
      const startX = event.clientX;
      const startY = event.clientY;
      const additive = event.shiftKey;
      let moved = false;
      const boxAt = (move: PointerEvent) =>
        marqueeBox(start, pointIn(latest.current.model, element, move.clientX, move.clientY));
      const onMove = (move: PointerEvent) => {
        if (!moved && Math.hypot(move.clientX - startX, move.clientY - startY) < MARQUEE_PX) return;
        moved = true;
        store.set({ kind: "marquee", box: boxAt(move) });
      };
      const onUp = (up: PointerEvent) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        if (!moved) return;
        store.set(null);
        const { editor: book, model: current } = latest.current;
        const hits = marqueeHits(current.items, boxAt(up));
        const ids = additive ? [...new Set([...book.selection.items, ...hits])] : hits;
        book.commands.select(selectItems(book.document, { ...book.selection, editing: null, reposition: null }, ids));
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    };
    viewport.addEventListener("pointerdown", onDown);
    return () => viewport.removeEventListener("pointerdown", onDown);
  }, [stage, store]);
}
