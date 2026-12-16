import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import type { AppDatabase } from "../types";
import { chunk, BATCH_SIZE } from "../writers";
import {
  inMapArea,
  MAP_POINT_DECIMALS,
  mapAreaSql,
  onTheMap,
  USABLE_POSITION,
  type LocalMapBounds,
  type LocalMapPlaces,
  type LocalMapPoint,
  type LocalMapPoints,
  type LocalPlaceName,
  type LocalPlacePoint,
} from "./map";
import { LIBRARY_ASSET_COLUMNS, type LibraryAssetRow, type LibraryScope } from "./library";

export type PlaceNames = { town: string; subregion: string; region: string; country: string };

export type PendingPlace = { id: string; latitude: number | null; longitude: number | null };

export type PlaceResult = { id: string; latitude: number | null; longitude: number | null; place: PlaceNames | null };

export type LocalPlaceFilter = { country: string; region?: string; town?: string };

export type PlaceTownOf<T> = { country: string; region: string; town: string; count: number; cover: T };

export type PlaceCountryOf<T> = { country: string; count: number; cover: T; towns: PlaceTownOf<T>[] };

export type LocalTown = PlaceTownOf<LibraryAssetRow>;

export type LocalCountry = PlaceCountryOf<LibraryAssetRow>;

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

const WHOLE_LIBRARY = sql`NOT INDEXED`;

const PLACED = sql`(la.place_country IS NOT NULL AND la.place_town IS NOT NULL AND ${FRESH_PLACE})`;

const placeKey = (p: LocalPlaceName): string => `${p.country}\u0000${p.region}\u0000${p.town}`;

const byCount = <T extends { count: number }>(a: T, b: T, name: (x: T) => string) => b.count - a.count || name(a).localeCompare(name(b));

function groupPlaces<T>(towns: readonly PlaceTownOf<T>[], newer: (a: T, b: T) => boolean): PlaceCountryOf<T>[] {
  const countries = new Map<string, PlaceCountryOf<T>>();
  for (const town of towns) {
    const entry = countries.get(town.country);
    if (!entry) {
      countries.set(town.country, { country: town.country, count: town.count, cover: town.cover, towns: [town] });
      continue;
    }
    entry.count += town.count;
    if (newer(town.cover, entry.cover)) entry.cover = town.cover;
    entry.towns.push(town);
  }
  return [...countries.values()]
    .map((c) => ({ ...c, towns: c.towns.sort((a, b) => byCount(a, b, (x) => x.town)) }))
    .sort((a, b) => byCount(a, b, (x) => x.country));
}

const newerRow = (a: LibraryAssetRow, b: LibraryAssetRow): boolean => (a.created_at ?? 0) > (b.created_at ?? 0);

type TownRow = LibraryAssetRow & { place_country: string; place_region: string; place_town: string; place_count: number };

export async function localPlaces(db: AppDatabase, scope: LibraryScope = {}, area?: LocalMapBounds): Promise<LocalCountry[]> {
  const rows = await db.all<TownRow>(
    sql`SELECT ${LIBRARY_ASSET_COLUMNS}, g.country AS place_country, g.region AS place_region, g.town AS place_town, g.n AS place_count
        FROM (SELECT la.id AS cover_id, MAX(la.created_at) AS newest, COUNT(*) AS n,
                     la.place_country AS country, COALESCE(la.place_region, '') AS region, la.place_town AS town
              FROM local_asset la ${area === undefined ? WHOLE_LIBRARY : sql``}
              WHERE ${PLACED} AND la.created_at IS NOT NULL AND ${onTheMap(scope)} AND ${area === undefined ? sql`1 = 1` : mapAreaSql(area)}
              GROUP BY +la.place_country, COALESCE(la.place_region, ''), +la.place_town) g
        JOIN local_asset la ON la.id = g.cover_id`
  );
  const towns = rows.map(({ place_country: country, place_region: region, place_town: town, place_count: count, ...cover }): LocalTown => ({
    country,
    region,
    town,
    count,
    cover,
  }));
  return groupPlaces(towns, newerRow);
}

export function placesInArea<T>(
  countries: readonly PlaceCountryOf<T>[],
  places: LocalMapPlaces,
  area: LocalMapBounds,
  newer: (a: T, b: T) => boolean
): PlaceCountryOf<T>[] {
  const inView = new Array<number>(places.names.length).fill(0);
  for (const [lat, lon, place, photos] of places.at) {
    if (inMapArea(lat, lon, area)) inView[place] = (inView[place] ?? 0) + photos;
  }
  const counts = new Map(places.names.map((name, i) => [placeKey(name), inView[i] ?? 0]));
  const towns = countries.flatMap((c) =>
    c.towns.flatMap((t) => {
      const count = counts.get(placeKey(t)) ?? 0;
      return count > 0 ? [{ ...t, count }] : [];
    })
  );
  return groupPlaces(towns, newer);
}

type MapRow = { lat: number; lon: number; country: string | null; region: string | null; town: string | null; n: number };

export async function localMapPoints(db: AppDatabase, scope: LibraryScope = {}): Promise<LocalMapPoints> {
  const rows = await db.all<MapRow>(
    sql`SELECT lat, lon, country, region, town, COUNT(*) AS n FROM (
          SELECT round(la.latitude, ${MAP_POINT_DECIMALS}) AS lat, round(la.longitude, ${MAP_POINT_DECIMALS}) AS lon,
                 CASE WHEN ${PLACED} THEN la.place_country END AS country,
                 CASE WHEN ${PLACED} THEN COALESCE(la.place_region, '') END AS region,
                 CASE WHEN ${PLACED} THEN la.place_town END AS town
          FROM local_asset la ${WHOLE_LIBRARY}
          WHERE ${USABLE_POSITION} AND la.created_at IS NOT NULL AND ${onTheMap(scope)}
        )
        GROUP BY 1, 2, 3, 4, 5
        ORDER BY 1, 2`
  );
  const points: LocalMapPoint[] = [];
  const names: LocalPlaceName[] = [];
  const at: LocalPlacePoint[] = [];
  const index = new Map<string, number>();
  let photoCount = 0;
  for (const r of rows) {
    photoCount += r.n;
    const last = points[points.length - 1];
    if (last !== undefined && last[0] === r.lat && last[1] === r.lon) last[2] += r.n;
    else points.push([r.lat, r.lon, r.n]);
    if (r.country === null || r.town === null) continue;
    const name = { country: r.country, region: r.region ?? "", town: r.town };
    const key = placeKey(name);
    let place = index.get(key);
    if (place === undefined) {
      place = names.length;
      index.set(key, place);
      names.push(name);
    }
    at.push([r.lat, r.lon, place, r.n]);
  }
  return { points, photoCount, places: { names, at } };
}
