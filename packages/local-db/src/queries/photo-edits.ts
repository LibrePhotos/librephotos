import { sql, type SQL } from "drizzle-orm";
import { META_FAVORITE_MIN_RATING } from "./app-meta";
import type { RemotePhotoInput } from "../writers";

export const PHOTO_EDIT_KINDS = ["favorite", "hide", "trash", "archive", "rating"] as const;

export type PhotoEditKind = (typeof PHOTO_EDIT_KINDS)[number];

export const PHOTO_EDIT_COLUMNS = ["rating", "is_favorite", "hidden", "archived", "in_trashcan"] as const;

type PhotoEditColumn = (typeof PHOTO_EDIT_COLUMNS)[number];

const WRITES: Record<PhotoEditKind, readonly PhotoEditColumn[]> = {
  favorite: ["rating", "is_favorite"],
  rating: ["rating", "is_favorite"],
  hide: ["hidden"],
  trash: ["in_trashcan"],
  archive: ["archived"],
};

const columns = sql.raw(PHOTO_EDIT_COLUMNS.join(", "));

function list(values: readonly string[]): SQL {
  return sql.join(
    values.map((v) => sql`${v}`),
    sql`, `
  );
}

function writersOf(column: PhotoEditColumn): PhotoEditKind[] {
  return PHOTO_EDIT_KINDS.filter((kind) => WRITES[kind].includes(column));
}

export function isPhotoEditKind(kind: string): kind is PhotoEditKind {
  return PHOTO_EDIT_KINDS.some((k) => k === kind);
}

function matchingPhotoEdit(imageHash: SQL, kinds: readonly PhotoEditKind[]): SQL {
  return sql`o.state IN ('pending', 'inflight', 'failed')
      AND o.kind IN (${list(kinds)})
      AND (json_extract(o.payload, '$.imageHash') = ${imageHash}
           OR EXISTS (SELECT 1 FROM json_each(o.payload, '$.imageHashes') j WHERE j.value = ${imageHash}))`;
}

export function liveEditOn(imageHash: SQL, kinds: readonly PhotoEditKind[] = PHOTO_EDIT_KINDS): SQL {
  return sql`EXISTS (SELECT 1 FROM outbox o WHERE ${matchingPhotoEdit(imageHash, kinds)})`;
}

export function photoEditKept(column: PhotoEditColumn): SQL {
  const name = sql.raw(column);
  return sql`CASE WHEN excluded.image_hash IN (SELECT hash FROM live WHERE kind IN (${list(writersOf(column))}))
                  THEN remote_photo.${name} ELSE excluded.${name} END`;
}

const EDIT_FIELDS = ["rating", "favorite", "hidden", "archived", "deleted"] as const;

export function liveEditsOf(hashes: SQL): SQL {
  const fields = sql.raw(EDIT_FIELDS.join(", "));
  const extracted = sql.raw(EDIT_FIELDS.map((f) => `json_extract(o.payload, '$.${f}') AS ${f}`).join(", "));
  return sql`page(hash) AS MATERIALIZED (${hashes}),
    queued AS MATERIALIZED (
      SELECT o.id, o.kind, o.payload, json_extract(o.payload, '$.imageHash') AS hash, ${extracted} FROM outbox o
      WHERE o.state IN ('pending', 'inflight', 'failed') AND o.kind IN (${list(PHOTO_EDIT_KINDS)})),
    live AS MATERIALIZED (
      SELECT id, kind, hash, ${fields} FROM queued WHERE hash IN (SELECT hash FROM page)
      UNION ALL
      SELECT q.id, q.kind, j.value, ${fields} FROM queued q, json_each(q.payload, '$.imageHashes') j
      WHERE j.value IN (SELECT hash FROM page))`;
}

const EDIT_VALUES: Record<PhotoEditColumn, (threshold: SQL) => SQL> = {
  rating: (threshold) => sql`CASE WHEN kind = 'rating' THEN rating ELSE favorite * ${threshold} END`,
  is_favorite: (threshold) => sql`CASE WHEN kind = 'rating' THEN rating >= ${threshold} ELSE favorite END`,
  hidden: () => sql`hidden`,
  archived: () => sql`archived`,
  in_trashcan: () => sql`deleted`,
};

