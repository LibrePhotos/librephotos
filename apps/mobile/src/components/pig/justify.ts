export const GRID_GAP = 2;
export const FALLBACK_ASPECT = 1;

const MIN_ASPECT = 0.4;
const MAX_ASPECT = 4;

export type JustifiedTile<T> = { item: T; width: number };
export type JustifiedRow<T> = { tiles: JustifiedTile<T>[]; height: number };

export function tileAspect(aspectRatio: number | null | undefined): number {
  if (!aspectRatio || !Number.isFinite(aspectRatio) || aspectRatio < 0) return FALLBACK_ASPECT;
  return Math.min(MAX_ASPECT, Math.max(MIN_ASPECT, aspectRatio));
}

export function minRowAspect(width: number, scale = 1): number {
  if (width <= 480) return 2.8 * scale;
  if (width <= 800) return 4 * scale;
  if (width <= 1280) return 5.9 * scale;
  return 6.2 * scale;
}

export function targetRowHeight(width: number, scale = 1): number {
  return Math.round(width / minRowAspect(width, scale));
}

type WithAspect = { aspectRatio: number | null };

export function rowAtHeight<T extends WithAspect>(items: readonly T[], height: number, fillWidth?: number): JustifiedRow<T> {
  let right = 0;
  const tiles = items.map((item, i) => {
    const left = Math.round(right);
    right += height * tileAspect(item.aspectRatio);
    const edge = fillWidth !== undefined && i === items.length - 1 ? fillWidth : Math.round(right);
    right += GRID_GAP;
    return { item, width: Math.max(edge - left, 1) };
  });
  return { tiles, height: Math.round(height) };
}

export function rowWidth<T>(row: JustifiedRow<T>): number {
  return row.tiles.reduce((sum, tile) => sum + tile.width, 0) + GRID_GAP * Math.max(row.tiles.length - 1, 0);
}

export function justifyRows<T extends WithAspect>(items: readonly T[], width: number, scale = 1): JustifiedRow<T>[] {
  if (width <= 0) return [];
  const minAspect = minRowAspect(width, scale);
  const rows: JustifiedRow<T>[] = [];
  let row: T[] = [];
  let aspect = 0;
  for (const item of items) {
    row.push(item);
    aspect += tileAspect(item.aspectRatio);
    if (aspect < minAspect) continue;
    rows.push(rowAtHeight(row, (width - GRID_GAP * (row.length - 1)) / aspect, width));
    row = [];
    aspect = 0;
  }
  if (row.length > 0) {
    const roomPerAspect = (width - GRID_GAP * (row.length - 1)) / aspect;
    rows.push(rowAtHeight(row, Math.min(targetRowHeight(width, scale), roomPerAspect)));
  }
  return rows;
}
