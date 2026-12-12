import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import { isScreenshot } from "../screenshots";
import type { AppDatabase } from "../types";
import { chunk, inList } from "../writers";
import { libraryScope } from "./library";

const FLAG_CHUNK = 500;

export const LOCAL_TRASH_DAYS = 30;
export const LOCAL_TRASH_MS = LOCAL_TRASH_DAYS * 24 * 60 * 60 * 1000;

async function changedIds(db: AppDatabase, ids: readonly string[], update: (part: readonly string[]) => SQL): Promise<string[]> {
  const out: string[] = [];
  for (const part of chunk([...new Set(ids)], FLAG_CHUNK)) {
    const rows = await db.all<{ id: string }>(update(part));
    out.push(...rows.map((r) => r.id));
  }
  return out;
}

export function setLocalHidden(db: AppDatabase, ids: readonly string[], hidden: boolean): Promise<string[]> {
  const value = hidden ? 1 : 0;
  return changedIds(db, ids, (part) => sql`UPDATE local_asset SET hidden = ${value}, flag_sync = flag_sync | ${HIDDEN_BIT} WHERE id IN (${inList(part)}) AND hidden <> ${value} RETURNING id`);
}

export function setLocalArchived(db: AppDatabase, ids: readonly string[], archived: boolean): Promise<string[]> {
  const value = archived ? 1 : 0;
  return changedIds(db, ids, (part) => sql`UPDATE local_asset SET archived = ${value}, flag_sync = flag_sync | ${ARCHIVED_BIT} WHERE id IN (${inList(part)}) AND archived <> ${value} RETURNING id`);
}

export function trashLocalAssets(db: AppDatabase, ids: readonly string[], now = Date.now()): Promise<string[]> {
  return changedIds(
    db,
    ids,
    (part) => sql`UPDATE local_asset SET trashed_at = ${now} WHERE id IN (${inList(part)}) AND trashed_at IS NULL RETURNING id`
  );
}

export function restoreLocalAssets(db: AppDatabase, ids: readonly string[]): Promise<string[]> {
  return changedIds(
    db,
    ids,
    (part) => sql`UPDATE local_asset SET trashed_at = NULL WHERE id IN (${inList(part)}) AND trashed_at IS NOT NULL RETURNING id`
  );
}

export const HIDDEN_BIT = 1;
export const ARCHIVED_BIT = 2;

export type FlagToSync = { id: string; hash: string | null; hidden: number; archived: number; flag_sync: number };

export async function markSetFlagsForSync(db: AppDatabase, ids: readonly string[]): Promise<void> {
  for (const part of chunk([...new Set(ids)], FLAG_CHUNK)) {
    await db.run(
      sql`UPDATE local_asset SET flag_sync = flag_sync | (hidden * ${HIDDEN_BIT}) | (archived * ${ARCHIVED_BIT})
          WHERE id IN (${inList(part)}) AND (hidden = 1 OR archived = 1)`
    );
  }
}

export function flagsToSync(db: AppDatabase, after: string | null, limit: number): Promise<FlagToSync[]> {
  return db.all<FlagToSync>(
    sql`SELECT id, hash, hidden, archived, flag_sync FROM local_asset
        WHERE flag_sync <> 0 AND id > ${after ?? ""} ORDER BY id LIMIT ${limit}`
  );
}

export async function flagsQueued(db: AppDatabase, row: FlagToSync): Promise<void> {
  await runBatch(db, [
    sql`UPDATE local_asset SET flag_sync = flag_sync & ${~HIDDEN_BIT}
        WHERE id = ${row.id} AND ${row.flag_sync & HIDDEN_BIT} <> 0 AND hidden = ${row.hidden}`,
    sql`UPDATE local_asset SET flag_sync = flag_sync & ${~ARCHIVED_BIT}
        WHERE id = ${row.id} AND ${row.flag_sync & ARCHIVED_BIT} <> 0 AND archived = ${row.archived}`,
  ]);
}

export type TrashedLocalAsset = { id: string; uri: string; trashed_at: number };
export type TrashClaim = TrashedLocalAsset & { size_bytes: number | null; modified_at: number | null };

