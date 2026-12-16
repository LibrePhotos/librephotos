import { groupKey, type GroupBy } from "@/features/timeline/density";
import type { GridItem } from "@/components/PhotoTile";
import { justifyRows, rowAtHeight, rowWidth, targetRowHeight, type JustifiedRow } from "./justify";

export const SHARED_LINE_GAP = 12;
const SHARED_DAY_MIN_WIDTH = 128;

export type TimelineItem = GridItem & { day: string };

export type DaySegment = { day: string; items: TimelineItem[]; photos: JustifiedRow<TimelineItem>; width: number };

export type ListRow =
  | { kind: "header"; day: string; key: string; items: TimelineItem[] }
  | { kind: "row"; key: string; items: TimelineItem[]; photos: JustifiedRow<TimelineItem> }
  | { kind: "packed"; key: string; items: TimelineItem[]; segments: DaySegment[] };

type DayGroup = { day: string; items: TimelineItem[] };
export type RowLayout = { width: number; scale?: number; groupBy?: GroupBy };

function groupByDay(items: readonly TimelineItem[], groupBy: GroupBy): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const item of items) {
    const day = groupKey(item.day, groupBy);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(item);
    else groups.push({ day, items: [item] });
  }
  return groups;
}

function shortDay(group: DayGroup, width: number, height: number): DaySegment | null {
  if (group.items.length > width) return null;
  const photos = rowAtHeight(group.items, height);
  const needed = rowWidth(photos);
  if (needed > width) return null;
  return { ...group, photos, width: Math.max(needed, SHARED_DAY_MIN_WIDTH) };
}

export function toRows(items: readonly TimelineItem[], { width, scale = 1, groupBy = "day" }: RowLayout): ListRow[] {
  if (width <= 0) return [];
  const height = targetRowHeight(width, scale);
  const rows: ListRow[] = [];
  let line: DaySegment[] = [];
  let used = 0;

  const pushGroup = (group: DayGroup) => {
    rows.push({ kind: "header", day: group.day, key: `h-${group.day}`, items: group.items });
    for (const photos of justifyRows(group.items, width, scale)) {
      const rowItems = photos.tiles.map((tile) => tile.item);
      rows.push({ kind: "row", key: `row-${rowItems[0].key}`, items: rowItems, photos });
    }
  };
  const closeLine = () => {
    if (line.length === 1) pushGroup(line[0]);
    else if (line.length > 1) {
      rows.push({ kind: "packed", key: `p-${line[0].day}`, items: line.flatMap((segment) => segment.items), segments: line });
    }
    line = [];
    used = 0;
  };

  for (const group of groupByDay(items, groupBy)) {
    const segment = groupBy === "day" ? shortDay(group, width, height) : null;
    if (segment === null) {
      closeLine();
      pushGroup(group);
      continue;
    }
    if (line.length > 0 && used + SHARED_LINE_GAP + segment.width > width) closeLine();
    used += (line.length > 0 ? SHARED_LINE_GAP : 0) + segment.width;
    line.push(segment);
  }
  closeLine();
  return rows;
}

export function rowHasDay(row: ListRow, day: string): boolean {
  if (row.kind === "header") return row.day === day;
  return row.kind === "packed" && row.segments.some((segment) => segment.day === day);
}

export function rowIndexOfItem(rows: readonly ListRow[], itemKey: string): number {
  return rows.findIndex((row) =>
    row.kind === "header" ? row.items[0].key === itemKey : row.items.some((item) => item.key === itemKey)
  );
}
