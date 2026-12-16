import { sql, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../types";
import { LIBRARY_ASSET_COLUMNS, libraryScope, VISIBLE_SQL, type LibraryAssetRow, type LibraryScope } from "./library";

export const LIBRARY_MEMORY_WINDOW_DAYS = 3;
export const LIBRARY_MEMORY_ITEMS = 30;
export const MAX_LIBRARY_MEMORY_ITEMS = 200;

export type LibraryMemoryType = "years_ago" | "month_years_ago";

export type LibraryMemory = {
  id: string;
  type: LibraryMemoryType;
  yearsAgo: number;
  year: number;
  date: string;
  startDate: string;
  endDate: string;
  count: number;
  cover: LibraryAssetRow;
  items: LibraryAssetRow[];
};

export type MemoryWindow = { yearsAgo: number; anchor: string; start: string; end: string };

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

function isoDay(year: number, month: number, day: number): string {
  const d = new Date(Date.UTC(year, month - 1, day));
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

function anniversary(year: number, month: number, day: number): { y: number; m: number; d: number } {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { y: year, m: month, d: Math.min(day, daysInMonth) };
}

export function dayWindows(today: Date, firstYear: number, windowDays: number): MemoryWindow[] {
  const out: MemoryWindow[] = [];
  for (let year = today.getFullYear() - 1; year >= firstYear - 1; year--) {
    const a = anniversary(year, today.getMonth() + 1, today.getDate());
    out.push({
      yearsAgo: today.getFullYear() - year,
      anchor: isoDay(a.y, a.m, a.d),
      start: isoDay(a.y, a.m, a.d - windowDays),
      end: isoDay(a.y, a.m, a.d + windowDays),
    });
  }
  return out;
}

export function monthWindows(today: Date, firstYear: number): MemoryWindow[] {
  const out: MemoryWindow[] = [];
  const month = today.getMonth() + 1;
  for (let year = today.getFullYear() - 1; year >= firstYear - 1; year--) {
    const start = isoDay(year, month, 1);
    out.push({ yearsAgo: today.getFullYear() - year, anchor: start, start, end: isoDay(year, month + 1, 0) });
  }
  return out;
}

const dayDistance = (a: string, b: string) => Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`));

export function representativeDay(days: readonly string[], anchor: string): string {
  let best = days[0] ?? anchor;
  for (const day of days) {
    const d = dayDistance(day, anchor);
    const b = dayDistance(best, anchor);
    if (d < b || (d === b && day < best)) best = day;
  }
  return best;
}

function candidates(scope: LibraryScope): SQL {
  return sql`la.taken_at IS NOT NULL AND la.bucket_day IS NOT NULL AND la.created_at IS NOT NULL AND ${VISIBLE_SQL} AND la.archived = 0 AND la.screenshot IS NOT 1 AND la.id NOT IN (SELECT asset_id FROM local_document) AND ${libraryScope(scope)}`;
}

async function firstYear(db: AppDatabase, scope: LibraryScope): Promise<number | null> {
  const row = await db.get<{ day: string } | undefined>(
    sql`SELECT la.bucket_day AS day FROM local_asset la WHERE ${candidates(scope)} ORDER BY la.bucket_day LIMIT 1`
  );
  const year = row ? Number.parseInt(row.day, 10) : Number.NaN;
  return Number.isFinite(year) ? year : null;
}

export function libraryMemoryCountsSql(windows: readonly MemoryWindow[], scope: LibraryScope): SQL {
  return sql.join(
    windows.map(
      (w, i) => sql`SELECT ${i} AS w, la.bucket_day AS day, COUNT(*) AS n FROM local_asset la
                    WHERE la.bucket_day BETWEEN ${w.start} AND ${w.end} AND ${candidates(scope)}
                    GROUP BY la.bucket_day`
    ),
    sql` UNION ALL `
  );
}

export function libraryMemoryCoverSql(w: MemoryWindow, scope: LibraryScope): SQL {
  return sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_asset la
             WHERE la.bucket_day BETWEEN ${w.start} AND ${w.end} AND ${candidates(scope)}
             ORDER BY (la.type = 'video'), COALESCE(la.rating, 0) DESC, la.created_at, la.id
             LIMIT 1`;
}

export function libraryMemoryItemsSql(w: MemoryWindow, scope: LibraryScope, size: number): SQL {
  return sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_asset la
             WHERE la.bucket_day BETWEEN ${w.start} AND ${w.end} AND ${candidates(scope)}
             ORDER BY la.created_at, la.id
             LIMIT ${size}`;
}

async function memoriesIn(
  db: AppDatabase,
  windows: readonly MemoryWindow[],
  type: LibraryMemoryType,
  size: number,
  scope: LibraryScope
): Promise<LibraryMemory[]> {
  if (windows.length === 0) return [];
  const counts = await db.all<{ w: number; day: string; n: number }>(libraryMemoryCountsSql(windows, scope));
  const out: LibraryMemory[] = [];
  for (const [i, w] of windows.entries()) {
    const inWindow = counts.filter((c) => c.w === i && c.n > 0);
    const days = inWindow.map((c) => c.day).sort();
    if (days.length === 0) continue;
    const cover = await db.get<LibraryAssetRow | undefined>(libraryMemoryCoverSql(w, scope));
    if (cover === undefined) continue;
    const items = await db.all<LibraryAssetRow>(libraryMemoryItemsSql(w, scope, size));
    const year = Number(w.anchor.slice(0, 4));
    out.push({
      id: `${type}-${year}`,
      type,
      yearsAgo: w.yearsAgo,
      year,
      date: type === "years_ago" ? representativeDay(days, w.anchor) : w.anchor,
      startDate: days[0] ?? w.start,
      endDate: days[days.length - 1] ?? w.end,
      count: inWindow.reduce((n, c) => n + c.n, 0),
      cover,
      items,
    });
  }
  return out;
}

const MAX_MEMORY_YEARS = 150;

export type LibraryMemoriesOptions = LibraryScope & { today?: Date; windowDays?: number; size?: number; fallback?: boolean };

export async function libraryMemories(db: AppDatabase, opts: LibraryMemoriesOptions = {}): Promise<LibraryMemory[]> {
  const today = opts.today ?? new Date();
  const size = Math.min(MAX_LIBRARY_MEMORY_ITEMS, Math.max(1, opts.size ?? LIBRARY_MEMORY_ITEMS));
  const scope: LibraryScope = { rootId: opts.rootId ?? null };
  const oldest = await firstYear(db, scope);
  if (oldest === null) return [];
  const first = Math.max(oldest, today.getFullYear() - MAX_MEMORY_YEARS);
  const days = await memoriesIn(db, dayWindows(today, first, opts.windowDays ?? LIBRARY_MEMORY_WINDOW_DAYS), "years_ago", size, scope);
  if (days.length > 0 || opts.fallback === false) return days;
  return memoriesIn(db, monthWindows(today, first), "month_years_ago", size, scope);
}
