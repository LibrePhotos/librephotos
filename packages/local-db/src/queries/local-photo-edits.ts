import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import type { AppDatabase } from "../types";

export type LocalPhotoEditFile = { sizeBytes: number; modifiedAt: number };

export type LocalPhotoEditRow = {
  id: string;
  uri: string;
  recipe: string;
  history: string;
  history_cursor: number;
  version: number;
  width: number | null;
  height: number | null;
  size_bytes: number;
  modified_at: number;
  md5: string | null;
};

export type LocalPhotoEditInput = {
  uri: string;
  file: LocalPhotoEditFile;
  md5: string | null;
  baseVersion: number;
  recipe: string;
  history: string;
  historyCursor: number;
  width: number | null;
  height: number | null;
};

export type SavedLocalPhotoEdit = { status: "saved"; version: number } | { status: "movedOn"; version: number };

export type ShownLocalPhotoEdit = {
  uri: string;
  recipe: string;
  width: number | null;
  height: number | null;
  size_bytes: number;
  modified_at: number;
};

export type AttachedPhotoEdit = {
  id: string;
  uri: string;
  size_bytes: number;
  modified_at: number;
  md5: string | null;
  updated_at: number;
};

const EDIT_COLUMNS = sql`e.id AS id, e.uri AS uri, e.recipe AS recipe, e.history AS history,
  e.history_cursor AS history_cursor, e.version AS version,
  e.width AS width, e.height AS height, e.size_bytes AS size_bytes, e.modified_at AS modified_at, e.md5 AS md5`;

const ofFile = (edit: SQL, file: LocalPhotoEditFile): SQL =>
  sql`${edit}.size_bytes = ${file.sizeBytes} AND ${edit}.modified_at = ${file.modifiedAt}`;

export async function savedLocalPhotoEdit(
  db: AppDatabase,
  uri: string,
  file: LocalPhotoEditFile
): Promise<LocalPhotoEditRow | null> {
  const row = await db.get<LocalPhotoEditRow | undefined>(
    sql`SELECT ${EDIT_COLUMNS} FROM local_photo_edit e WHERE e.uri = ${uri} AND e.detached = 0 AND ${ofFile(sql`e`, file)}`
  );
  return row ?? null;
}

export function earlierLocalPhotoEdits(db: AppDatabase, uri: string, file: LocalPhotoEditFile): Promise<LocalPhotoEditRow[]> {
  return db.all<LocalPhotoEditRow>(
    sql`SELECT ${EDIT_COLUMNS} FROM local_photo_edit e WHERE e.uri = ${uri} OR e.size_bytes = ${file.sizeBytes}
        ORDER BY (${ofFile(sql`e`, file)}) DESC, e.uri = ${uri} DESC, e.updated_at DESC, e.id`
  );
}

const markEdited = (db: AppDatabase, uri: string, now: number) =>
  db.run(sql`UPDATE local_asset SET edited_at = ${now} WHERE uri = ${uri}`);

const detachAt = (uri: string): SQL => sql`UPDATE local_photo_edit SET detached = 1 WHERE uri = ${uri} AND detached = 0`;

export async function saveLocalPhotoEdit(
  db: AppDatabase,
  input: LocalPhotoEditInput,
  now = Date.now()
): Promise<SavedLocalPhotoEdit> {
  const { uri, file, baseVersion } = input;
  const stored = sql`COALESCE((SELECT e.version FROM local_photo_edit e WHERE e.uri = ${uri} AND e.detached = 0), 0)`;
  const [, saved, , found] = await db.batch([
    db.run(sql`${detachAt(uri)} AND NOT (${ofFile(sql`local_photo_edit`, file)})`),
    db.all<{ version: number }>(
      sql`INSERT INTO local_photo_edit
            (id, uri, recipe, history, history_cursor, version, width, height, size_bytes, modified_at, md5, updated_at)
          SELECT lower(hex(randomblob(8))), ${uri}, ${input.recipe}, ${input.history}, ${input.historyCursor}, ${baseVersion + 1},
                 ${input.width}, ${input.height}, ${file.sizeBytes}, ${file.modifiedAt}, ${input.md5}, ${now}
          WHERE ${stored} = ${baseVersion}
          ON CONFLICT(uri) WHERE detached = 0 DO UPDATE SET
            recipe = excluded.recipe, history = excluded.history, history_cursor = excluded.history_cursor,
            version = excluded.version, width = excluded.width, height = excluded.height, md5 = excluded.md5,
            updated_at = excluded.updated_at
          RETURNING version`
    ),
    markEdited(db, uri, now),
    db.get<{ version: number }>(sql`SELECT ${stored} AS version`),
  ]);
  const version = saved[0]?.version;
  return version === undefined ? { status: "movedOn", version: found.version } : { status: "saved", version };
}

