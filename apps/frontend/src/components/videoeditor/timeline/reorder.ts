import { insertionIndex, type Box } from "./geometry";

export const SQUARE_GAP = 4;

export type ReorderGrip = Readonly<{ boxes: readonly Box[]; from: number; grab: number; width: number }>;

export type ReorderPlace = Readonly<{ ghostLeft: number; index: number }>;

export function placeAt(grip: ReorderGrip, contentX: number): ReorderPlace {
  const ghostLeft = contentX - grip.grab;
  return { ghostLeft, index: insertionIndex(grip.boxes, ghostLeft + grip.width / 2, grip.from) };
}

export function squareScrollLeft(box: Box, fingerInView: number): number {
  return Math.max(0, Math.round(box.left + box.width / 2 - fingerInView));
}

export function squaresWidth(count: number, size: number, origin: number, tail: number): number {
  return origin + count * (size + SQUARE_GAP) + tail;
}

export function edgeSpeed(clientX: number, left: number, right: number, edge = 56, fastest = 16): number {
  if (clientX < left + edge) return -Math.ceil(fastest * Math.min(1, (left + edge - clientX) / edge));
  if (clientX > right - edge) return Math.ceil(fastest * Math.min(1, (clientX - (right - edge)) / edge));
  return 0;
}

export function shownIndexes(first: number, last: number, dragged: number): number[] {
  const indexes: number[] = [];
  if (dragged >= 0 && dragged < first) indexes.push(dragged);
  for (let index = first; index < last; index++) indexes.push(index);
  if (dragged >= last) indexes.push(dragged);
  return indexes;
}
