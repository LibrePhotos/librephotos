import { chunk } from "../../util/helpers";
import type { GridRows } from "./hooks/useVirtualizedGrid";
import { isPersonCell } from "./hooks/useVirtualizedGrid";

export const TILE_FACES = 4;
const FACE_GAP = 4;
const GROUP_BORDER = 1;
const HEADER_LINE = 32;
const HEADER_GAP = 8;
const CAPTION_LINE = 24;
const CAPTION_ACTIONS_LINE = 26;
const CAPTION_GAP = 8;
const CAPTION_MIN_WIDTH = 100;
const MIN_FACE = 48;
const MAX_FACE = 128;
const SCROLLBAR_ROOM = 16;
const PHONE_WIDTH = 576;

type Spacing = Readonly<{ smallestFace: number; padding: number; headerPadding: number; groupGap: number }>;
const DESKTOP_SPACING: Spacing = { smallestFace: 104, padding: 12, headerPadding: 12, groupGap: 16 };
const PHONE_SPACING: Spacing = { smallestFace: 80, padding: 4, headerPadding: 8, groupGap: 8 };

export type FaceGridLayout = Readonly<{
  width: number;
  columns: number;
  faceSize: number;
  tileFaceSize: number;
  tileMinCells: number;
  padding: number;
  headerPadding: number;
  groupGap: number;
}>;

export const layoutWidthOf = (gridWidth: number): number =>
  gridWidth < PHONE_WIDTH ? gridWidth : gridWidth - SCROLLBAR_ROOM;

const clampFace = (size: number): number => Math.max(MIN_FACE, Math.min(MAX_FACE, Math.floor(size)));

const groupChrome = (padding: number): number => 2 * (GROUP_BORDER + padding);

export function faceGridLayout(width: number): FaceGridLayout {
  const spacing = width < PHONE_WIDTH ? PHONE_SPACING : DESKTOP_SPACING;
  const inner = width - groupChrome(spacing.padding);
  const columns = Math.max(1, Math.floor((inner + FACE_GAP) / (spacing.smallestFace + FACE_GAP)));
  const faceSize = clampFace((inner - (columns - 1) * FACE_GAP) / columns);
  const twoPairsFit = ((width - spacing.groupGap) / 2 - groupChrome(spacing.padding) - FACE_GAP) / 2;
  const tileFaceSize = Math.min(faceSize, clampFace(twoPairsFit));
  return {
    width,
    columns,
    faceSize,
    tileFaceSize,
    tileMinCells: tileFaceSize >= CAPTION_MIN_WIDTH ? 1 : 2,
    padding: spacing.padding,
    headerPadding: spacing.headerPadding,
    groupGap: spacing.groupGap,
  };
}

export const isFoldable = (group: { faces: readonly unknown[] }): boolean => group.faces.length > TILE_FACES;

export const tileCells = (layout: FaceGridLayout, faceCount: number): number =>
  Math.max(Math.min(faceCount, TILE_FACES), layout.tileMinCells);

export function tileWidth(layout: FaceGridLayout, faceCount: number): number {
  const cells = tileCells(layout, faceCount);
  return cells * layout.tileFaceSize + (cells - 1) * FACE_GAP + groupChrome(layout.padding);
}

export const tileHeight = (layout: FaceGridLayout): number =>
  2 * GROUP_BORDER +
  layout.headerPadding +
  CAPTION_LINE +
  CAPTION_ACTIONS_LINE +
  CAPTION_GAP +
  layout.tileFaceSize +
  layout.padding;

export type FaceRowKind = "tiles" | "header" | "faces" | "lastFaces";

type Group = { id: number; faces: readonly unknown[] };

export function buildFaceGridRows<Person extends Group>(
  groups: readonly Person[],
  layout: FaceGridLayout,
  collapsed: ReadonlySet<number>
): Array<Array<Person | Person["faces"][number]>> {
  const rows: Array<Array<Person | Person["faces"][number]>> = [];
  let tiles: Array<Person | Person["faces"][number]> = [];
  let used = 0;
  const flushTiles = () => {
    if (tiles.length > 0) rows.push(tiles);
    tiles = [];
    used = 0;
  };

  for (const group of groups) {
    if (isFoldable(group) && !collapsed.has(group.id)) {
      flushTiles();
      rows.push([group], ...chunk(group.faces, layout.columns));
      continue;
    }
    const width = tileWidth(layout, group.faces.length);
    if (used > 0 && used + layout.groupGap + width > layout.width) flushTiles();
    used += (used > 0 ? layout.groupGap : 0) + width;
    tiles.push(group, ...group.faces.slice(0, TILE_FACES));
  }
  flushTiles();
  return rows;
}

const isFaceRow = (row: GridRows[number] | undefined): boolean => {
  const first = row?.[0];
  return first !== undefined && !isPersonCell(first);
};

export function faceRowKinds(rows: GridRows): FaceRowKind[] {
  return rows.map((row, index): FaceRowKind => {
    const first = row[0];
    const nextIsFaces = isFaceRow(rows[index + 1]);
    if (first === undefined || !isPersonCell(first)) return nextIsFaces ? "faces" : "lastFaces";
    return row.length === 1 && nextIsFaces ? "header" : "tiles";
  });
}

function faceRowHeight(kind: FaceRowKind, layout: FaceGridLayout): number {
  switch (kind) {
    case "tiles":
      return tileHeight(layout) + layout.groupGap;
    case "header":
      return GROUP_BORDER + layout.headerPadding + HEADER_LINE + HEADER_GAP;
    case "faces":
      return layout.faceSize + FACE_GAP;
    case "lastFaces":
      return layout.faceSize + layout.padding + GROUP_BORDER + layout.groupGap;
  }
}

export function faceRowHeights(rows: GridRows, layout: FaceGridLayout): number[] {
  return faceRowKinds(rows).map(kind => faceRowHeight(kind, layout));
}
