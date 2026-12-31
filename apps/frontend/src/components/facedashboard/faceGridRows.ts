import type { CompletePersonFace } from "../../api_client/faces/types";
import { chunk } from "../../util/helpers";
import type { GridRows } from "./hooks/useVirtualizedGrid";
import { isPersonCell } from "./hooks/useVirtualizedGrid";

export const TILE_FACES = 4;
const FACE_GAP = 4;
const GROUP_BORDER = 1;
const HEADER_LINE = 32;
const HEADER_GAP = 8;
const MIN_CARD_FACES = 2;
const MIN_SHARED_CARD_FACES = 3;
const MIN_FACE = 48;
const MAX_FACE = 128;
const SCROLLBAR_ROOM = 16;
const PHONE_WIDTH = 576;

type SharedHeader = Readonly<{ line: number; nameLines: number }>;
type Spacing = Readonly<{ smallestFace: number; padding: number; groupGap: number; sharedHeader: SharedHeader }>;
const DESKTOP_SPACING: Spacing = {
  smallestFace: 104,
  padding: 12,
  groupGap: 16,
  sharedHeader: { line: 36, nameLines: 1 },
};
const PHONE_SPACING: Spacing = {
  smallestFace: 80,
  padding: 8,
  groupGap: 12,
  sharedHeader: { line: 52, nameLines: 2 },
};

export type FaceGridLayout = Readonly<{
  width: number;
  columns: number;
  faceSize: number;
  cardFaceSize: number;
  padding: number;
  groupGap: number;
  sharedHeader: SharedHeader;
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
  const twoCardsFit = ((width - spacing.groupGap) / 2 - groupChrome(spacing.padding) - FACE_GAP) / 2;
  return {
    width,
    columns,
    faceSize,
    cardFaceSize: Math.min(faceSize, clampFace(twoCardsFit)),
    padding: spacing.padding,
    groupGap: spacing.groupGap,
    sharedHeader: spacing.sharedHeader,
  };
}

export const isFoldable = (group: { faces: readonly unknown[] }): boolean => group.faces.length > TILE_FACES;

function shownFaces(group: { faces: readonly unknown[] }, folded: boolean): number {
  const count = group.faces.length;
  return folded || !isFoldable(group) ? Math.min(count, TILE_FACES) : count;
}

const isCard = (layout: FaceGridLayout, shown: number): boolean => shown <= layout.columns;

export function cardWidth(layout: FaceGridLayout, faceCount: number): number {
  const cells = Math.min(Math.max(faceCount, MIN_CARD_FACES), layout.columns);
  return cells * layout.cardFaceSize + (cells - 1) * FACE_GAP + groupChrome(layout.padding);
}

export function cardWidths(layout: FaceGridLayout, faceCounts: readonly number[]): number[] {
  const natural = faceCounts.map(count => Math.min(cardWidth(layout, count), layout.width));
  const used = natural.reduce((sum, width) => sum + width, 0) + (natural.length - 1) * layout.groupGap;
  const leftover = layout.width - used;
  const pitch = layout.cardFaceSize + FACE_GAP;
  const limit = layout.columns <= TILE_FACES ? layout.width : natural.length * pitch;
  if (leftover <= 0 || leftover > limit) return natural;
  const share = Math.floor(leftover / natural.length);
  const rest = leftover - share * natural.length;
  return natural.map((width, index) => width + share + (index === natural.length - 1 ? rest : 0));
}

type Titled = Readonly<{ sharedName?: unknown }>;

const headerLine = (layout: FaceGridLayout, group: Titled): number =>
  group.sharedName === undefined ? HEADER_LINE : layout.sharedHeader.line;

export const cardHeight = (layout: FaceGridLayout, groups: readonly Titled[]): number =>
  2 * GROUP_BORDER +
  layout.padding +
  Math.max(...groups.map(group => headerLine(layout, group))) +
  HEADER_GAP +
  layout.cardFaceSize +
  layout.padding;

export const headerRowHeight = (layout: FaceGridLayout, group: Titled): number =>
  GROUP_BORDER + layout.padding + headerLine(layout, group) + HEADER_GAP;

export type FaceRowKind = "tiles" | "header" | "faces" | "lastFaces";

type Group = { id: number; faces: readonly unknown[]; sharedName?: unknown };

export const cardFaces = (group: Pick<Group, "sharedName">, shown: number): number =>
  group.sharedName === undefined ? shown : Math.max(shown, MIN_SHARED_CARD_FACES);

export function buildFaceGridRows<Person extends Group>(
  groups: readonly Person[],
  layout: FaceGridLayout,
  collapsed: ReadonlySet<number>
): Array<Array<Person | Person["faces"][number]>> {
  const rows: Array<Array<Person | Person["faces"][number]>> = [];
  let cards: Array<Person | Person["faces"][number]> = [];
  let used = 0;
  const flushCards = () => {
    if (cards.length > 0) rows.push(cards);
    cards = [];
    used = 0;
  };

  for (const group of groups) {
    const shown = shownFaces(group, collapsed.has(group.id));
    if (!isCard(layout, shown)) {
      flushCards();
      rows.push([group], ...chunk(group.faces, layout.columns));
      continue;
    }
    const width = cardWidth(layout, cardFaces(group, shown));
    if (used > 0 && used + layout.groupGap + width > layout.width) flushCards();
    used += (used > 0 ? layout.groupGap : 0) + width;
    cards.push(group, ...group.faces.slice(0, shown));
  }
  flushCards();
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

function faceRowHeight(kind: FaceRowKind, row: GridRows[number], layout: FaceGridLayout): number {
  const groups = row.filter(isPersonCell);
  switch (kind) {
    case "tiles":
      return cardHeight(layout, groups) + layout.groupGap;
    case "header":
      return headerRowHeight(layout, groups[0] ?? {});
    case "faces":
      return layout.faceSize + FACE_GAP;
    case "lastFaces":
      return layout.faceSize + layout.padding + GROUP_BORDER + layout.groupGap;
  }
}

export function faceRowHeights(rows: GridRows, layout: FaceGridLayout): number[] {
  return faceRowKinds(rows).map((kind, index) => faceRowHeight(kind, rows[index] ?? [], layout));
}

export type PinnableGroup = Readonly<{ group: CompletePersonFace; top: number; bottom: number }>;

export function pinnableGroups(
  rows: GridRows,
  kinds: readonly FaceRowKind[],
  heights: readonly number[],
  layout: FaceGridLayout
): PinnableGroup[] {
  const spans: PinnableGroup[] = [];
  let top = 0;
  let open: { group: CompletePersonFace; top: number } | null = null;
  kinds.forEach((kind, index) => {
    const first = rows[index]?.[0];
    if (kind === "header" && first && isPersonCell(first)) open = { group: first, top };
    const height = heights[index] ?? 0;
    if (kind === "lastFaces" && open) {
      spans.push({ group: open.group, top: open.top, bottom: top + height - layout.groupGap });
      open = null;
    }
    top += height;
  });
  return spans;
}

type PinnedHeader = Readonly<{ group: CompletePersonFace; offset: number }>;

export function pinnedAt(
  spans: readonly PinnableGroup[],
  scrollTop: number,
  layout: FaceGridLayout
): PinnedHeader | null {
  const span = spans.find(candidate => candidate.top < scrollTop && scrollTop < candidate.bottom);
  if (!span) return null;
  const height = headerRowHeight(layout, span.group);
  return { group: span.group, offset: Math.min(0, span.bottom - scrollTop - height) };
}
