import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import type { AppDatabase } from "../types";
import { libraryScope, LIBRARY_ASSET_COLUMNS, LIBRARY_DAY_SQL, type LibraryAssetRow, type LibraryScope } from "./library";
import { isFavoriteSql } from "./local-edits";

export const foldWord = (text: string): string => text.normalize("NFD").replace(/\p{M}+/gu, "").toLowerCase();

export function queryWords(query: string): string[] {
  return query
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 0)
    .map((w) => w.toLowerCase());
}

export function ftsQuery(query: string): string | null {
  const words = queryWords(query);
  return words.length === 0 ? null : words.map((w) => `"${w.replace(/"/g, '""')}"*`).join(" ");
}

export const LOCAL_SEARCH_FILE_TYPES = ["image", "video", "raw"] as const;
export type LocalSearchFileType = (typeof LOCAL_SEARCH_FILE_TYPES)[number];

export const LOCAL_SEARCH_ORDERS = ["relevance", "newest", "oldest"] as const;
export type LocalSearchOrder = (typeof LOCAL_SEARCH_ORDERS)[number];

export type LocalSearchFilter = {
  rating?: "favorites" | number;
  takenAfter?: string;
  takenBefore?: string;
  camera?: string;
  fileType?: LocalSearchFileType;
  folder?: string;
};

export type LocalSearchOptions = LibraryScope & { limit?: number; filter?: LocalSearchFilter; order?: LocalSearchOrder };

const DAY_MS = 86_400_000;
const CALENDAR_DAY = /^\d{4}-\d{2}-\d{2}$/;

function dayStartMs(day: string): number | null {
  if (!CALENDAR_DAY.test(day)) return null;
  const ms = Date.parse(`${day}T00:00:00Z`);
  return Number.isFinite(ms) ? ms : null;
}

export function hasLocalSearchFilter(filter: LocalSearchFilter | undefined): boolean {
  if (!filter) return false;
  return (
    filter.rating !== undefined ||
    filter.takenAfter !== undefined ||
    filter.takenBefore !== undefined ||
    filter.camera !== undefined ||
    filter.fileType !== undefined ||
    filter.folder !== undefined
  );
}

function ratingSql(rating: LocalSearchFilter["rating"]): SQL | null {
  if (rating === undefined) return null;
  if (rating === "favorites") return sql`${isFavoriteSql(sql`la.rating`)} = 1`;
  return sql`la.rating >= ${rating}`;
}

function takenSql(filter: LocalSearchFilter): SQL[] {
  const parts: SQL[] = [];
  if (filter.takenAfter !== undefined || filter.takenBefore !== undefined) parts.push(sql`la.taken_at IS NOT NULL`);
  const after = filter.takenAfter === undefined ? null : dayStartMs(filter.takenAfter);
  const before = filter.takenBefore === undefined ? null : dayStartMs(filter.takenBefore);
  if (after !== null && filter.takenAfter !== undefined) {
    parts.push(sql`la.created_at >= ${after - DAY_MS}`, sql`${LIBRARY_DAY_SQL} >= ${filter.takenAfter}`);
  }
  if (before !== null && filter.takenBefore !== undefined) {
    parts.push(sql`la.created_at < ${before + 2 * DAY_MS}`, sql`${LIBRARY_DAY_SQL} <= ${filter.takenBefore}`);
  }
  return parts;
}

function fileTypeSql(fileType: LocalSearchFileType | undefined): SQL | null {
  switch (fileType) {
    case "image":
      return sql`COALESCE(la.type, 'image') = 'image'`;
    case "video":
      return sql`la.type = 'video'`;
    case "raw":
      return sql`la.type = 'raw'`;
    default:
      return null;
  }
}

export function localSearchFilterSql(filter: LocalSearchFilter | undefined): SQL {
  if (!filter) return sql`1 = 1`;
  const parts = [
    ratingSql(filter.rating),
    ...takenSql(filter),
    filter.camera === undefined ? null : sql`la.camera_model = ${filter.camera} COLLATE NOCASE`,
    fileTypeSql(filter.fileType),
    filter.folder === undefined ? null : sql`la.folder = ${filter.folder}`,
  ].filter((p): p is SQL => p !== null);
  return parts.length > 0 ? sql.join(parts, sql` AND `) : sql`1 = 1`;
}

