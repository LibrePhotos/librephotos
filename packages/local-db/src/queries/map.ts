import { sql, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../types";
import { libraryScope, type LibraryScope } from "./library";

export type LocalMapBounds = { south: number; west: number; north: number; east: number };

export type LocalMapPoint = [lat: number, lon: number, photos: number];

export type LocalMapPoints = { points: LocalMapPoint[]; photoCount: number };

export const MAP_POINT_DECIMALS = 5;

export const USABLE_POSITION = sql`(la.latitude IS NOT NULL AND la.longitude IS NOT NULL AND NOT (la.latitude = 0 AND la.longitude = 0))`;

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
        WHERE ${USABLE_POSITION} AND la.created_at IS NOT NULL AND ${libraryScope(scope)}
        GROUP BY 1, 2
        ORDER BY 1, 2, 3`
  );
  const points = rows.map((r): LocalMapPoint => [r.lat, r.lon, r.n]);
  return { points, photoCount: points.reduce((sum, [, , n]) => sum + n, 0) };
}
