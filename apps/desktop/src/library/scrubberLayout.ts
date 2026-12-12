import { formatDate } from "../lib/format";

export const THUMB_HEIGHT = 36;
const MIN_MARKER_GAP = 20;
const DAY_MS = 86_400_000;

export type ScrubPoint = { label: string; targetY: number; year: number | null; month: number | null };
export type Placed = ScrubPoint & { y: number };
export type Marker = { label: string; y: number; targetY: number };

const MONTH: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", timeZone: "UTC" };

export function pointOfDay(label: string, targetY: number, day: number | null): ScrubPoint {
  if (day === null) return { label, targetY, year: null, month: null };
  const d = new Date(day * DAY_MS);
  return { label, targetY, year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 };
}

export function scrollToY(scroll: number, height: number, scrollRange: number): number {
  return scrollRange > 0 ? Math.min(Math.max(0, (scroll * height) / scrollRange), height) : 0;
}

export function yToScroll(y: number, height: number, scrollRange: number): number {
  return height > 0 ? (y * scrollRange) / height : 0;
}

export function placePoints(points: readonly ScrubPoint[], height: number, scrollRange: number): Placed[] {
  return points.map(p => ({ ...p, y: scrollToY(p.targetY, height, scrollRange) })).sort((a, b) => a.targetY - b.targetY);
}

function monthLabel(p: Placed): string | null {
  if (p.year === null || p.month === null) return null;
  return formatDate(new Date(Date.UTC(p.year, p.month - 1, 1)), MONTH);
}

function unitLabel(p: Placed, unit: "years" | "months" | "labels"): string {
  if (unit === "years" && p.year !== null) return String(p.year);
  if (unit === "months") return monthLabel(p) ?? p.label;
  return p.label;
}

function markersBy(placed: readonly Placed[], unit: "years" | "months" | "labels"): { markers: Marker[]; distinct: number } {
  const markers: Marker[] = [];
  let current: string | null = null;
  let distinct = 0;
  for (const p of placed) {
    const label = unitLabel(p, unit);
    if (unit !== "labels" && label === current) continue;
    current = label;
    distinct += 1;
    const last = markers.at(-1);
    if (last === undefined || p.y - last.y > MIN_MARKER_GAP) markers.push({ label, y: p.y, targetY: p.targetY });
  }
  return { markers, distinct };
}

export function markersFor(placed: readonly Placed[]): Marker[] {
  if (placed.length < 10) return markersBy(placed, "labels").markers;
  const years = markersBy(placed, "years");
  if (years.distinct >= 10) return years.markers;
  const months = markersBy(placed, "months");
  if (months.distinct >= 2) return months.markers;
  return markersBy(placed, "labels").markers;
}

export function labelAt(placed: readonly Placed[], y: number): string {
  let lo = 0;
  let hi = placed.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    const p = placed[mid];
    if (p !== undefined && p.y <= y) lo = mid + 1;
    else hi = mid;
  }
  return placed[lo - 1]?.label ?? placed[0]?.label ?? "";
}

export function thumbTop(currentY: number, height: number): number {
  return Math.min(Math.max(currentY - THUMB_HEIGHT / 2, 0), Math.max(0, height - THUMB_HEIGHT));
}
