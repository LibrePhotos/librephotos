import { formatLocale } from "../i18n";
import { formatDate } from "../lib/format";

const MONTH: Intl.DateTimeFormatOptions = { month: "long", year: "numeric", timeZone: "UTC" };
const DAY: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeZone: "UTC" };
const DAY_THIS_YEAR: Intl.DateTimeFormatOptions = { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" };
const DAY_OTHER_YEAR: Intl.DateTimeFormatOptions = {
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
  timeZone: "UTC",
};

const DAY_MS = 86_400_000;
const monthCache = new Map<string, string>();
const dayCache = new Map<string, string>();

export function monthLabel(wallMs: number): string {
  const d = new Date(wallMs);
  const key = `${formatLocale()}|${d.getUTCFullYear() * 12 + d.getUTCMonth()}`;
  let label = monthCache.get(key);
  if (label === undefined) {
    label = formatDate(d, MONTH);
    monthCache.set(key, label);
  }
  return label;
}

export function dayLabel(wallMs: number): string {
  return formatDate(new Date(wallMs), DAY);
}

export function dayKey(wallMs: number): number {
  return Math.floor(wallMs / DAY_MS);
}

export function groupDayLabel(key: number): string {
  const cacheKey = `${formatLocale()}|${key}`;
  let label = dayCache.get(cacheKey);
  if (label === undefined) {
    const d = new Date(key * DAY_MS);
    label = formatDate(d, d.getUTCFullYear() === new Date().getFullYear() ? DAY_THIS_YEAR : DAY_OTHER_YEAR);
    dayCache.set(cacheKey, label);
  }
  return label;
}

export function dayKeyOfIso(iso: string | null): number | null {
  if (!iso) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return null;
  return dayKey(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}