export function reapplyPhotoEditsSql(rows: readonly RemotePhotoInput[]): SQL[] {
  if (rows.length === 0) return [];
  const threshold = sql`(SELECT v FROM threshold)`;
  const latest = PHOTO_EDIT_COLUMNS.map(
    (column) =>
      sql`${sql.raw(`latest_${column}`)} AS (
        SELECT hash, max(id), ${EDIT_VALUES[column](threshold)} AS v FROM live
        WHERE kind IN (${list(writersOf(column))}) GROUP BY hash)`
  );
  const joins = PHOTO_EDIT_COLUMNS.map(
    (column) => sql.raw(`LEFT JOIN latest_${column} USING (hash)`)
  );
  const picks = PHOTO_EDIT_COLUMNS.map((column) => sql.raw(`latest_${column}.v AS ${column}`));
  const sets = PHOTO_EDIT_COLUMNS.map((column) =>
    sql.raw(`${column} = COALESCE(edits.${column}, remote_photo.${column})`)
  );
  return [
    sql`WITH ${liveEditsOf(sql`SELECT value FROM json_each(${JSON.stringify(rows.map((r) => r.imageHash))})`)},
        threshold(v) AS (SELECT COALESCE(
          (SELECT CAST(value AS INTEGER) FROM app_meta WHERE key = ${META_FAVORITE_MIN_RATING}), 4)),
        ${sql.join(latest, sql`, `)},
        edits AS (SELECT hash, ${sql.join(picks, sql`, `)} FROM (SELECT DISTINCT hash FROM live) ${sql.join(joins, sql` `)})
        UPDATE remote_photo SET ${sql.join(sets, sql`, `)}
        FROM edits
        WHERE edits.hash = remote_photo.image_hash
          AND remote_photo.id IN (SELECT value FROM json_each(${JSON.stringify(rows.map((r) => r.id))}))`,
  ];
}

export function capturePhotoEditBaseSql(imageHashes: readonly string[]): SQL {
  return sql`INSERT OR IGNORE INTO photo_edit_base (photo_id, image_hash, ${columns})
             SELECT id, image_hash, ${columns} FROM remote_photo
             WHERE image_hash IN (SELECT value FROM json_each(${JSON.stringify(imageHashes)}))`;
}

export function refreshPhotoEditBaseSql(rows: readonly RemotePhotoInput[]): SQL[] {
  if (rows.length === 0) return [];
  const flag = (v: boolean) => (v ? 1 : 0);
  const values = JSON.stringify(
    rows.map((r) => ({
      id: r.id,
      image_hash: r.imageHash,
      rating: r.rating,
      is_favorite: flag(r.isFavorite),
      hidden: flag(r.hidden),
      archived: flag(r.archived),
      in_trashcan: flag(r.inTrashcan),
    }))
  );
  const pick = sql.raw(PHOTO_EDIT_COLUMNS.map((c) => `json_extract(incoming.value, '$.${c}')`).join(", "));
  const named = sql.raw(PHOTO_EDIT_COLUMNS.map((c) => `json_extract(value, '$.${c}') AS ${c}`).join(", "));
  return [
    sql`WITH ${liveEditsOf(sql`SELECT json_extract(value, '$.image_hash') FROM json_each(${values})`)}
        INSERT OR IGNORE INTO photo_edit_base (photo_id, image_hash, ${columns})
        SELECT json_extract(incoming.value, '$.id'), json_extract(incoming.value, '$.image_hash'), ${pick}
        FROM json_each(${values}) incoming
        WHERE json_extract(incoming.value, '$.image_hash') IN (SELECT hash FROM live)`,
    sql`UPDATE photo_edit_base SET ${sql.raw(PHOTO_EDIT_COLUMNS.map((c) => `${c} = incoming.${c}`).join(", "))}
        FROM (SELECT json_extract(value, '$.id') AS id, ${named} FROM json_each(${values})) incoming
        WHERE incoming.id = photo_edit_base.photo_id`,
  ];
}

function restoredColumn(column: PhotoEditColumn): SQL {
  const name = sql.raw(column);
  return sql`${name} = CASE WHEN ${liveEditOn(sql`remote_photo.image_hash`, writersOf(column))} THEN remote_photo.${name}
                       ELSE (SELECT b.${name} FROM photo_edit_base b WHERE b.photo_id = remote_photo.id) END`;
}

export function revertPhotoEditSql(dropped: { kind: PhotoEditKind; imageHashes: readonly string[] }): SQL[] {
  if (dropped.imageHashes.length === 0) return [];
  return [
    sql`UPDATE remote_photo SET ${sql.join(WRITES[dropped.kind].map(restoredColumn), sql`, `)}
        WHERE image_hash IN (${list(dropped.imageHashes)})
          AND id IN (SELECT photo_id FROM photo_edit_base)`,
  ];
}

export function forgetSettledPhotoEditsSql(): SQL {
  return sql`DELETE FROM photo_edit_base WHERE NOT ${liveEditOn(sql`photo_edit_base.image_hash`)}`;
}
