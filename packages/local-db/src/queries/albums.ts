/**
 * Album read queries over the mirror: user (My Albums) and auto (Events) album
 * lists plus their photo membership joined back to remote_photo for grid tiles.
 * Thing/place/tag list rows are returned as-is (membership is fetched on tap,
 * doc 02 §1).
 */
import { sql, type SQL } from "drizzle-orm";
import { isArray, parseJson } from "../guards";
import type { AppDatabase } from "../types";
import type { PhotoTileRow } from "./filters";

export type UserAlbumSort = "name" | "created_desc" | "created_asc" | "count_desc" | "updated_desc";

export type UserAlbumRow = {
  id: number;
  title: string;
  owner_id: number | null;
  shared: number;
  favorited: number;
  cover_hash: string | null;
  photo_count: number;
  created_on: number | null;
  last_modified: number | null;
};

export type AutoAlbumRow = {
  id: number;
  title: string;
  timestamp: number | null;
  favorited: number;
  photo_count: number;
  cover_hash: string | null;
  last_modified: number | null;
};

const TILE_COLS = sql`rp.id, rp.image_hash, rp.timestamp, rp.added_on, rp.type, rp.aspect_ratio, rp.is_favorite, rp.dominant_color, rp.thumbhash, rp.bucket_day, rp.owner_id, rp.video_length_ms`;

/**
 * The cover a user album shows: its explicit cover, else (like the web's
 * automatic cover) one of its photos — the newest one the album detail shows,
 * so never a hidden, trashed or removed photo. Null for an empty album.
 */
const USER_ALBUM_COVER = sql`COALESCE(ua.cover_hash, (
    SELECT rp.image_hash FROM user_album_photo uap JOIN remote_photo rp ON rp.id = uap.photo_id
    WHERE uap.album_id = ua.id AND rp.hidden = 0 AND rp.in_trashcan = 0 AND rp.removed = 0
    ORDER BY rp.timestamp DESC, rp.id DESC LIMIT 1))`;

const USER_ALBUM_ORDER: Record<UserAlbumSort, ReturnType<typeof sql>> = {
  name: sql`ua.title COLLATE NOCASE ASC, ua.id ASC`,
  // NULL dates go last in either direction.
  created_desc: sql`ua.created_on IS NULL, ua.created_on DESC, ua.title COLLATE NOCASE ASC`,
  created_asc: sql`ua.created_on IS NULL, ua.created_on ASC, ua.title COLLATE NOCASE ASC`,
  count_desc: sql`ua.photo_count DESC, ua.title COLLATE NOCASE ASC`,
  updated_desc: sql`ua.last_modified IS NULL, ua.last_modified DESC, ua.title COLLATE NOCASE ASC`,
};

/**
 * All user albums. Without a sort: favorites first then most-recent (the
 * Collections strip and the album picker); with one, that order alone (the My
 * Albums list's sort menu). `cover_hash` falls back to the newest photo.
 */
export async function userAlbums(db: AppDatabase, sort?: UserAlbumSort): Promise<UserAlbumRow[]> {
  const order = sort
    ? USER_ALBUM_ORDER[sort]
    : sql`ua.favorited DESC, ua.created_on DESC, ua.title ASC`;
  return await db.all<UserAlbumRow>(
    sql`SELECT ua.id, ua.title, ua.owner_id, ua.shared, ua.favorited, ${USER_ALBUM_COVER} AS cover_hash,
               ua.photo_count, ua.created_on, ua.last_modified
        FROM user_album ua ORDER BY ${order}`
  );
}

/** One user album's explicit cover hash (null while it is automatic or unknown). */
export async function userAlbumExplicitCover(db: AppDatabase, albumId: number): Promise<string | null> {
  const row = await db.get<{ cover_hash: string | null } | undefined>(sql`SELECT cover_hash FROM user_album WHERE id = ${albumId}`);
  return row?.cover_hash ?? null;
}

/** Photos in one user album, in the album's stored ordering (newest fallback). */
export async function userAlbumPhotos(db: AppDatabase, albumId: number): Promise<PhotoTileRow[]> {
  return await db.all<PhotoTileRow>(
    sql`SELECT ${TILE_COLS}
        FROM user_album_photo uap JOIN remote_photo rp ON rp.id = uap.photo_id
        WHERE uap.album_id = ${albumId}
        ORDER BY uap.ordering ASC, rp.timestamp DESC`
  );
}

