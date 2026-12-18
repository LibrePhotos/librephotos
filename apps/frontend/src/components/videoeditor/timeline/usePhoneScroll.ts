import { useCallback, useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { useEditor } from "../editor/EditorContext";
import { squareBoxes } from "./geometry";
import { SQUARE_GAP, squareScrollLeft } from "./reorder";
import type { Reorder } from "./useReorder";
import type { ScrollWindow } from "./useScrollWindow";

export type PhoneScrollInput = Readonly<{
  phone: boolean;
  scroller: RefObject<HTMLDivElement | null>;
  scroll: ScrollWindow;
  programmatic: RefObject<number | null>;
  reorder: Reorder;
  total: number;
  pps: number;
  squares: Readonly<{ count: number; size: number; origin: number }>;
  setScroll: (left: number) => void;
}>;

export function usePhoneScroll({
  phone,
  scroller,
  scroll,
  programmatic,
  reorder,
  total,
  pps,
  squares,
  setScroll,
}: PhoneScrollInput) {
  const { engine, skimming } = useEditor();
  const isReordering = reorder.isActive;
  useEffect(() => {
    if (!phone) return;
    return scroll.subscribe(() => {
      const element = scroller.current;
      if (element === null) return;
      if (programmatic.current !== null && Math.abs(element.scrollLeft - programmatic.current) < 2) {
        programmatic.current = null;
        return;
      }
      programmatic.current = null;
      if (isReordering()) return;
      if (engine.state.get().playing) engine.pause();
      skimming.seek(Math.min(total, element.scrollLeft / pps));
    });
  }, [phone, scroll, scroller, programmatic, engine, skimming, total, pps, isReordering]);

  const pressedFinger = useRef<number | null>(null);
  const inSquares = reorder.state?.squares === true;
  const from = reorder.state?.from ?? null;
  const { count, size, origin } = squares;
  useLayoutEffect(() => {
    if (!phone) return;
    if (inSquares && from !== null) {
      const box = squareBoxes(count, size, SQUARE_GAP, origin)[from];
      const finger = pressedFinger.current;
      if (box !== undefined && finger !== null) setScroll(squareScrollLeft(box, finger));
      return;
    }
    if (pressedFinger.current !== null) {
      pressedFinger.current = null;
      setScroll(skimming.playheadTime() * pps);
    }
  }, [inSquares, from, phone, count, size, origin, setScroll, skimming, pps]);

  return useCallback(
    (clientX: number) => {
      const rect = scroller.current?.getBoundingClientRect();
      pressedFinger.current = clientX - (rect?.left ?? 0);
    },
    [scroller]
  );
}
