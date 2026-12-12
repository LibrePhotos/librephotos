import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import type { AppDatabase } from "../types";
import { chunk, BATCH_SIZE } from "../writers";
import { mapAreaSql, type LocalMapBounds } from "./map";
import { libraryScope, LIBRARY_ASSET_COLUMNS, VISIBLE_SQL, type LibraryAssetRow, type LibraryScope } from "./library";

export type PlaceNames = { town: string; subregion: string; region: string; country: string };

export type PendingPlace = { id: string; latitude: number | null; longitude: number | null };

export type PlaceResult = { id: string; latitude: number | null; longitude: number | null; place: PlaceNames | null };

export type LocalPlaceFilter = { country: string; region?: string; town?: string };

export type LocalTown = { country: string; region: string; town: string; count: number; cover: LibraryAssetRow };

export type LocalCountry = { country: string; count: number; cover: LibraryAssetRow; towns: LocalTown[] };

export type AssetPlace = PlaceNames & { label: string };

const PENDING = sql`(la.latitude IS NOT la.geocoded_lat OR la.longitude IS NOT la.geocoded_lon)`;
const SETTLED = sql`(la.latitude IS la.geocoded_lat AND la.longitude IS la.geocoded_lon)`;

const SAME_POSITION = 1e-9;
const OLDER_DATA_SHIFT = 1000;
const STALE = 2000;

const NAMED_FROM_OLDER_DATA = sql`(la.latitude IS NOT NULL AND la.longitude = la.geocoded_lon
  AND COALESCE(abs(la.geocoded_lat - ${OLDER_DATA_SHIFT} - la.latitude) < ${SAME_POSITION}, 0))`;

export const FRESH_PLACE = sql`(la.latitude IS NOT NULL AND la.longitude = la.geocoded_lon
  AND (la.latitude = la.geocoded_lat OR ${NAMED_FROM_OLDER_DATA}))`;

const blank = (name: string | null | undefined): string | null => {
  const trimmed = name?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
};

export function placeLevels(place: Partial<PlaceNames>): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const level of [place.town, place.subregion, place.region, place.country]) {
    const name = blank(level);
    if (name === null || seen.has(name)) continue;
    seen.add(name);
    names.push(name);
  }
  return names;
}

export const placeLabel = (place: Partial<PlaceNames>): string => placeLevels(place).join(", ");

export const hasPosition = (row: { latitude: number | null; longitude: number | null }): boolean =>
  row.latitude !== null && row.longitude !== null && !(row.latitude === 0 && row.longitude === 0);

export function pendingPlaces(db: AppDatabase, limit: number): Promise<PendingPlace[]> {
  return db.all<PendingPlace>(
    sql`SELECT la.id AS id, la.latitude AS latitude, la.longitude AS longitude FROM local_asset la
        WHERE ${PENDING}
        LIMIT ${limit}`
  );
}

export async function countWithPosition(db: AppDatabase, uris: readonly string[]): Promise<number> {
  let count = 0;
  for (const batch of chunk(uris, BATCH_SIZE)) {
    const row = await db.get<{ count: number } | undefined>(
      sql`SELECT COUNT(*) AS count FROM local_asset la
          WHERE la.uri IN (${sql.join(batch.map((uri) => sql`${uri}`), sql`, `)})
            AND la.latitude IS NOT NULL AND la.longitude IS NOT NULL AND NOT (la.latitude = 0 AND la.longitude = 0)`
    );
    count += row?.count ?? 0;
  }
  return count;
}

export function countPendingPlaces(db: AppDatabase): Promise<number> {
  return db
    .get<{ count: number } | undefined>(sql`SELECT COUNT(*) AS count FROM local_asset la WHERE ${PENDING}`)
    .then((row) => row?.count ?? 0);
}

function samePosition(column: SQL, value: number | null): SQL {
  return value === null ? sql`${column} IS NULL` : sql`abs(${column} - ${value}) < ${SAME_POSITION}`;
}

function applySql(result: PlaceResult): SQL {
  const place = hasPosition(result) ? result.place : null;
  return sql`UPDATE local_asset SET
      place_town = ${blank(place?.town)}, place_subregion = ${blank(place?.subregion)},
      place_region = ${blank(place?.region)}, place_country = ${blank(place?.country)},
      geocoded_lat = latitude, geocoded_lon = longitude
    WHERE id = ${result.id} AND ${samePosition(sql`latitude`, result.latitude)} AND ${samePosition(sql`longitude`, result.longitude)}`;
}

