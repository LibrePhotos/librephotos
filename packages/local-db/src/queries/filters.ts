/**
 * Flag-filter screens over the remote mirror: favorites, hidden, deleted (trash),
 * archived, screenshots, documents, videos, recent, and no-timestamp. Each is a
 * small predicate against remote_photo, ordered newest-first and
 * keyset-paginated. Favorites/hidden/trash/archived/screenshots/documents ride
 * their partial indexes (doc 02 §1); recent orders by added_on.
 *
 * Archived photos (#545) are off the timeline only: as on the web they stay in
 * favorites, videos, recent and no-timestamp, and the Archive screen lists them
 * (visible ones: not hidden, trashed or removed). Screenshots and documents
 * list the visible, unarchived photos with the flag.
 */
import { sql, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../types";

export type PhotoTileRow = {
  id: string;
  image_hash: string;
  timestamp: number | null;
  added_on: number;
  type: string;
  aspect_ratio: number | null;
  is_favorite: number;
  dominant_color: string | null;
  thumbhash: string | null;
  bucket_day: string;
  owner_id: number;
  video_length_ms: number | null;
};

const COLS = sql`id, image_hash, timestamp, added_on, type, aspect_ratio, is_favorite, dominant_color, thumbhash, bucket_day, owner_id, video_length_ms`;

export type PhotoFilter =
  | "favorites"
  | "hidden"
  | "deleted"
  | "archived"
  | "screenshots"
  | "documents"
  | "videos"
  | "recent"
  | "notimestamp"
  | "nolocation"
  | "noalbum";

export type FilterScope = { ownerId?: number | null };

function ownedBy(scope: FilterScope): SQL {
  return scope.ownerId == null ? sql`0` : sql`owner_id = ${scope.ownerId}`;
}

/** The WHERE predicate + ORDER BY column for each filter. */
function spec(filter: PhotoFilter, scope: FilterScope = {}): { where: SQL; orderBy: SQL } {
  switch (filter) {
    case "favorites":
      // Undated favorites count too (as on the web, which filters on rating
      // only); they come after the dated ones.
      return {
        where: sql`is_favorite = 1 AND hidden = 0 AND in_trashcan = 0 AND removed = 0`,
        orderBy: sql`timestamp IS NULL, timestamp DESC, id DESC`,
      };
    case "hidden":
      return {
        where: sql`hidden = 1 AND removed = 0`,
        orderBy: sql`timestamp DESC, id DESC`,
      };
    case "deleted":
      return {
        where: sql`in_trashcan = 1 AND removed = 0`,
        orderBy: sql`timestamp DESC, id DESC`,
      };
    case "archived":
      return {
        where: sql`archived = 1 AND hidden = 0 AND in_trashcan = 0 AND removed = 0`,
        orderBy: sql`timestamp DESC, id DESC`,
      };
    case "screenshots":
      return {
        where: sql`is_screenshot = 1 AND hidden = 0 AND in_trashcan = 0 AND removed = 0 AND archived = 0`,
        orderBy: sql`timestamp DESC, id DESC`,
      };
    case "documents":
      return {
        where: sql`is_document = 1 AND hidden = 0 AND in_trashcan = 0 AND removed = 0 AND archived = 0`,
        orderBy: sql`timestamp DESC, id DESC`,
      };
    case "videos":
      return {
        where: sql`type = 'video' AND hidden = 0 AND in_trashcan = 0 AND removed = 0`,
        orderBy: sql`timestamp DESC, id DESC`,
      };
    case "recent":
      return {
        where: sql`hidden = 0 AND in_trashcan = 0 AND removed = 0`,
        orderBy: sql`added_on DESC, id DESC`,
      };
    case "notimestamp":
      return {
        where: sql`timestamp IS NULL AND hidden = 0 AND in_trashcan = 0 AND removed = 0`,
        orderBy: sql`added_on DESC, id DESC`,
      };
    case "nolocation":
      return {
        where: sql`(latitude IS NULL OR longitude IS NULL) AND ${ownedBy(scope)} AND hidden = 0 AND in_trashcan = 0 AND removed = 0`,
        orderBy: sql`added_on ASC, id ASC`,
      };
    case "noalbum":
      return {
        where: sql`${ownedBy(scope)} AND hidden = 0 AND in_trashcan = 0 AND removed = 0
          AND id NOT IN (SELECT uap.photo_id FROM user_album_photo uap JOIN user_album ua ON ua.id = uap.album_id
            WHERE ua.owner_id = ${scope.ownerId ?? null})`,
        orderBy: sql`timestamp IS NULL, timestamp DESC, added_on DESC, id DESC`,
      };
  }
}

/** All rows matching a flag filter, newest-first (optionally limited). */
export async function filterPhotos(
  db: AppDatabase,
  filter: PhotoFilter,
  opts: { limit?: number } & FilterScope = {}
): Promise<PhotoTileRow[]> {
  const { where, orderBy } = spec(filter, opts);
  const limit = opts.limit ? sql`LIMIT ${opts.limit}` : sql``;
  return await db.all<PhotoTileRow>(
    sql`SELECT ${COLS} FROM remote_photo WHERE ${where} ORDER BY ${orderBy} ${limit}`
  );
}

export function emptyFilterCounts(): Record<PhotoFilter, number> {
  return {
    favorites: 0,
    hidden: 0,
    deleted: 0,
    archived: 0,
    screenshots: 0,
    documents: 0,
    videos: 0,
    recent: 0,
    notimestamp: 0,
    nolocation: 0,
    noalbum: 0,
  };
}

export async function filterCounts(
  db: AppDatabase,
  filters: readonly PhotoFilter[],
  scope: FilterScope = {}
): Promise<Record<PhotoFilter, number>> {
  const counts = emptyFilterCounts();
  for (const filter of filters) {
    const row = await db.get<{ c: number } | undefined>(
      sql`SELECT COUNT(*) AS c FROM remote_photo WHERE ${spec(filter, scope).where}`
    );
    counts[filter] = row?.c ?? 0;
  }
  return counts;
}

/** EXPLAIN QUERY PLAN for a flag filter (test-only budget assertions). */
export async function explainFilter(
  db: AppDatabase,
  filter: PhotoFilter,
  scope: FilterScope = {}
): Promise<{ detail: string }[]> {
  const { where, orderBy } = spec(filter, scope);
  return await db.all<{ detail: string }>(
    sql`EXPLAIN QUERY PLAN SELECT ${COLS} FROM remote_photo WHERE ${where} ORDER BY ${orderBy} LIMIT 200`
  );
}
