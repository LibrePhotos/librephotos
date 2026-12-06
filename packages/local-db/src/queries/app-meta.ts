/**
 * app_meta key/value accessors — app-level sync metadata that isn't per-entity
 * (last-seen favorite_min_rating, last integrity snapshot). See schema.ts.
 */
import { sql } from "drizzle-orm";
import type { AppDatabase } from "../types";

export async function getMeta(db: AppDatabase, key: string): Promise<string | null> {
  const row = await db.get<{ value: string | null } | undefined>(sql`SELECT value FROM app_meta WHERE key = ${key}`);
  return row?.value ?? null;
}

export async function setMeta(db: AppDatabase, key: string, value: string, now = Date.now()): Promise<void> {
  await db.run(
    sql`INSERT INTO app_meta (key, value, updated_at) VALUES (${key}, ${value}, ${now})
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  );
}

export async function getMetaEntry(
  db: AppDatabase,
  key: string
): Promise<{ value: string | null; updatedAt: number | null } | null> {
  const row = await db.get<{ value: string | null; updated_at: number | null } | undefined>(
    sql`SELECT value, updated_at FROM app_meta WHERE key = ${key}`
  );
  return row ? { value: row.value, updatedAt: row.updated_at } : null;
}

export async function deleteMetaWithoutAsset(db: AppDatabase, prefix: string): Promise<number> {
  const rows = await db.all<{ key: string }>(
    sql`DELETE FROM app_meta WHERE substr(key, 1, ${prefix.length}) = ${prefix}
          AND NOT EXISTS (SELECT 1 FROM local_asset la WHERE la.id = substr(app_meta.key, ${prefix.length + 1}))
        RETURNING key`
  );
  return rows.length;
}

export async function getMetaNumber(db: AppDatabase, key: string): Promise<number | null> {
  const raw = await getMeta(db, key);
  if (raw == null) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export async function setMetaNumber(db: AppDatabase, key: string, value: number, now = Date.now()): Promise<void> {
  await setMeta(db, key, String(value), now);
}

/** Known app_meta keys (avoids magic strings across the sync engine). */
export const META_FAVORITE_MIN_RATING = "favorite_min_rating";
export const META_LAST_INTEGRITY = "last_integrity";
export const META_ACCOUNT = "account";
export const META_LOGOUT_PENDING = "logout_pending";
