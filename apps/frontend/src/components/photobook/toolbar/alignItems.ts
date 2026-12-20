import type { PhotoBookDocument } from "@librephotos/api-client";
import { moveItems } from "../document/items";
import { findItem } from "../document/query";
import { pageSizeOf, type Box } from "../layout/sizes";
import { sideOfIndex, toSpread } from "../layout/spreads";

export type AlignEdge = "left" | "centre" | "right" | "top" | "middle" | "bottom";
export type DistributeAxis = "horizontal" | "vertical";

type Placed = Readonly<{ id: string; box: Box }>;

export const DISTRIBUTE_MIN = 3;

function placedOf(document: PhotoBookDocument, ids: readonly string[]): Placed[] {
  const pageWidth = pageSizeOf(document).w;
  return ids.flatMap(id => {
    const found = findItem(document, id);
    if (found === null) return [];
    const { x, y, w, h } = found.item;
    return [{ id, box: toSpread({ x, y, w, h }, sideOfIndex(found.pageIndex), pageWidth) }];
  });
}

function moveEach(document: PhotoBookDocument, moves: ReadonlyArray<Readonly<{ id: string; dx: number; dy: number }>>) {
  return moves.reduce((current, move) => moveItems(current, [move.id], move.dx, move.dy), document);
}

function targetOf(edge: AlignEdge, boxes: readonly Box[]): number {
  const left = Math.min(...boxes.map(box => box.x));
  const right = Math.max(...boxes.map(box => box.x + box.w));
  const top = Math.min(...boxes.map(box => box.y));
  const bottom = Math.max(...boxes.map(box => box.y + box.h));
  switch (edge) {
    case "left":
      return left;
    case "centre":
      return (left + right) / 2;
    case "right":
      return right;
    case "top":
      return top;
    case "middle":
      return (top + bottom) / 2;
    case "bottom":
      return bottom;
  }
}

function shiftTo(edge: AlignEdge, box: Box, target: number): Readonly<{ dx: number; dy: number }> {
  switch (edge) {
    case "left":
      return { dx: target - box.x, dy: 0 };
    case "centre":
      return { dx: target - (box.x + box.w / 2), dy: 0 };
    case "right":
      return { dx: target - (box.x + box.w), dy: 0 };
    case "top":
      return { dx: 0, dy: target - box.y };
    case "middle":
      return { dx: 0, dy: target - (box.y + box.h / 2) };
    case "bottom":
      return { dx: 0, dy: target - (box.y + box.h) };
  }
}

export function alignItems(document: PhotoBookDocument, ids: readonly string[], edge: AlignEdge): PhotoBookDocument {
  const placed = placedOf(document, ids);
  if (placed.length < 2) return document;
  const target = targetOf(
    edge,
    placed.map(entry => entry.box)
  );
  return moveEach(
    document,
    placed.map(entry => ({ id: entry.id, ...shiftTo(edge, entry.box, target) }))
  );
}

export function distributeItems(
  document: PhotoBookDocument,
  ids: readonly string[],
  axis: DistributeAxis
): PhotoBookDocument {
  const placed = placedOf(document, ids);
  if (placed.length < DISTRIBUTE_MIN) return document;
  const start = (box: Box) => (axis === "horizontal" ? box.x : box.y);
  const extent = (box: Box) => (axis === "horizontal" ? box.w : box.h);
  const ordered = [...placed].sort((a, b) => start(a.box) - start(b.box));
  const first = ordered[0];
  const last = ordered.at(-1);
  if (first === undefined || last === undefined) return document;
  const span = start(last.box) + extent(last.box) - start(first.box);
  const used = ordered.reduce((sum, entry) => sum + extent(entry.box), 0);
  const space = (span - used) / (ordered.length - 1);
  let cursor = start(first.box);
  const moves = ordered.map(entry => {
    const delta = cursor - start(entry.box);
    cursor += extent(entry.box) + space;
    return axis === "horizontal" ? { id: entry.id, dx: delta, dy: 0 } : { id: entry.id, dx: 0, dy: delta };
  });
  return moveEach(document, moves);
}