export function searchLocalAssetsSql(query: string, opts: LocalSearchOptions = {}): SQL | null {
  const match = ftsQuery(query);
  const filtered = hasLocalSearchFilter(opts.filter);
  const limit = opts.limit ?? 200;
  const where = sql`${libraryScope(opts)} AND ${localSearchFilterSql(opts.filter)}`;
  const order = opts.order ?? "newest";
  if (match == null) {
    if (!filtered) return null;
    const dir = order === "oldest" ? sql`ASC` : sql`DESC`;
    return sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_asset la
        WHERE la.created_at IS NOT NULL AND ${where}
        ORDER BY la.created_at ${dir}, la.id ${dir}
        LIMIT ${limit}`;
  }
  const orderBy =
    order === "relevance"
      ? sql`bm25(local_asset_fts), la.created_at DESC, la.id DESC`
      : order === "oldest"
        ? sql`la.created_at ASC, la.id ASC`
        : sql`la.created_at DESC, la.id DESC`;
  return sql`SELECT ${LIBRARY_ASSET_COLUMNS}
      FROM local_asset_fts JOIN local_asset la ON la.rowid = local_asset_fts.rowid
      WHERE local_asset_fts MATCH ${match} AND ${where}
      ORDER BY ${orderBy}
      LIMIT ${limit}`;
}

export async function searchLocalAssets(
  db: AppDatabase,
  query: string,
  opts: LocalSearchOptions = {}
): Promise<LibraryAssetRow[]> {
  const statement = searchLocalAssetsSql(query, opts);
  return statement == null ? [] : db.all<LibraryAssetRow>(statement);
}

export type LocalSuggestionCount = { value: string; count: number };

export type LocalSearchSuggestions = {
  folders: LocalSuggestionCount[];
  files: LibraryAssetRow[];
  keywords: LocalSuggestionCount[];
  cameras: LocalSuggestionCount[];
};

export const NO_LOCAL_SUGGESTIONS: LocalSearchSuggestions = { folders: [], files: [], keywords: [], cameras: [] };

export type LocalSuggestionOptions = LibraryScope & { scan?: number; each?: number };

type SuggestionRow = LibraryAssetRow & {
  folder: string | null;
  keywords: string | null;
  camera: string | null;
  cameraModel: string | null;
};

export const suggestionWords = (text: string): string[] => queryWords(foldWord(text));

export function matchesWords(text: string, words: readonly string[]): boolean {
  if (words.length === 0) return false;
  const own = suggestionWords(text);
  return words.every((w) => {
    const folded = foldWord(w);
    return own.some((o) => o.startsWith(folded));
  });
}

function keywordList(raw: string | null): string[] {
  if (!raw) return [];
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return [];
  }
  return Array.isArray(value) ? value.filter((k): k is string => typeof k === "string" && k.trim() !== "") : [];
}

function topCounts(counts: Map<string, LocalSuggestionCount>, each: number): LocalSuggestionCount[] {
  return [...counts.values()].sort((a, b) => b.count - a.count || a.value.localeCompare(b.value)).slice(0, each);
}

function tally(counts: Map<string, LocalSuggestionCount>, value: string, key = value.toLowerCase()): void {
  const seen = counts.get(key);
  if (seen) seen.count += 1;
  else counts.set(key, { value, count: 1 });
}

export function suggestionsOf(rows: readonly SuggestionRow[], query: string, each = 3): LocalSearchSuggestions {
  const words = suggestionWords(query);
  const folders = new Map<string, LocalSuggestionCount>();
  const keywords = new Map<string, LocalSuggestionCount>();
  const cameras = new Map<string, LocalSuggestionCount>();
  const files: LibraryAssetRow[] = [];
  for (const row of rows) {
    if (row.folder && matchesWords(row.folder, words)) tally(folders, row.folder, row.folder);
    if (row.cameraModel && matchesWords(`${row.camera ?? ""} ${row.cameraModel}`, words)) tally(cameras, row.cameraModel);
    for (const keyword of keywordList(row.keywords)) if (matchesWords(keyword, words)) tally(keywords, keyword);
    if (files.length < each && row.name && matchesWords(row.name, words)) files.push(row);
  }
  return {
    folders: topCounts(folders, each),
    files,
    keywords: topCounts(keywords, each),
    cameras: topCounts(cameras, each),
  };
}

export async function localSearchSuggestions(
  db: AppDatabase,
  query: string,
  opts: LocalSuggestionOptions = {}
): Promise<LocalSearchSuggestions> {
  const match = ftsQuery(query);
  if (match == null) return NO_LOCAL_SUGGESTIONS;
  const rows = await db.all<SuggestionRow>(
    sql`SELECT ${LIBRARY_ASSET_COLUMNS}, la.folder AS folder, la.keywords AS keywords, la.camera AS camera,
        la.camera_model AS cameraModel
        FROM local_asset_fts JOIN local_asset la ON la.rowid = local_asset_fts.rowid
        WHERE local_asset_fts MATCH ${match} AND ${libraryScope(opts)}
        ORDER BY la.created_at DESC, la.id DESC
        LIMIT ${opts.scan ?? 2000}`
  );
  return suggestionsOf(rows, query, opts.each ?? 3);
}

export function localCameraValues(db: AppDatabase, opts: LibraryScope & { limit?: number } = {}): Promise<LocalSuggestionCount[]> {
  return db.all<LocalSuggestionCount>(
    sql`SELECT la.camera_model AS value, COUNT(*) AS count FROM local_asset la
        WHERE la.camera_model IS NOT NULL AND la.camera_model <> '' AND ${libraryScope(opts)}
        GROUP BY la.camera_model COLLATE NOCASE ORDER BY count DESC, value COLLATE NOCASE LIMIT ${opts.limit ?? 50}`
  );
}

export async function localSearchTerms(db: AppDatabase, assetId: string): Promise<string | null> {
  const row = await db.get<{ terms: string } | undefined>(
    sql`SELECT t.terms AS terms FROM local_asset la
        JOIN local_asset_search_terms t ON t.asset_rowid = la.rowid WHERE la.id = ${assetId}`
  );
  return row?.terms ?? null;
}

export function rebuildLocalSearchSql(): SQL[] {
  return [
    sql`DELETE FROM local_asset_fts WHERE true`,
    sql`INSERT INTO local_asset_fts(rowid, terms) SELECT asset_rowid, terms FROM local_asset_search_terms`,
  ];
}

export async function rebuildLocalSearch(db: AppDatabase): Promise<void> {
  await runBatch(db, rebuildLocalSearchSql());
}
