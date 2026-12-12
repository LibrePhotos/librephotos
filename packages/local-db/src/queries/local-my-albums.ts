import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import type { AppDatabase } from "../types";
import { chunk, inList } from "../writers";
import { LIBRARY_ASSET_COLUMNS, libraryScope, VISIBLE_SQL, type LibraryAssetRow } from "./library";

export type LocalMyAlbumRow = {
  id: number;
  title: string;
  created_at: number;
  modified_at: number;
  photo_count: number;
  cover_asset_id: string | null;
  cover_id: string | null;
  cover_uri: string | null;
  cover_type: string | null;
  cover_modified_at: number | null;
};

export type LocalMyAlbumRef = { id: number; title: string };

export type AddedToLocalMyAlbum = { added: number; inAlbum: number };

const ADD_CHUNK = 400;

export function localMyAlbumTitleKey(title: string): string {
  return title.trim().toLowerCase();
}

function visibleMember(album: SQL, asset: SQL): SQL {
  return sql`EXISTS (SELECT 1 FROM local_my_album_asset m WHERE m.album_id = ${album} AND m.asset_id = ${asset})`;
}

const IN_LIBRARY = sql`la.uri IS NOT NULL AND la.created_at IS NOT NULL AND ${libraryScope({})}`;
const SHOWN = sql`${IN_LIBRARY} AND ${VISIBLE_SQL}`;

const COVER_ID = sql`COALESCE(
  (SELECT la.id FROM local_asset la WHERE la.id = a.cover_asset_id AND ${visibleMember(sql`a.id`, sql`la.id`)} AND ${SHOWN}),
  (SELECT la.id FROM local_my_album_asset m JOIN local_asset la ON la.id = m.asset_id
   WHERE m.album_id = a.id AND ${SHOWN}
   ORDER BY la.created_at DESC, la.id DESC LIMIT 1))`;

const ALBUM_COLUMNS = sql`a.id AS id, a.title AS title, a.created_at AS created_at, a.modified_at AS modified_at,
  (SELECT COUNT(*) FROM local_my_album_asset m JOIN local_asset la ON la.id = m.asset_id
   WHERE m.album_id = a.id AND ${SHOWN}) AS photo_count,
  a.cover_asset_id AS cover_asset_id,
  c.id AS cover_id, c.uri AS cover_uri, c.type AS cover_type, c.modified_at AS cover_modified_at`;

function albumsSql(where: SQL): SQL {
  return sql`SELECT ${ALBUM_COLUMNS} FROM local_my_album a
             LEFT JOIN local_asset c ON c.id = ${COVER_ID}
             WHERE ${where}
             ORDER BY a.title COLLATE NOCASE ASC, a.id ASC`;
}

export function localMyAlbums(db: AppDatabase): Promise<LocalMyAlbumRow[]> {
  return db.all<LocalMyAlbumRow>(albumsSql(sql`1 = 1`));
}

export async function localMyAlbumById(db: AppDatabase, id: number): Promise<LocalMyAlbumRow | null> {
  const rows = await db.all<LocalMyAlbumRow>(albumsSql(sql`a.id = ${id}`));
  return rows[0] ?? null;
}

