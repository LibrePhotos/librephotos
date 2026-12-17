import type { Timeline } from "../document/timeline";

export type Box = Readonly<{ left: number; width: number }>;

export const MIN_PPS = 0.5;
export const MAX_PPS = 600;

export function clipBoxes(timeline: Timeline, pps: number, origin: number): Box[] {
  return timeline.begins.map((begin, index) => {
    const before = index > 0 ? (timeline.mixes[index - 1] ?? 0) / 2 : 0;
    const after = (timeline.mixes[index] ?? 0) / 2;
    const start = begin + before;
    const end = begin + (timeline.lengths[index] ?? 0) - after;
    return { left: origin + start * pps, width: Math.max(1, (end - start) * pps) };
  });
}

export function squareBoxes(count: number, size: number, gap: number, origin: number): Box[] {
  return Array.from({ length: count }, (_, index) => ({ left: origin + index * (size + gap), width: size }));
}

export function firstAtOrAfter(boxes: readonly Box[], x: number): number {
  let low = 0;
  let high = boxes.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    const box = boxes[middle];
    if (box !== undefined && box.left + box.width < x) low = middle + 1;
    else high = middle;
  }
  return low;
}

export function visibleIndexes(boxes: readonly Box[], left: number, right: number): [number, number] {
  const first = firstAtOrAfter(boxes, left);
  let last = first;
  while (last < boxes.length && (boxes[last]?.left ?? Infinity) <= right) last++;
  return [first, last];
}

export function insertionIndex(boxes: readonly Box[], x: number, skip: number): number {
  let index = 0;
  for (let i = 0; i < boxes.length; i++) {
    if (i === skip) continue;
    const box = boxes[i];
    if (box !== undefined && x > box.left + box.width / 2) index++;
  }
  return index;
}

export function clampPps(pps: number): number {
  return Math.min(MAX_PPS, Math.max(MIN_PPS, Number.isFinite(pps) ? pps : 50));
}

export function fitPps(total: number, width: number): number {
  return clampPps(total > 0 ? width / total : 50);
}

export function zoomToSlider(pps: number): number {
  return Math.log(clampPps(pps) / MIN_PPS) / Math.log(MAX_PPS / MIN_PPS);
}

export function sliderToZoom(value: number): number {
  return clampPps(MIN_PPS * (MAX_PPS / MIN_PPS) ** Math.min(1, Math.max(0, value)));
}

export function rulerStep(pps: number): Readonly<{ major: number; minor: number }> {
  const steps = [1 / 30, 1 / 10, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800];
  const major = steps.find(step => step * pps >= 70) ?? 1800;
  const minor =
    steps
      .slice()
      .reverse()
      .find(step => step < major && step * pps >= 10 && (major / step) % 1 < 1e-6) ?? major;
  return { major, minor };
}