export type AutoAlbumSort = "date_desc" | "date_asc" | "name" | "count_desc";

const AUTO_ALBUM_ORDER: Record<AutoAlbumSort, SQL> = {
  date_desc: sql`timestamp IS NULL, timestamp DESC, id DESC`,
  date_asc: sql`timestamp IS NULL, timestamp ASC, id ASC`,
  name: sql`title COLLATE NOCASE ASC, id ASC`,
  count_desc: sql`photo_count DESC, timestamp DESC, id DESC`,
};

/** All auto (event) albums, newest event first. */
export async function autoAlbums(db: AppDatabase, sort: AutoAlbumSort = "date_desc"): Promise<AutoAlbumRow[]> {
  return await db.all<AutoAlbumRow>(
    sql`SELECT id, title, timestamp, favorited, photo_count, cover_hash, last_modified
        FROM auto_album ORDER BY ${AUTO_ALBUM_ORDER[sort]}`
  );
}

export async function autoAlbumById(db: AppDatabase, albumId: number): Promise<AutoAlbumRow | null> {
  const row = await db.get<AutoAlbumRow | undefined>(
    sql`SELECT id, title, timestamp, favorited, photo_count, cover_hash, last_modified
        FROM auto_album WHERE id = ${albumId}`
  );
  return row ?? null;
}

/** Photos in one auto album. */
export async function autoAlbumPhotos(db: AppDatabase, albumId: number): Promise<PhotoTileRow[]> {
  return await db.all<PhotoTileRow>(
    sql`SELECT ${TILE_COLS}
        FROM auto_album_photo aap JOIN remote_photo rp ON rp.id = aap.photo_id
        WHERE aap.album_id = ${albumId}
        ORDER BY aap.ordering ASC, rp.timestamp DESC`
  );
}

/* ---- thing / place / tag list mirrors (membership fetched on tap) ------- */

export type NamedAlbumRow = {
  id: number;
  title: string;
  cover_hashes: string | null;
  photo_count: number;
};

/** Parse the first cover hash out of the stored JSON array (or null). */
export function firstCoverHash(coverHashes: string | null): string | null {
  if (!coverHashes) return null;
  try {
    const arr = parseJson(coverHashes);
    if (isArray(arr) && typeof arr[0] === "string") return arr[0];
  } catch {
    // malformed — treat as no cover
  }
  return null;
}

export type NamedAlbumSort = "count_desc" | "name" | "level";

const NAMED_ALBUM_ORDER: Record<NamedAlbumSort, string> = {
  count_desc: "photo_count DESC, title ASC",
  name: "title COLLATE NOCASE ASC, id ASC",
  level: "geolocation_level IS NULL, geolocation_level ASC, photo_count DESC, title ASC",
};

async function namedAlbums(
  db: AppDatabase,
  table: "thing_album" | "place_album" | "tag_album",
  sort: NamedAlbumSort
): Promise<NamedAlbumRow[]> {
  const order = table !== "place_album" && sort === "level" ? NAMED_ALBUM_ORDER.count_desc : NAMED_ALBUM_ORDER[sort];
  return await db.all<NamedAlbumRow>(
    sql.raw(`SELECT id, title, cover_hashes, photo_count FROM ${table} ORDER BY ${order}`)
  );
}

export async function thingAlbumsList(db: AppDatabase, sort: NamedAlbumSort = "count_desc"): Promise<NamedAlbumRow[]> {
  return namedAlbums(db, "thing_album", sort);
}

export async function placeAlbumsList(db: AppDatabase, sort: NamedAlbumSort = "count_desc"): Promise<NamedAlbumRow[]> {
  return namedAlbums(db, "place_album", sort);
}

export async function tagAlbumsList(db: AppDatabase, sort: NamedAlbumSort = "count_desc"): Promise<NamedAlbumRow[]> {
  return namedAlbums(db, "tag_album", sort);
}

export function forgetTempAlbumSql(tempId: number): SQL[] {
  if (tempId >= 0) return [];
  const created = sql`EXISTS (SELECT 1 FROM outbox WHERE kind = 'album_create' AND json_extract(payload, '$.tempId') = ${tempId})`;
  return [
    sql`DELETE FROM user_album_photo WHERE album_id = ${tempId} AND NOT ${created}`,
    sql`DELETE FROM user_album WHERE id = ${tempId} AND NOT ${created}`,
  ];
}