export async function revertLocalPhotoEdits(db: AppDatabase, uri: string, now = Date.now()): Promise<void> {
  await db.batch([db.run(sql`DELETE FROM local_photo_edit WHERE uri = ${uri}`), markEdited(db, uri, now)]);
}

export async function followLocalPhotoEdit(
  db: AppDatabase,
  uri: string,
  from: LocalPhotoEditFile,
  to: LocalPhotoEditFile & { md5: string | null }
): Promise<void> {
  await db.run(
    sql`UPDATE local_photo_edit SET size_bytes = ${to.sizeBytes}, modified_at = ${to.modifiedAt}, md5 = ${to.md5}
        WHERE uri = ${uri} AND detached = 0 AND ${ofFile(sql`local_photo_edit`, from)}`
  );
}

export function attachedPhotoEdits(db: AppDatabase): Promise<AttachedPhotoEdit[]> {
  return db.all<AttachedPhotoEdit>(
    sql`SELECT id, uri, size_bytes, modified_at, md5, updated_at FROM local_photo_edit WHERE detached = 0 ORDER BY uri`
  );
}

export async function moveLocalPhotoEdit(
  db: AppDatabase,
  edit: { id: string; uri: string },
  to: string,
  file: LocalPhotoEditFile
): Promise<void> {
  const held = sql`EXISTS (SELECT 1 FROM local_photo_edit m WHERE m.id = ${edit.id} AND m.uri = ${edit.uri} AND m.detached = 0)`;
  await runBatch(db, [
    sql`${detachAt(to)} AND ${held}`,
    sql`UPDATE local_photo_edit SET uri = ${to}, size_bytes = ${file.sizeBytes}, modified_at = ${file.modifiedAt}
        WHERE id = ${edit.id} AND uri = ${edit.uri} AND detached = 0`,
  ]);
}

const under = (dir: string): SQL => sql`substr(uri, 1, ${dir.length + 1}) IN (${`${dir}/`}, ${`${dir}\\`})`;

export const detachPhotoEditsSql = (ids: readonly string[]): SQL =>
  sql`UPDATE local_photo_edit SET detached = 1 WHERE id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`;

export function renamePhotoEditsSql(from: string, to: string, dir: boolean): SQL[] {
  if (from === to) return [];
  const target = dir ? sql`${to} || substr(local_photo_edit.uri, ${from.length + 1})` : sql`${to}`;
  return [
    sql`UPDATE local_photo_edit SET uri = ${target},
          detached = detached OR EXISTS (SELECT 1 FROM local_photo_edit k WHERE k.uri = ${target} AND k.detached = 0)
        WHERE ${dir ? under(from) : sql`uri = ${from}`}`,
  ];
}

export function shownLocalPhotoEdits(db: AppDatabase): Promise<ShownLocalPhotoEdit[]> {
  return db.all<ShownLocalPhotoEdit>(
    sql`SELECT uri, recipe, width, height, size_bytes, modified_at FROM local_photo_edit WHERE detached = 0 ORDER BY uri`
  );
}

const shownPhotoEditOf = (asset: SQL): SQL => sql`(SELECT json_array(pe.recipe, pe.width, pe.height) FROM local_photo_edit pe
  WHERE pe.uri = ${asset}.uri AND pe.detached = 0 AND pe.size_bytes = ${asset}.size_bytes AND pe.modified_at = ${asset}.modified_at)`;

export const SHOWN_PHOTO_EDIT = shownPhotoEditOf(sql`la`);

export type CoverColumns = {
  cover_id: string | null;
  cover_uri: string | null;
  cover_type: string | null;
  cover_modified_at: number | null;
  cover_edit: string | null;
};

export const COVER_COLUMNS = sql`c.id AS cover_id, c.uri AS cover_uri, c.type AS cover_type, c.modified_at AS cover_modified_at,
  ${shownPhotoEditOf(sql`c`)} AS cover_edit`;
