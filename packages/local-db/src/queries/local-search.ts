import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import type { AppDatabase } from "../types";
import { libraryScope, LIBRARY_ASSET_COLUMNS, LIBRARY_DAY_SQL, VISIBLE_SQL, type LibraryAssetRow, type LibraryScope } from "./library";
import { isFavoriteSql } from "./local-edits";
import { mapAreaSql, type LocalMapBounds } from "./map";
import { FRESH_PLACE, placeFilterSql, type LocalPlaceFilter } from "./places";
import { rowsWithWordInPictureSql } from "./texts";
import { rowsWithThingSql, showsThingSql, thingCounts, thingNames } from "./things";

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

export type LocalSearchRange = { min?: number; max?: number };

export const LOCAL_SEARCH_RANGES = ["iso", "aperture", "focal", "focal35", "shutter"] as const;
export type LocalSearchRangeKey = (typeof LOCAL_SEARCH_RANGES)[number];

export type LocalSearchFilter = {
  rating?: "favorites" | number;
  takenAfter?: string;
  takenBefore?: string;
  camera?: string;
  make?: string;
  lens?: string;
  hasLocation?: boolean;
  fileType?: LocalSearchFileType;
  extension?: string;
  folder?: string;
  place?: LocalPlaceFilter;
  area?: LocalMapBounds;
  thing?: string;
} & Partial<Record<LocalSearchRangeKey, LocalSearchRange>>;

const RANGE_COLUMNS: Record<LocalSearchRangeKey, string> = {
  iso: "la.iso",
  aperture: "la.aperture",
  focal: "la.focal_length",
  focal35: "la.focal_length_35mm",
  shutter: "la.shutter_seconds",
};

const SHUTTER_SLACK = 1e-6;

export type LocalSearchOptions = LibraryScope & { limit?: number; filter?: LocalSearchFilter; order?: LocalSearchOrder; things?: boolean; texts?: boolean };

const DAY_MS = 86_400_000;
const EXTENSION = /^[a-z0-9]{1,9}$/;

export function normalizeExtension(value: string): string | null {
  const ext = value.trim().toLowerCase().replace(/^\./, "");
  return EXTENSION.test(ext) ? ext : null;
}

const hasRange = (range: LocalSearchRange | undefined): boolean => range !== undefined && (range.min !== undefined || range.max !== undefined);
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
    filter.make !== undefined ||
    filter.lens !== undefined ||
    LOCAL_SEARCH_RANGES.some((key) => hasRange(filter[key])) ||
    filter.hasLocation !== undefined ||
    filter.fileType !== undefined ||
    filter.extension !== undefined ||
    filter.folder !== undefined ||
    filter.place !== undefined ||
    filter.area !== undefined ||
    filter.thing !== undefined
  );
}

function rangeSql(key: LocalSearchRangeKey, range: LocalSearchRange | undefined): SQL[] {
  if (range === undefined) return [];
  const column = sql.raw(RANGE_COLUMNS[key]);
  const slack = key === "shutter" ? SHUTTER_SLACK : 0;
  const parts: SQL[] = [];
  if (range.min !== undefined) parts.push(sql`${column} >= ${range.min - Math.abs(range.min) * slack}`);
  if (range.max !== undefined) parts.push(sql`${column} <= ${range.max + Math.abs(range.max) * slack}`);
  return parts;
}

function locationSql(hasLocation: boolean | undefined): SQL | null {
  if (hasLocation === undefined) return null;
  return hasLocation
    ? sql`la.latitude IS NOT NULL AND la.longitude IS NOT NULL`
    : sql`(la.latitude IS NULL OR la.longitude IS NULL)`;
}

