import { sql, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../types";
import { libraryScope, LIBRARY_ASSET_COLUMNS, VISIBLE_SQL, type LibraryAssetRow, type LibraryScope } from "./library";

export type LocalMapBounds = { south: number; west: number; north: number; east: number };

export type LocalMapPoint = [lat: number, lon: number, photos: number];

export type LocalPlaceName = { country: string; region: string; town: string };

export type LocalPlacePoint = [lat: number, lon: number, place: number, photos: number];

export type LocalMapPlaces = { names: LocalPlaceName[]; at: LocalPlacePoint[] };

export type LocalMapPoints = { points: LocalMapPoint[]; photoCount: number; places: LocalMapPlaces };

export const MAP_POINT_DECIMALS = 5;

const SPOT_MARGIN = 0.00002;

const usable = (row: SQL): SQL =>
  sql`(${row}.latitude IS NOT NULL AND ${row}.longitude IS NOT NULL AND NOT (${row}.latitude = 0 AND ${row}.longitude = 0))`;

export const USABLE_POSITION = usable(sql`la`);

const shownAs = (scope: LibraryScope, row: SQL): SQL =>
  sql`${row}.created_at IS NOT NULL AND ${row}.hidden = 0 AND ${row}.trashed_at IS NULL AND ${libraryScope(scope, row)}`;

export function onTheMap(scope: LibraryScope): SQL {
  const variantOfAMapped = sql`EXISTS (SELECT 1 FROM local_variant v JOIN local_asset vm ON vm.id = v.main_id
    WHERE v.asset_id = la.id AND ${shownAs(scope, sql`vm`)} AND ${usable(sql`vm`)})`;
  const earlierMappedMember = sql`EXISTS (SELECT 1 FROM local_stack_member e JOIN local_asset ea ON ea.id = e.asset_id
    WHERE e.stack_id = m.stack_id AND e.position < m.position AND ${shownAs(scope, sql`ea`)} AND ${usable(sql`ea`)})`;
  const memberOfAShownStack = sql`EXISTS (SELECT 1 FROM local_stack_member m JOIN local_stack s ON s.id = m.stack_id
    JOIN local_asset sp ON sp.id = s.primary_id
    WHERE m.asset_id = la.id AND s.primary_id <> la.id AND ${shownAs(scope, sql`sp`)}
      AND (${usable(sql`sp`)} OR ${earlierMappedMember}))`;
  return sql`${libraryScope(scope)} AND ${VISIBLE_SQL} AND NOT ${variantOfAMapped} AND NOT ${memberOfAShownStack}`;
}

export const inMapArea = (lat: number, lon: number, b: LocalMapBounds): boolean =>
  lat >= b.south && lat <= b.north && (b.west <= b.east ? lon >= b.west && lon <= b.east : lon >= b.west || lon <= b.east);

export function mapAreaSql(bounds: LocalMapBounds): SQL {
  const latitude = sql`la.latitude >= ${bounds.south} AND la.latitude <= ${bounds.north}`;
  const longitude =
    bounds.west <= bounds.east
      ? sql`la.longitude >= ${bounds.west} AND la.longitude <= ${bounds.east}`
      : sql`(la.longitude >= ${bounds.west} OR la.longitude <= ${bounds.east})`;
  return sql`(${latitude} AND ${longitude})`;
}

export function mapPointBounds(points: readonly LocalMapPoint[], margin = SPOT_MARGIN): LocalMapBounds | null {
  if (points.length === 0) return null;
  let south = Infinity;
  let north = -Infinity;
  let west = Infinity;
  let east = -Infinity;
  for (const [lat, lon] of points) {
    if (lat < south) south = lat;
    if (lat > north) north = lat;
    if (lon < west) west = lon;
    if (lon > east) east = lon;
  }
  return {
    south: Math.max(-90, south - margin),
    west: Math.max(-180, west - margin),
    north: Math.min(90, north + margin),
    east: Math.min(180, east + margin),
  };
}

type SpotRow = LibraryAssetRow & { spot_lat: number; spot_lon: number };

const spotKey = (lat: number, lon: number) => `${lat}|${lon}`;

export async function localMapSpot(db: AppDatabase, points: readonly LocalMapPoint[], scope: LibraryScope = {}): Promise<LibraryAssetRow[]> {
  const bounds = mapPointBounds(points);
  if (!bounds) return [];
  const rows = await db.all<SpotRow>(
    sql`SELECT ${LIBRARY_ASSET_COLUMNS}, round(la.latitude, ${MAP_POINT_DECIMALS}) AS spot_lat, round(la.longitude, ${MAP_POINT_DECIMALS}) AS spot_lon
        FROM local_asset la
        WHERE ${USABLE_POSITION} AND la.created_at IS NOT NULL AND ${mapAreaSql(bounds)} AND ${onTheMap(scope)}
        ORDER BY la.created_at DESC, la.id DESC`
  );
  const wanted = new Set(points.map(([lat, lon]) => spotKey(lat, lon)));
  return rows.filter(r => wanted.has(spotKey(r.spot_lat, r.spot_lon)));
}
