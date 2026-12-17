import { useCallback, useMemo, useState } from "react";
import { clampPps, fitPps } from "../timeline/geometry";
import type { TimelineView } from "./EditorContext";

const INITIAL_PPS = { desktop: 40, phone: 52 } as const;

export function useTimelineViewState(total: number, layout: "desktop" | "phone"): TimelineView {
  const [pps, setPpsState] = useState<number>(() => {
    const width = typeof window === "undefined" ? 1200 : window.innerWidth - 80;
    return total > 0 && total * INITIAL_PPS[layout] < width
      ? clampPps(Math.min(80, width / total))
      : INITIAL_PPS[layout];
  });
  const [snapping, setSnapping] = useState(true);
  const setPps = useCallback((next: number) => setPpsState(clampPps(next)), []);
  const toggleSnapping = useCallback(() => setSnapping(value => !value), []);
  const fit = useCallback(() => setPpsState(fitPps(total, Math.max(200, window.innerWidth - 80))), [total]);
  return useMemo(() => ({ pps, setPps, snapping, toggleSnapping, fit }), [pps, setPps, snapping, toggleSnapping, fit]);
}
