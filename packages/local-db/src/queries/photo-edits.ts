import { sql, type SQL } from "drizzle-orm";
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

export function liveEditOn(imageHash: SQL, kinds: readonly PhotoEditKind[] = PHOTO_EDIT_KINDS): SQL {
  return sql`EXISTS (
    SELECT 1 FROM outbox o
    WHERE o.state IN ('pending', 'inflight', 'failed')
      AND o.kind IN (${list(kinds)})
      AND (json_extract(o.payload, '$.imageHash') = ${imageHash}
           OR EXISTS (SELECT 1 FROM json_each(o.payload, '$.imageHashes') j WHERE j.value = ${imageHash})))`;
}

export function photoEditKept(column: PhotoEditColumn): SQL {
  const name = sql.raw(column);
  return sql`CASE WHEN ${liveEditOn(sql`excluded.image_hash`, writersOf(column))}
                  THEN remote_photo.${name} ELSE excluded.${name} END`;
}

export function capturePhotoEditBaseSql(imageHashes: readonly string[]): SQL {
  return sql`INSERT OR IGNORE INTO photo_edit_base (photo_id, image_hash, ${columns})
             SELECT id, image_hash, ${columns} FROM remote_photo WHERE image_hash IN (${list(imageHashes)})`;
}

export function refreshPhotoEditBaseSql(rows: readonly RemotePhotoInput[]): SQL[] {
  if (rows.length === 0) return [];
  const flag = (v: boolean) => (v ? 1 : 0);
  const values = JSON.stringify(
    rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      is_favorite: flag(r.isFavorite),
      hidden: flag(r.hidden),
      archived: flag(r.archived),
      in_trashcan: flag(r.inTrashcan),
    }))
  );
  const pick = sql.raw(PHOTO_EDIT_COLUMNS.map((c) => `json_extract(j.value, '$.${c}')`).join(", "));
  return [
    sql`UPDATE photo_edit_base SET (${columns}) = (
          SELECT ${pick} FROM json_each(${values}) j WHERE json_extract(j.value, '$.id') = photo_edit_base.photo_id)
        WHERE photo_id IN (SELECT json_extract(value, '$.id') FROM json_each(${values}))`,
  ];
}

function restoredColumn(column: PhotoEditColumn): SQL {
  const name = sql.raw(column);
  return sql`${name} = CASE WHEN ${liveEditOn(sql`remote_photo.image_hash`, writersOf(column))} THEN remote_photo.${name}
                       ELSE (SELECT b.${name} FROM photo_edit_base b WHERE b.photo_id = remote_photo.id) END`;
}

export function settlePhotoEditsSql(dropped?: { kind: PhotoEditKind; imageHashes: readonly string[] }): SQL[] {
  const revert =
    dropped === undefined || dropped.imageHashes.length === 0
      ? []
      : [
          sql`UPDATE remote_photo SET ${sql.join(WRITES[dropped.kind].map(restoredColumn), sql`, `)}
              WHERE image_hash IN (${list(dropped.imageHashes)})
                AND id IN (SELECT photo_id FROM photo_edit_base)`,
        ];
  return [...revert, sql`DELETE FROM photo_edit_base WHERE NOT ${liveEditOn(sql`photo_edit_base.image_hash`)}`];
}
