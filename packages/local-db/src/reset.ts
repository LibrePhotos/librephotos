/**
 * Mirror reset (pure SQL, no migrator). Clears the remote-mirror tables and
 * sync cursors so a fresh full seed can repopulate them — e.g. when the user's
 * favorite_min_rating changes (is_favorite must be re-materialized, doc 02 §1).
 * outbox / upload_queue / local media are intentionally left intact.
 */
import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "./batch";
import { MIGRATIONS_TABLE } from "./migrate";
import { getMeta, META_ACCOUNT, META_LOGOUT_PENDING, setMeta } from "./queries/app-meta";
import type { AppDatabase } from "./types";
import type { SyncEntity } from "./queries/sync-state";

const MIRROR_TABLES = [
  "remote_photo",
  "remote_photo_detail",
  "person",
  "user_album",
  "user_album_photo",
  "auto_album",
  "auto_album_photo",
  "thing_album",
  "place_album",
  "tag_album",
  "shared_from_me",
  "shared_user",
] as const;

const UNSENT_ALBUMS: Partial<Record<string, string>> = { user_album: "id < 0", user_album_photo: "album_id < 0" };

function clearTable(table: string): SQL {
  const kept = UNSENT_ALBUMS[table];
  return sql.raw(`DELETE FROM ${table} WHERE ${kept ? `NOT (${kept})` : "true"}`);
}

export async function clearMirror(db: AppDatabase): Promise<void> {
  await runBatch(db, [
    ...MIRROR_TABLES.map(clearTable),
    sql`DELETE FROM sync_state WHERE true`,
    sql`DELETE FROM sync_seen WHERE true`,
  ]);
}

/** The mirror tables (and their membership tables) each entity owns. */
const ENTITY_TABLES: Record<SyncEntity, string[]> = {
  photo: ["remote_photo", "remote_photo_detail"],
  person: ["person"],
  user_album: ["user_album", "user_album_photo"],
  auto_album: ["auto_album", "auto_album_photo"],
  thing_album: ["thing_album"],
  place_album: ["place_album"],
  tag_album: ["tag_album"],
  sharing: ["shared_user", "shared_from_me"],
};

/**
 * Clear a single entity's mirror tables and reset its sync cursor — used for a
 * targeted reseed (server `410 cursor_expired`) without discarding the whole
 * mirror. The entity is re-pulled from cursor zero afterwards.
 */
export async function clearEntity(db: AppDatabase, entity: SyncEntity): Promise<void> {
  await runBatch(db, [
    ...ENTITY_TABLES[entity].map(clearTable),
    sql`DELETE FROM sync_state WHERE entity = ${entity}`,
    sql`DELETE FROM sync_seen WHERE entity = ${entity}`,
  ]);
}

type Swept = { table: string; keep?: string; dependents: { table: string; column: string }[] };

const SWEPT: Partial<Record<SyncEntity, Swept>> = {
  photo: {
    table: "remote_photo",
    dependents: [
      { table: "remote_photo_detail", column: "photo_id" },
      { table: "photo_edit_base", column: "photo_id" },
    ],
  },
  person: { table: "person", dependents: [] },
  user_album: { table: "user_album", keep: UNSENT_ALBUMS.user_album, dependents: [{ table: "user_album_photo", column: "album_id" }] },
  auto_album: { table: "auto_album", dependents: [{ table: "auto_album_photo", column: "album_id" }] },
  thing_album: { table: "thing_album", dependents: [] },
  place_album: { table: "place_album", dependents: [] },
  tag_album: { table: "tag_album", dependents: [] },
};

export function scheduleReseedSql(entity: SyncEntity): SQL[] {
  return [
    sql`UPDATE sync_state SET cursor_id = NULL, cursor_modified = NULL, status = 'idle', sweep = ${SWEPT[entity] ? 1 : 0}
        WHERE entity = ${entity}`,
    sql`DELETE FROM sync_seen WHERE entity = ${entity}`,
  ];
}

export async function scheduleReseed(db: AppDatabase, entity: SyncEntity): Promise<void> {
  await runBatch(db, scheduleReseedSql(entity));
}

export function recordSeenSql(entity: SyncEntity, ids: readonly (string | number)[]): SQL[] {
  if (ids.length === 0 || !SWEPT[entity]) return [];
  return [
    sql`INSERT OR IGNORE INTO sync_seen (entity, id)
        SELECT ${entity}, CAST(value AS TEXT) FROM json_each(${JSON.stringify(ids)})
        WHERE EXISTS (SELECT 1 FROM sync_state WHERE entity = ${entity} AND sweep = 1)`,
  ];
}

export async function sweepUnseen(db: AppDatabase, entity: SyncEntity): Promise<void> {
  const swept = SWEPT[entity];
  if (!swept) return;
  const sweeping = sql`EXISTS (SELECT 1 FROM sync_state WHERE entity = ${entity} AND sweep = 1)`;
  const keep = swept.keep ? sql` AND NOT (${sql.raw(swept.keep)})` : sql``;
  const unseen = sql`CAST(id AS TEXT) NOT IN (SELECT id FROM sync_seen WHERE entity = ${entity})${keep}`;
  const gone = sql`SELECT id FROM ${sql.raw(swept.table)} WHERE ${unseen}`;
  await runBatch(db, [
    ...swept.dependents.map(
      (d) => sql`DELETE FROM ${sql.raw(d.table)} WHERE ${sweeping} AND ${sql.raw(d.column)} IN (${gone})`
    ),
    sql`DELETE FROM ${sql.raw(swept.table)} WHERE ${sweeping} AND ${unseen}`,
    sql`DELETE FROM sync_seen WHERE entity = ${entity}`,
    sql`UPDATE sync_state SET sweep = 0 WHERE entity = ${entity}`,
  ]);
}

export async function localDataAccount(db: AppDatabase): Promise<string | null> {
  return await getMeta(db, META_ACCOUNT);
}

export async function markLogoutPending(db: AppDatabase, now = Date.now()): Promise<void> {
  await setMeta(db, META_LOGOUT_PENDING, "1", now);
}

export async function logoutPending(db: AppDatabase): Promise<boolean> {
  return (await getMeta(db, META_LOGOUT_PENDING)) !== null;
}

export type WipeOptions = { account?: string | null; keepLogoutPending?: boolean; now?: number };

export async function wipeLocalData(
  db: AppDatabase,
  { account = null, keepLogoutPending = false, now = Date.now() }: WipeOptions = {}
): Promise<void> {
  const tables = await db.all<{ name: string }>(
    sql`SELECT name FROM sqlite_master
        WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '%\\_fts%' ESCAPE '\\'
          AND name <> ${MIGRATIONS_TABLE}`
  );
  await runBatch(db, [
    ...tables.map(({ name }) => sql`DELETE FROM ${sql.identifier(name)} WHERE true`),
    sql`DELETE FROM local_asset_fts WHERE true`,
    sql`DELETE FROM local_text_fts WHERE true`,
    ...(account === null
      ? []
      : [sql`INSERT INTO app_meta (key, value, updated_at) VALUES (${META_ACCOUNT}, ${account}, ${now})`]),
    ...(keepLogoutPending
      ? [sql`INSERT INTO app_meta (key, value, updated_at) VALUES (${META_LOGOUT_PENDING}, ${"1"}, ${now})`]
      : []),
  ]);
}
