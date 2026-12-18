import type { Box, Point, Size } from "../layout/sizes";
import { snapBox, type Edges, type Guide } from "../layout/snapping";
import type { SpreadItem } from "../layout/spreads";

export const HANDLES = ["nw", "n", "ne", "e", "se", "s", "sw", "w"] as const;
export type Handle = (typeof HANDLES)[number];
export const TEXT_HANDLES: readonly Handle[] = ["w", "e"];

const MIN_MM = 5;

export function handleEdges(handle: Handle): Edges {
  return {
    left: handle.includes("w"),
    right: handle.includes("e"),
    top: handle.startsWith("n"),
    bottom: handle.startsWith("s"),
  };
}

export function resizedBox(box: Box, handle: Handle, dx: number, dy: number): Box {
  const edges = handleEdges(handle);
  let { x, y, w, h } = box;
  if (edges.left === true) {
    const move = Math.min(dx, w - MIN_MM);
    x += move;
    w -= move;
  }
  if (edges.right === true) w = Math.max(MIN_MM, w + dx);
  if (edges.top === true) {
    const move = Math.min(dy, h - MIN_MM);
    y += move;
    h -= move;
  }
  if (edges.bottom === true) h = Math.max(MIN_MM, h + dy);
  return { x, y, w, h };
}

export function unionBox(boxes: readonly Box[]): Box | null {
  if (boxes.length === 0) return null;
  const left = Math.min(...boxes.map(box => box.x));
  const top = Math.min(...boxes.map(box => box.y));
  const right = Math.max(...boxes.map(box => box.x + box.w));
  const bottom = Math.max(...boxes.map(box => box.y + box.h));
  return { x: left, y: top, w: right - left, h: bottom - top };
}

export const contains = (box: Box, point: Point) =>
  point.x >= box.x && point.x <= box.x + box.w && point.y >= box.y && point.y <= box.y + box.h;

export function photoAt(items: readonly SpreadItem[], point: Point): SpreadItem | null {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    const entry = items[index];
    if (entry !== undefined && entry.item.kind === "photo" && contains(entry.box, point)) return entry;
  }
  return null;
}

export function insertionBox(point: Point, page: Size, pageLeft: number): Box {
  const w = Math.min(page.w, page.h) * 0.4;
  const h = w;
  const x = Math.min(Math.max(pageLeft, point.x - w / 2), pageLeft + page.w - w);
  const y = Math.min(Math.max(0, point.y - h / 2), page.h - h);
  return { x, y, w, h };
}

const NUDGE: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export function nudgeOf(key: string, large: boolean): Point | null {
  const step = NUDGE[key];
  if (step === undefined) return null;
  const size = large ? 10 : 1;
  return { x: step[0] * size, y: step[1] * size };
}

export type SnapContext = Readonly<{ others: readonly Box[]; page: Size; margin: number; tolerance: number }>;

export function snapMove(
  start: Box,
  dx: number,
  dy: number,
  context: SnapContext
): Readonly<{ dx: number; dy: number; guides: readonly Guide[] }> {
  const moved = { ...start, x: start.x + dx, y: start.y + dy };
  const snapped = snapBox(moved, { ...context, spreadWidth: 2 * context.page.w });
  return { dx: snapped.box.x - start.x, dy: snapped.box.y - start.y, guides: snapped.guides };
}

export function snapResize(
  start: Box,
  handle: Handle,
  dx: number,
  dy: number,
  context: SnapContext
): Readonly<{ box: Box; guides: readonly Guide[] }> {
  const resized = resizedBox(start, handle, dx, dy);
  const snapped = snapBox(resized, { ...context, spreadWidth: 2 * context.page.w, edges: handleEdges(handle) });
  return { box: snapped.box, guides: snapped.guides };
}