export function localMyAlbumPhotos(db: AppDatabase, id: number): Promise<LibraryAssetRow[]> {
  return db.all<LibraryAssetRow>(
    sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_my_album_asset m JOIN local_asset la ON la.id = m.asset_id
        WHERE m.album_id = ${id} AND ${SHOWN}
        ORDER BY la.created_at DESC, la.id DESC`
  );
}

export function localMyAlbumsOf(db: AppDatabase, assetId: string): Promise<LocalMyAlbumRef[]> {
  return db.all<LocalMyAlbumRef>(
    sql`SELECT a.id AS id, a.title AS title FROM local_my_album a
        JOIN local_my_album_asset m ON m.album_id = a.id AND m.asset_id = ${assetId}
        JOIN local_asset la ON la.id = m.asset_id AND ${IN_LIBRARY}
        ORDER BY a.title COLLATE NOCASE ASC, a.id ASC`
  );
}

function addSql(album: SQL, ids: readonly string[], now: number): SQL {
  return sql`INSERT INTO local_my_album_asset (album_id, asset_id, added_at, size_bytes, modified_at)
             SELECT a.id, la.id, ${now}, la.size_bytes, la.modified_at FROM local_asset la JOIN local_my_album a ON a.id = ${album}
             WHERE la.id IN (${inList(ids)}) AND ${IN_LIBRARY}
             ON CONFLICT(album_id, asset_id) DO NOTHING`;
}

function touchSql(album: SQL, now: number): SQL {
  return sql`UPDATE local_my_album SET modified_at = ${now} WHERE id = ${album}`;
}

export type CreatedLocalMyAlbum = AddedToLocalMyAlbum & { id: number | null; created: boolean };

export async function createLocalMyAlbum(
  db: AppDatabase,
  title: string,
  assetIds: readonly string[] = [],
  now = Date.now()
): Promise<CreatedLocalMyAlbum> {
  const name = title.trim();
  const key = localMyAlbumTitleKey(name);
  if (key === "") throw new Error("An album needs a title");
  const [made, existing] = await db.batch([
    db.all<{ id: number }>(
      sql`INSERT INTO local_my_album (title, title_key, created_at, modified_at)
          VALUES (${name}, ${key}, ${now}, ${now}) ON CONFLICT(title_key) DO NOTHING RETURNING id`
    ),
    db.get<{ id: number } | undefined>(sql`SELECT id FROM local_my_album WHERE title_key = ${key}`),
  ]);
  if (!existing) throw new Error("The album could not be created");
  const created = made.length > 0;
  if (assetIds.length === 0) return { id: existing.id, created, added: 0, inAlbum: 0 };
  try {
    const result = await addToLocalMyAlbum(db, existing.id, assetIds, now);
    if (!created || result.inAlbum > 0) return { id: existing.id, created, ...result };
  } catch (e) {
    if (created) await deleteLocalMyAlbum(db, existing.id).catch(() => undefined);
    throw e;
  }
  await deleteLocalMyAlbum(db, existing.id);
  return { id: null, created: false, added: 0, inAlbum: 0 };
}

export async function addToLocalMyAlbum(
  db: AppDatabase,
  albumId: number,
  assetIds: readonly string[],
  now = Date.now()
): Promise<AddedToLocalMyAlbum> {
  const ids = [...new Set(assetIds)];
  let added = 0;
  let inAlbum = 0;
  for (const part of chunk(ids, ADD_CHUNK)) {
    const [before, , , after] = await db.batch([
      db.get<{ n: number }>(
        sql`SELECT COUNT(*) AS n FROM local_my_album_asset WHERE album_id = ${albumId} AND asset_id IN (${inList(part)})`
      ),
      db.run(addSql(sql`${albumId}`, part, now)),
      db.run(touchSql(sql`${albumId}`, now)),
      db.get<{ n: number }>(
        sql`SELECT COUNT(*) AS n FROM local_my_album_asset WHERE album_id = ${albumId} AND asset_id IN (${inList(part)})`
      ),
    ]);
    added += after.n - before.n;
    inAlbum += after.n;
  }
  return { added, inAlbum };
}

export async function removeFromLocalMyAlbum(
  db: AppDatabase,
  albumId: number,
  assetIds: readonly string[],
  now = Date.now()
): Promise<number> {
  let removed = 0;
  for (const part of chunk([...new Set(assetIds)], ADD_CHUNK)) {
    const [, gone] = await db.batch([
      db.run(
        sql`DELETE FROM local_my_album_asset
            WHERE album_id = ${albumId} AND asset_id NOT IN (${inList(part)})
              AND EXISTS (SELECT 1 FROM local_my_album_asset k
                          WHERE k.album_id = ${albumId} AND k.asset_id IN (${inList(part)})
                            AND k.size_bytes = local_my_album_asset.size_bytes AND k.modified_at = local_my_album_asset.modified_at)`
      ),
      db.all<{ asset_id: string }>(
        sql`DELETE FROM local_my_album_asset WHERE album_id = ${albumId} AND asset_id IN (${inList(part)}) RETURNING asset_id`
      ),
      db.run(touchSql(sql`${albumId}`, now)),
    ]);
    removed += gone.length;
  }
  return removed;
}

export async function renameLocalMyAlbum(
  db: AppDatabase,
  albumId: number,
  title: string,
  now = Date.now()
): Promise<"renamed" | "taken" | "missing"> {
  const name = title.trim();
  const key = localMyAlbumTitleKey(name);
  if (key === "") throw new Error("An album needs a title");
  const [renamed, exists] = await db.batch([
    db.all<{ id: number }>(
      sql`UPDATE OR IGNORE local_my_album SET title = ${name}, title_key = ${key}, modified_at = ${now}
          WHERE id = ${albumId} RETURNING id`
    ),
    db.get<{ id: number } | undefined>(sql`SELECT id FROM local_my_album WHERE id = ${albumId}`),
  ]);
  if (renamed.length > 0) return "renamed";
  return exists ? "taken" : "missing";
}

export async function deleteLocalMyAlbum(db: AppDatabase, albumId: number): Promise<void> {
  await runBatch(db, [
    sql`DELETE FROM local_my_album_asset WHERE album_id = ${albumId}`,
    sql`DELETE FROM local_my_album WHERE id = ${albumId}`,
  ]);
}

export async function setLocalMyAlbumCover(
  db: AppDatabase,
  albumId: number,
  assetId: string | null,
  now = Date.now()
): Promise<boolean> {
  const allowed = assetId === null ? sql`1 = 1` : visibleMember(sql`${albumId}`, sql`${assetId}`);
  const rows = await db.all<{ id: number }>(
    sql`UPDATE local_my_album SET cover_asset_id = ${assetId}, modified_at = ${now}
        WHERE id = ${albumId} AND ${allowed} RETURNING id`
  );
  return rows.length > 0;
}
