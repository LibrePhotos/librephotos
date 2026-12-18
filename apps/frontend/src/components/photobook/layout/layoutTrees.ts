import type { Box } from "./sizes";

export type Tree = Readonly<{
  split: "row" | "col";
  parts: readonly Readonly<{ weight: number; tree: Tree | null }>[];
}>;

const part = (weight: number, tree: Tree | null = null) => ({ weight, tree });
export const row = (...parts: Array<number | readonly [number, Tree]>): Tree => ({
  split: "row",
  parts: parts.map(entry => (typeof entry === "number" ? part(entry) : part(entry[0], entry[1]))),
});
export const col = (...parts: Array<number | readonly [number, Tree]>): Tree => ({
  split: "col",
  parts: parts.map(entry => (typeof entry === "number" ? part(entry) : part(entry[0], entry[1]))),
});

export function framesOf(tree: Tree, box: Box, gap: number): Box[] {
  const total = tree.parts.reduce((sum, entry) => sum + entry.weight, 0);
  const length = tree.split === "row" ? box.w : box.h;
  const free = Math.max(0, length - gap * (tree.parts.length - 1));
  const frames: Box[] = [];
  let offset = 0;
  for (const entry of tree.parts) {
    const size = (free * entry.weight) / total;
    const cell =
      tree.split === "row"
        ? { x: box.x + offset, y: box.y, w: size, h: box.h }
        : { x: box.x, y: box.y + offset, w: box.w, h: size };
    if (entry.tree === null) frames.push(cell);
    else frames.push(...framesOf(entry.tree, cell, gap));
    offset += size + gap;
  }
  return frames;
}

export type LayoutTemplate = Readonly<{ id: string; tree: Tree | "bleed" | "caption" }>;

export const TEMPLATES: Readonly<Record<number, readonly LayoutTemplate[]>> = {
  1: [
    { id: "full-bleed", tree: "bleed" },
    { id: "margin", tree: row(1) },
    { id: "caption", tree: "caption" },
  ],
  2: [
    { id: "side-by-side", tree: row(1, 1) },
    { id: "stacked", tree: col(1, 1) },
    { id: "big-small", tree: row(2, 1) },
  ],
  3: [
    { id: "big-left", tree: row(2, [1, col(1, 1)]) },
    { id: "big-top", tree: col(2, [1, row(1, 1)]) },
    { id: "row-3", tree: row(1, 1, 1) },
    { id: "column-3", tree: col(1, 1, 1) },
  ],
  4: [
    { id: "grid-2x2", tree: col([1, row(1, 1)], [1, row(1, 1)]) },
    { id: "big-left", tree: row(2, [1, col(1, 1, 1)]) },
    { id: "big-top", tree: col(2, [1, row(1, 1, 1)]) },
    { id: "row-4", tree: row(1, 1, 1, 1) },
  ],
  5: [
    { id: "two-over-three", tree: col([1, row(1, 1)], [1, row(1, 1, 1)]) },
    { id: "big-left", tree: row(1, [1, col([1, row(1, 1)], [1, row(1, 1)])]) },
    { id: "big-top", tree: col(3, [2, row(1, 1, 1, 1)]) },
    { id: "big-centre", tree: row([1, col(1, 1)], 2, [1, col(1, 1)]) },
  ],
  6: [
    { id: "grid-3x2", tree: col([1, row(1, 1, 1)], [1, row(1, 1, 1)]) },
    { id: "grid-2x3", tree: col([1, row(1, 1)], [1, row(1, 1)], [1, row(1, 1)]) },
    { id: "big-corner", tree: col([2, row(2, [1, col(1, 1)])], [1, row(1, 1, 1)]) },
  ],
};

export const CAPTION_SHARE = 0.16;