function extensionSql(extension: string | undefined): SQL | null {
  if (extension === undefined) return null;
  const ext = normalizeExtension(extension);
  return ext === null ? sql`1 = 0` : sql`lower(la.name) LIKE ${`%.${ext}`}`;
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
    filter.make === undefined ? null : sql`la.camera_make = ${filter.make} COLLATE NOCASE`,
    filter.lens === undefined ? null : sql`la.lens = ${filter.lens} COLLATE NOCASE`,
    ...LOCAL_SEARCH_RANGES.flatMap((key) => rangeSql(key, filter[key])),
    locationSql(filter.hasLocation),
    fileTypeSql(filter.fileType),
    extensionSql(filter.extension),
    filter.folder === undefined ? null : sql`la.folder = ${filter.folder}`,
    placeFilterSql(filter.place),
    filter.area === undefined ? null : mapAreaSql(filter.area),
    filter.thing === undefined ? null : showsThingSql([filter.thing]),
  ].filter((p): p is SQL => p !== null);
  return parts.length > 0 ? sql.join(parts, sql` AND `) : sql`1 = 1`;
}

export function searchLocalAssetsSql(query: string, opts: LocalSearchOptions = {}): SQL | null {
  const match = ftsQuery(query);
  const filtered = hasLocalSearchFilter(opts.filter);
  const limit = opts.limit ?? 200;
  const where = sql`${libraryScope(opts)} AND ${VISIBLE_SQL} AND ${localSearchFilterSql(opts.filter)}`;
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

export function seenSearchSql(query: string, names: readonly string[], opts: LocalSearchOptions = {}): SQL | null {
  const words = queryWords(query).map((word) => ({ word, things: names.filter((n) => matchesWords(n, [word])) }));
  if (words.length === 0 || (!opts.texts && words.every((w) => w.things.length === 0))) return null;
  const each = words.map(({ word, things }) => {
    const sources = [
      sql`SELECT rowid FROM local_asset_fts WHERE local_asset_fts MATCH ${ftsQuery(word)}`,
      ...(things.length > 0 ? [rowsWithThingSql(things)] : []),
      ...(opts.texts ? [rowsWithWordInPictureSql(word)] : []),
    ];
    return sql`la.rowid IN (${sql.join(sources, sql` UNION ALL `)})`;
  });
  const dir = opts.order === "oldest" ? sql`ASC` : sql`DESC`;
  return sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_asset la
      WHERE ${sql.join(each, sql` AND `)} AND ${libraryScope(opts)} AND ${VISIBLE_SQL} AND ${localSearchFilterSql(opts.filter)}
      ORDER BY la.created_at ${dir}, la.id ${dir}
      LIMIT ${opts.limit ?? 200}`;
}

export async function searchLocalAssets(
  db: AppDatabase,
  query: string,
  opts: LocalSearchOptions = {}
): Promise<LibraryAssetRow[]> {
  const statement = searchLocalAssetsSql(query, opts);
  if (statement == null) return [];
  const names = opts.things ? await thingNames(db) : [];
  const ranked = opts.order === "relevance";
  const statements = [
    ranked ? statement : null,
    ranked && opts.texts ? seenSearchSql(query, names, { ...opts, texts: false }) : null,
    seenSearchSql(query, names, opts),
  ].filter((s) => s !== null);
  const rows = new Map<string, LibraryAssetRow>();
  for (const found of statements.length > 0 ? statements : [statement]) {
    for (const row of await db.all<LibraryAssetRow>(found)) if (!rows.has(row.id)) rows.set(row.id, row);
  }
  return [...rows.values()].slice(0, opts.limit ?? 200);
}

export type LocalSuggestionCount = { value: string; count: number };

export type LocalPlaceSuggestion = LocalPlaceFilter & { label: string; count: number };

export type LocalSearchSuggestions = {
  folders: LocalSuggestionCount[];
  files: LibraryAssetRow[];
  keywords: LocalSuggestionCount[];
  cameras: LocalSuggestionCount[];
  places: LocalPlaceSuggestion[];
  things: LocalSuggestionCount[];
};

export const NO_LOCAL_SUGGESTIONS: LocalSearchSuggestions = { folders: [], files: [], keywords: [], cameras: [], places: [], things: [] };

export type LocalSuggestionOptions = LibraryScope & { scan?: number; each?: number; things?: boolean };

type SuggestionRow = LibraryAssetRow & {
  folder: string | null;
  keywords: string | null;
  camera: string | null;
  cameraModel: string | null;
  placeTown?: string | null;
  placeRegion?: string | null;
  placeCountry?: string | null;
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

function tallyPlace(counts: Map<string, LocalPlaceSuggestion>, row: SuggestionRow, words: readonly string[]): void {
  const country = row.placeCountry;
  if (!country) return;
  const town = row.placeTown ?? null;
  const region = row.placeRegion ?? "";
  const matchesTown = town !== null && matchesWords(`${town} ${region} ${country}`, words) && matchesWords(town, words.slice(0, 1));
  const place: LocalPlaceSuggestion | null = matchesTown
    ? { country, region, town, label: town, count: 0 }
    : matchesWords(country, words)
      ? { country, label: country, count: 0 }
      : null;
  if (place === null) return;
  const key = JSON.stringify([place.country, place.region ?? null, place.town ?? null]);
  const seen = counts.get(key) ?? place;
  seen.count += 1;
  counts.set(key, seen);
}

function topPlaces(counts: Map<string, LocalPlaceSuggestion>, each: number): LocalPlaceSuggestion[] {
  const list = [...counts.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, each);
  const labels = new Map<string, number>();
  for (const p of list) labels.set(p.label, (labels.get(p.label) ?? 0) + 1);
  return list.map((p) => ((labels.get(p.label) ?? 0) > 1 && p.town !== undefined ? { ...p, label: [p.town, p.region, p.country].filter(Boolean).join(", ") } : p));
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
  const places = new Map<string, LocalPlaceSuggestion>();
  const files: LibraryAssetRow[] = [];
  for (const row of rows) {
    if (row.folder && matchesWords(row.folder, words)) tally(folders, row.folder, row.folder);
    if (row.cameraModel && matchesWords(`${row.camera ?? ""} ${row.cameraModel}`, words)) tally(cameras, row.cameraModel);
    for (const keyword of keywordList(row.keywords)) if (matchesWords(keyword, words)) tally(keywords, keyword);
    tallyPlace(places, row, words);
    if (files.length < each && row.name && matchesWords(row.name, words)) files.push(row);
  }
  return {
    folders: topCounts(folders, each),
    files,
    keywords: topCounts(keywords, each),
    cameras: topCounts(cameras, each),
    places: topPlaces(places, each),
    things: [],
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
        la.camera_model AS cameraModel, CASE WHEN ${FRESH_PLACE} THEN la.place_town END AS placeTown,
        CASE WHEN ${FRESH_PLACE} THEN la.place_region END AS placeRegion,
        CASE WHEN ${FRESH_PLACE} THEN la.place_country END AS placeCountry
        FROM local_asset_fts JOIN local_asset la ON la.rowid = local_asset_fts.rowid
        WHERE local_asset_fts MATCH ${match} AND ${libraryScope(opts)} AND ${VISIBLE_SQL}
        ORDER BY la.created_at DESC, la.id DESC
        LIMIT ${opts.scan ?? 2000}`
  );
  const each = opts.each ?? 3;
  const words = suggestionWords(query);
  const things = opts.things ? (await thingCounts(db)).filter((t) => matchesWords(t.value, words)).slice(0, each) : [];
  return { ...suggestionsOf(rows, query, each), things };
}

export const LOCAL_METADATA_FIELDS = ["camera", "make", "lens"] as const;
export type LocalMetadataField = (typeof LOCAL_METADATA_FIELDS)[number];

const VALUE_COLUMNS: Record<LocalMetadataField, string> = {
  camera: "la.camera_model",
  make: "la.camera_make",
  lens: "la.lens",
};

export function localMetadataValues(
  db: AppDatabase,
  field: LocalMetadataField,
  opts: LibraryScope & { limit?: number } = {}
): Promise<LocalSuggestionCount[]> {
  const column = sql.raw(VALUE_COLUMNS[field]);
  return db.all<LocalSuggestionCount>(
    sql`SELECT ${column} AS value, COUNT(*) AS count FROM local_asset la
        WHERE ${column} IS NOT NULL AND ${column} <> '' AND ${libraryScope(opts)} AND ${VISIBLE_SQL}
        GROUP BY ${column} COLLATE NOCASE ORDER BY count DESC, value COLLATE NOCASE LIMIT ${opts.limit ?? 50}`
  );
}

export const localCameraValues = (db: AppDatabase, opts: LibraryScope & { limit?: number } = {}): Promise<LocalSuggestionCount[]> =>
  localMetadataValues(db, "camera", opts);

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
