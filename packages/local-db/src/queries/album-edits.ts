import { sql, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../types";

const LIVE = sql`o.state IN ('pending', 'inflight', 'failed')`;

function lastLive(kind: string, idField: "albumId" | "personId", id: SQL, valueField: string): SQL {
  return sql`SELECT json_extract(o.payload, ${`$.${valueField}`}) FROM outbox o
             WHERE ${LIVE} AND o.kind = ${kind} AND json_extract(o.payload, ${`$.${idField}`}) = ${id}
             ORDER BY o.id DESC LIMIT 1`;
}

function edited(kind: string, idField: "albumId" | "personId"): SQL {
  return sql`SELECT json_extract(o.payload, ${`$.${idField}`}) FROM outbox o WHERE ${LIVE} AND o.kind = ${kind}`;
}

const album = sql`user_album.id`;

const lastMembershipEdit = sql`
  SELECT CAST(json_extract(o.payload, '$.albumId') AS INTEGER) AS album_id, j.value AS photo_id,
         o.kind AS kind, o.created_at + j.key AS ordering, MAX(o.id) AS edit
  FROM outbox o, json_each(o.payload, '$.photoIds') j
  WHERE ${LIVE} AND o.kind IN ('album_add', 'album_remove')
  GROUP BY 1, 2`;

const editedAlbums = sql`SELECT json_extract(o.payload, '$.albumId') FROM outbox o
                         WHERE ${LIVE} AND o.kind IN ('album_add', 'album_remove')`;

export function reapplyAlbumEditsSql(): SQL[] {
  return [
    sql`DELETE FROM user_album_photo WHERE (album_id, photo_id) IN
          (SELECT e.album_id, e.photo_id FROM (${lastMembershipEdit}) e WHERE e.kind = 'album_remove')`,
    sql`INSERT INTO user_album_photo (album_id, photo_id, ordering)
        SELECT e.album_id, e.photo_id, e.ordering FROM (${lastMembershipEdit}) e
        WHERE e.kind = 'album_add' AND e.album_id IN (SELECT id FROM user_album)
        ON CONFLICT(album_id, photo_id) DO NOTHING`,
    sql`UPDATE user_album SET photo_count = (SELECT COUNT(*) FROM user_album_photo WHERE album_id = ${album})
        WHERE id IN (${editedAlbums})`,
    sql`UPDATE user_album SET title = (${lastLive("album_rename", "albumId", album, "title")})
        WHERE id IN (${edited("album_rename", "albumId")})`,
    sql`UPDATE user_album SET cover_hash = (${lastLive("album_cover", "albumId", album, "imageHash")})
        WHERE id IN (${edited("album_cover", "albumId")})`,
    sql`DELETE FROM user_album_photo WHERE album_id IN (${edited("album_delete", "albumId")})`,
    sql`DELETE FROM user_album WHERE id IN (${edited("album_delete", "albumId")})`,
  ];
}

export type ExpectedAlbums = { least: number; most: number };

export async function expectedServerAlbums(db: AppDatabase): Promise<ExpectedAlbums> {
  const row = await db.get<{ mirrored: number; deleting: number }>(
    sql`SELECT (SELECT COUNT(*) FROM user_album WHERE id > 0) AS mirrored,
               (SELECT COUNT(DISTINCT json_extract(o.payload, '$.albumId')) FROM outbox o
                WHERE ${LIVE} AND o.kind = 'album_delete' AND json_extract(o.payload, '$.albumId') > 0) AS deleting`
  );
  return { least: row.mirrored, most: row.mirrored + row.deleting };
}

export function reapplyPersonEditsSql(): SQL {
  return sql`UPDATE person SET name = (${lastLive("person_rename", "personId", sql`person.id`, "name")})
             WHERE id IN (${edited("person_rename", "personId")})`;
}