export async function trashedLocalAsset(db: AppDatabase, id: string): Promise<TrashClaim | null> {
  const row = await db.get<TrashClaim | undefined>(
    sql`SELECT id, uri, trashed_at, size_bytes, modified_at FROM local_asset
        WHERE id = ${id} AND trashed_at IS NOT NULL AND uri IS NOT NULL`
  );
  return row ?? null;
}

export async function clearTrashMark(db: AppDatabase, uri: string): Promise<void> {
  await db.run(sql`UPDATE local_asset SET trashed_at = NULL WHERE uri = ${uri}`);
}

export const CLOCK_SLACK_MS = 24 * 60 * 60 * 1000;

export async function trashMarkedAfter(db: AppDatabase, now: number): Promise<boolean> {
  const row = await db.get<{ n: number } | undefined>(
    sql`SELECT COUNT(*) AS n FROM local_asset WHERE trashed_at > ${now} AND trashed_at <= ${now + CLOCK_SLACK_MS}`
  );
  return (row?.n ?? 0) > 0;
}

export function localTrash(db: AppDatabase): Promise<TrashedLocalAsset[]> {
  return db.all<TrashedLocalAsset>(
    sql`SELECT la.id AS id, la.uri AS uri, la.trashed_at AS trashed_at FROM local_asset la
        WHERE la.trashed_at IS NOT NULL AND la.uri IS NOT NULL AND ${libraryScope({})}
        ORDER BY la.trashed_at, la.id`
  );
}

export type TrashCursor = { trashedAt: number; id: string };

export function expiredLocalTrash(
  db: AppDatabase,
  now = Date.now(),
  limit = 200,
  after: TrashCursor | null = null
): Promise<TrashedLocalAsset[]> {
  const past = after === null ? sql`1 = 1` : sql`(la.trashed_at, la.id) > (${after.trashedAt}, ${after.id})`;
  return db.all<TrashedLocalAsset>(
    sql`SELECT la.id AS id, la.uri AS uri, la.trashed_at AS trashed_at FROM local_asset la
        WHERE la.trashed_at IS NOT NULL AND la.trashed_at <= ${now - LOCAL_TRASH_MS} AND la.uri IS NOT NULL
          AND ${past} AND ${libraryScope({})}
        ORDER BY la.trashed_at, la.id LIMIT ${limit}`
  );
}

export async function localTrashCount(db: AppDatabase): Promise<number> {
  const row = await db.get<{ n: number } | undefined>(
    sql`SELECT COUNT(*) AS n FROM local_asset la WHERE la.trashed_at IS NOT NULL AND ${libraryScope({})}`
  );
  return row?.n ?? 0;
}

type ScreenshotInput = {
  id: string;
  uri: string;
  camera_model: string | null;
  aperture: number | null;
  iso: number | null;
  focal_length: number | null;
  latitude: number | null;
  longitude: number | null;
};

export const unclassifiedScreenshots = (limit: number): SQL =>
  sql`SELECT id, uri, COALESCE(NULLIF(camera_model, ''), camera) AS camera_model, aperture, iso, focal_length, latitude, longitude
      FROM local_asset INDEXED BY idx_local_asset_unclassified
      WHERE screenshot IS NULL AND uri IS NOT NULL AND meta_state IN ('done', 'failed')
      LIMIT ${limit}`;

export async function classifyScreenshots(db: AppDatabase, limit = 500): Promise<number> {
  const rows = await db.all<ScreenshotInput>(unclassifiedScreenshots(limit));
  if (rows.length === 0) return 0;
  await runBatch(
    db,
    rows.map((r) => {
      const value = isScreenshot({
        path: r.uri,
        cameraModel: r.camera_model,
        aperture: r.aperture,
        iso: r.iso,
        focalLength: r.focal_length,
        latitude: r.latitude,
        longitude: r.longitude,
      })
        ? 1
        : 0;
      return sql`UPDATE local_asset SET screenshot = ${value}
            WHERE id = ${r.id} AND screenshot IS NULL AND uri IS ${r.uri} AND meta_state IN ('done', 'failed')
              AND COALESCE(NULLIF(camera_model, ''), camera) IS ${r.camera_model} AND aperture IS ${r.aperture} AND iso IS ${r.iso}
              AND focal_length IS ${r.focal_length} AND latitude IS ${r.latitude} AND longitude IS ${r.longitude}`;
    })
  );
  return rows.length;
}
