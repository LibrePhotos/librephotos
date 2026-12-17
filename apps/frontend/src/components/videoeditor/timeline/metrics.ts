import type { EditorLayout } from "../editor/EditorContext";

export type LaneMetrics = Readonly<{
  ruler: number;
  titleTop: number;
  titleHeight: number;
  stem: number;
  clipTop: number;
  strip: number;
  sound: number;
  square: number;
  musicTop: number;
  musicHeight: number;
  height: number;
  endPadding: number;
}>;

const DESKTOP: LaneMetrics = {
  ruler: 24,
  titleTop: 32,
  titleHeight: 24,
  stem: 8,
  clipTop: 64,
  strip: 62,
  sound: 22,
  square: 56,
  musicTop: 160,
  musicHeight: 40,
  height: 212,
  endPadding: 200,
};

const PHONE: LaneMetrics = {
  ruler: 26,
  titleTop: 150,
  titleHeight: 28,
  stem: 0,
  clipTop: 36,
  strip: 62,
  sound: 0,
  square: 56,
  musicTop: 108,
  musicHeight: 34,
  height: 190,
  endPadding: 0,
};

export function laneMetrics(layout: EditorLayout): LaneMetrics {
  return layout === "phone" ? PHONE : DESKTOP;
}