export async function applyPlaces(db: AppDatabase, results: readonly PlaceResult[]): Promise<void> {
  for (const batch of chunk(results, BATCH_SIZE)) await runBatch(db, batch.map(applySql));
}

export function requestPlaceLookups(db: AppDatabase): Promise<void> {
  return db
    .run(
      sql`UPDATE local_asset AS la SET geocoded_lat = CASE WHEN ${SETTLED} THEN la.latitude + ${OLDER_DATA_SHIFT} ELSE ${STALE} END
          WHERE (la.latitude IS NOT NULL AND ${SETTLED}) OR (${PENDING} AND NOT ${NAMED_FROM_OLDER_DATA})`
    )
    .then(() => undefined);
}

type AssetPlaceRow = { town: string | null; subregion: string | null; region: string | null; country: string | null };

export async function localAssetPlace(db: AppDatabase, uri: string): Promise<AssetPlace | null> {
  const row = await db.get<AssetPlaceRow | undefined>(
    sql`SELECT place_town AS town, place_subregion AS subregion, place_region AS region, place_country AS country
        FROM local_asset la WHERE la.uri = ${uri} AND ${FRESH_PLACE} LIMIT 1`
  );
  if (!row || row.country === null) return null;
  const place = { town: row.town ?? "", subregion: row.subregion ?? "", region: row.region ?? "", country: row.country };
  return { ...place, label: placeLabel(place) };
}

export function placeFilterSql(filter: LocalPlaceFilter | undefined): SQL | null {
  if (filter === undefined) return null;
  const parts = [sql`la.place_country = ${filter.country}`, FRESH_PLACE];
  if (filter.region !== undefined) parts.push(sql`la.place_region IS ${filter.region === "" ? null : filter.region}`);
  if (filter.town !== undefined) parts.push(sql`la.place_town = ${filter.town}`);
  return sql.join(parts, sql` AND `);
}

type TownRow = LibraryAssetRow & { place_country: string; place_region: string | null; place_town: string; place_count: number; place_rank: number };

export async function localPlaces(db: AppDatabase, scope: LibraryScope = {}, area?: LocalMapBounds): Promise<LocalCountry[]> {
  const rows = await db.all<TownRow>(
    sql`SELECT * FROM (
          SELECT ${LIBRARY_ASSET_COLUMNS}, la.place_country AS place_country, la.place_region AS place_region,
                 la.place_town AS place_town,
                 COUNT(*) OVER (PARTITION BY la.place_country, la.place_region, la.place_town) AS place_count,
                 ROW_NUMBER() OVER (PARTITION BY la.place_country, la.place_region, la.place_town
                                    ORDER BY la.created_at DESC, la.id DESC) AS place_rank
          FROM local_asset la
          WHERE la.place_country IS NOT NULL AND la.place_town IS NOT NULL AND la.created_at IS NOT NULL
            AND ${FRESH_PLACE} AND ${libraryScope(scope)} AND ${VISIBLE_SQL} AND ${area === undefined ? sql`1 = 1` : mapAreaSql(area)}
        ) WHERE place_rank = 1`
  );
  const countries = new Map<string, LocalCountry>();
  for (const row of rows) {
    const { place_country: country, place_region: region, place_town: town, place_count: count, place_rank: _rank, ...cover } = row;
    const entry = countries.get(country) ?? { country, count: 0, cover, towns: [] };
    entry.count += count;
    if ((cover.created_at ?? 0) > (entry.cover.created_at ?? 0)) entry.cover = cover;
    entry.towns.push({ country, region: region ?? "", town, count, cover });
    countries.set(country, entry);
  }
  const byCount = <T extends { count: number }>(a: T, b: T, name: (x: T) => string) => b.count - a.count || name(a).localeCompare(name(b));
  return [...countries.values()]
    .map((c) => ({ ...c, towns: c.towns.sort((a, b) => byCount(a, b, (x) => x.town)) }))
    .sort((a, b) => byCount(a, b, (x) => x.country));
}
