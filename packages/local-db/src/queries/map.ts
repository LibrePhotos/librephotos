import { sql, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../types";
import { libraryScope, LIBRARY_ASSET_COLUMNS, stackedAway, VISIBLE_SQL, type LibraryAssetRow, type LibraryScope } from "./library";

export type LocalMapBounds = { south: number; west: number; north: number; east: number };

export type LocalMapPoint = [lat: number, lon: number, photos: number];

export type LocalMapPoints = { points: LocalMapPoint[]; photoCount: number };

export const MAP_POINT_DECIMALS = 5;

const SPOT_MARGIN = 0.00002;

export const USABLE_POSITION = sql`(la.latitude IS NOT NULL AND la.longitude IS NOT NULL AND NOT (la.latitude = 0 AND la.longitude = 0))`;

export function onTheMap(scope: LibraryScope): SQL {
  return sql`${libraryScope(scope)} AND ${VISIBLE_SQL} AND NOT ${stackedAway({ ...scope, view: "recent" })}`;
}

export function mapAreaSql(bounds: LocalMapBounds): SQL {
  const latitude = sql`la.latitude >= ${bounds.south} AND la.latitude <= ${bounds.north}`;
  const longitude =
    bounds.west <= bounds.east
      ? sql`la.longitude >= ${bounds.west} AND la.longitude <= ${bounds.east}`
      : sql`(la.longitude >= ${bounds.west} OR la.longitude <= ${bounds.east})`;
  return sql`(${latitude} AND ${longitude})`;
}

type PointRow = { lat: number; lon: number; n: number };

export async function localMapPoints(db: AppDatabase, scope: LibraryScope = {}): Promise<LocalMapPoints> {
  const rows = await db.all<PointRow>(
    sql`SELECT round(la.latitude, ${MAP_POINT_DECIMALS}) AS lat, round(la.longitude, ${MAP_POINT_DECIMALS}) AS lon, COUNT(*) AS n
        FROM local_asset la
        WHERE ${USABLE_POSITION} AND la.created_at IS NOT NULL AND ${onTheMap(scope)}
        GROUP BY 1, 2
        ORDER BY 1, 2, 3`
  );
  const points = rows.map((r): LocalMapPoint => [r.lat, r.lon, r.n]);
  return { points, photoCount: points.reduce((sum, [, , n]) => sum + n, 0) };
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
