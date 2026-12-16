import { sql, type SQL } from "drizzle-orm";
import type { AppDatabase } from "@librephotos/local-db";
import { cellDegrees, type MapCell, type MapCover } from "./clusters";
import { wrapLon, type GeoBounds } from "./mapGeometry";

export const MAX_MAP_CELLS = 400;
export const SPOT_PHOTO_LIMIT = 60;

const SPOT_MARGIN = 0.000001;
const TIME_OFFSET = 100_000_000_000_000;

function located(ownerId: number): SQL {
  return sql`latitude IS NOT NULL AND longitude IS NOT NULL AND hidden = 0 AND in_trashcan = 0 AND removed = 0
    AND owner_id = ${ownerId}`;
}

function lonRange(bounds: GeoBounds): SQL {
  if (bounds.east - bounds.west >= 360) return sql`1 = 1`;
  const west = wrapLon(bounds.west);
  const east = wrapLon(bounds.east);
  if (west <= east) return sql`longitude BETWEEN ${west} AND ${east}`;
  return sql`(longitude >= ${west} OR longitude <= ${east})`;
}

function inBounds(bounds: GeoBounds): SQL {
  return sql`latitude BETWEEN ${bounds.south} AND ${bounds.north} AND ${lonRange(bounds)}`;
}

export function parseCover(packed: string | null): MapCover | null {
  if (!packed) return null;
  const [, photoId, imageHash, type] = packed.split("|");
  if (!photoId || !imageHash || !type) return null;
  return { photoId, imageHash, type };
}

type CellRow = {
  count: number;
  lat: number;
  lon: number;
  south: number;
  west: number;
  north: number;
  east: number;
  cover: string | null;
};

export async function mirrorMapCells(
  db: AppDatabase,
  ownerId: number,
  bounds: GeoBounds,
  zoom: number
): Promise<MapCell[]> {
  const cell = cellDegrees(zoom, (bounds.south + bounds.north) / 2);
  const rows = await db.all<CellRow>(
    sql`SELECT COUNT(*) AS count, AVG(latitude) AS lat, AVG(longitude) AS lon,
          MIN(latitude) AS south, MIN(longitude) AS west, MAX(latitude) AS north, MAX(longitude) AS east,
          MAX(printf('%020d', COALESCE(timestamp, 0) + ${TIME_OFFSET}) || '|' || id || '|' || image_hash || '|' || type) AS cover
        FROM remote_photo
        WHERE ${located(ownerId)} AND ${inBounds(bounds)}
        GROUP BY CAST((longitude + 180.0) / ${cell.lon} AS INTEGER), CAST((latitude + 90.0) / ${cell.lat} AS INTEGER)
        ORDER BY count DESC
        LIMIT ${MAX_MAP_CELLS}`
  );
  return rows.map((row) => ({
    count: row.count,
    lat: row.lat,
    lon: row.lon,
    bounds: { south: row.south, west: row.west, north: row.north, east: row.east },
    cover: parseCover(row.cover),
  }));
}

export type LocatedExtent = GeoBounds & { count: number };

export async function mirrorLocatedExtent(db: AppDatabase, ownerId: number): Promise<LocatedExtent | null> {
  const row = await db.get<(LocatedExtent & { count: number }) | undefined>(
    sql`SELECT COUNT(*) AS count, MIN(latitude) AS south, MIN(longitude) AS west, MAX(latitude) AS north,
          MAX(longitude) AS east
        FROM remote_photo WHERE ${located(ownerId)}`
  );
  return row && row.count > 0 ? row : null;
}

export type SpotPhoto = { id: string; image_hash: string; type: string };
export type SpotPhotos = { photos: SpotPhoto[]; total: number };

export async function mirrorSpotPhotos(db: AppDatabase, ownerId: number, bounds: GeoBounds): Promise<SpotPhotos> {
  const padded = {
    south: bounds.south - SPOT_MARGIN,
    west: bounds.west - SPOT_MARGIN,
    north: bounds.north + SPOT_MARGIN,
    east: bounds.east + SPOT_MARGIN,
  };
  const where = sql`${located(ownerId)} AND ${inBounds(padded)}`;
  const photos = await db.all<SpotPhoto>(
    sql`SELECT id, image_hash, type FROM remote_photo WHERE ${where}
        ORDER BY timestamp IS NULL, timestamp DESC, id DESC LIMIT ${SPOT_PHOTO_LIMIT}`
  );
  const total = await db.get<{ total: number } | undefined>(
    sql`SELECT COUNT(*) AS total FROM remote_photo WHERE ${where}`
  );
  return { photos, total: total?.total ?? photos.length };
}
