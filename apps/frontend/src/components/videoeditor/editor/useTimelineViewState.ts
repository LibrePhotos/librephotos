import { useCallback, useMemo, useState } from "react";
import { clampPps, fitPps } from "../timeline/geometry";
import type { TimelineView } from "./EditorContext";

const PHONE_PPS = 52;
const EMPTY_PPS = 40;

function fitWidth(viewWidth: number): number {
  return Math.max(200, viewWidth - 80);
}

export function openingPps(total: number, layout: "desktop" | "phone", viewWidth: number): number {
  if (layout === "phone") return PHONE_PPS;
  return total > 0 ? fitPps(total, fitWidth(viewWidth)) : EMPTY_PPS;
}

export function useTimelineViewState(total: number, layout: "desktop" | "phone"): TimelineView {
  const [pps, setPpsState] = useState<number>(() =>
    openingPps(total, layout, typeof window === "undefined" ? 1280 : window.innerWidth)
  );
  const [snapping, setSnapping] = useState(true);
  const setPps = useCallback((next: number) => setPpsState(clampPps(next)), []);
  const toggleSnapping = useCallback(() => setSnapping(value => !value), []);
  const fit = useCallback(() => setPpsState(fitPps(total, fitWidth(window.innerWidth))), [total]);
  return useMemo(() => ({ pps, setPps, snapping, toggleSnapping, fit }), [pps, setPps, snapping, toggleSnapping, fit]);
}
