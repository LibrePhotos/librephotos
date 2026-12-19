import type { RefObject } from "react";
import type { EditorLayout } from "../editor/EditorContext";
import type { Box } from "./geometry";

export type TimelineFrame = Readonly<{
  layout: EditorLayout;
  pps: number;
  origin: number;
  boxes: readonly Box[];
  windowLeft: number;
  windowRight: number;
  content: RefObject<HTMLDivElement | null>;
  scroller: RefObject<HTMLDivElement | null>;
}>;

export function timeAtClientX(frame: TimelineFrame, clientX: number): number {
  const rect = frame.content.current?.getBoundingClientRect();
  const x = clientX - (rect?.left ?? 0);
  return Math.max(0, (x - frame.origin) / frame.pps);
}
