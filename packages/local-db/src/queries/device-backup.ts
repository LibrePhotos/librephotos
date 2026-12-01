import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import { HASH_STATE_ICLOUD } from "../schema";
import type { AppDatabase } from "../types";
import { getMeta, setMeta } from "./app-meta";
import { LOCAL_FIRST, MAX_ATTEMPTS } from "./upload-queue";

export const SHARED_UPLOADS_ALBUM_ID = "__shared_uploads__";

export const META_MEDIA_SCAN_PASS = "media_scan_pass";
export const META_MEDIA_DIFF_REQUESTED_AT = "media_diff_requested_at";
export const META_MEDIA_DIFF_DONE_AT = "media_diff_done_at";

function idList(ids: readonly string[]): SQL {
  return sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `
  );
}

export type AlbumAssetState = { modified: number; seen: boolean };

export async function albumAssetStates(
  db: AppDatabase,
  albumId: string,
  ids: readonly string[],
  round: number,
  chunkSize = 400
): Promise<Map<string, AlbumAssetState>> {
  const out = new Map<string, AlbumAssetState>();
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    if (chunk.length === 0) continue;
    const rows = await db.all<{ id: string; modified_at: number | null; seen_round: number | null }>(
      sql`SELECT la.id AS id, la.modified_at AS modified_at, laa.seen_round AS seen_round
          FROM local_album_asset laa JOIN local_asset la ON la.id = laa.asset_id
          WHERE laa.album_id = ${albumId} AND la.id IN (${idList(chunk)})`
    );
    for (const r of rows) out.set(r.id, { modified: r.modified_at ?? 0, seen: r.seen_round === round });
  }
  return out;
}

export async function markAlbumAssetsSeen(
  db: AppDatabase,
  albumId: string,
  ids: readonly string[],
  round: number,
  chunkSize = 400
): Promise<void> {
  const statements: SQL[] = [];
  for (let i = 0; i < ids.length; i += chunkSize) {
    const chunk = ids.slice(i, i + chunkSize);
    if (chunk.length === 0) continue;
    statements.push(
      sql`UPDATE local_album_asset SET seen_round = ${round} WHERE album_id = ${albumId} AND asset_id IN (${idList(chunk)})`
    );
  }
  if (statements.length > 0) await runBatch(db, statements);
}

export async function albumMembersNotSeen(db: AppDatabase, albumId: string, round: number): Promise<string[]> {
  const rows = await db.all<{ id: string }>(
    sql`SELECT asset_id AS id FROM local_album_asset
        WHERE album_id = ${albumId} AND (seen_round IS NULL OR seen_round <> ${round})`
  );
  return rows.map((r) => r.id);
}

export async function getMediaScanPass(db: AppDatabase): Promise<string | null> {
  return await getMeta(db, META_MEDIA_SCAN_PASS);
}

export async function setMediaScanPass(db: AppDatabase, pass: string, now = Date.now()): Promise<void> {
  await setMeta(db, META_MEDIA_SCAN_PASS, pass, now);
}

export async function finishMediaScanPass(db: AppDatabase, diffStartedAt: number | null, now = Date.now()): Promise<void> {
  await runBatch(db, [
    sql`DELETE FROM app_meta WHERE key = ${META_MEDIA_SCAN_PASS}`,
    ...(diffStartedAt == null
      ? []
      : [
          sql`INSERT INTO app_meta (key, value, updated_at) VALUES (${META_MEDIA_DIFF_DONE_AT}, ${String(diffStartedAt)}, ${now})
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        ]),
  ]);
}

export async function requestMediaDiff(db: AppDatabase, now = Date.now()): Promise<void> {
  await setMeta(db, META_MEDIA_DIFF_REQUESTED_AT, String(now), now);
}

function selectedForBackup(assetId: string): SQL {
  return sql`EXISTS (SELECT 1 FROM local_album_asset laa JOIN local_album l ON l.id = laa.album_id
                     WHERE laa.asset_id = ${assetId} AND l.backup_selection = 1)
             AND NOT EXISTS (SELECT 1 FROM local_album_asset laa JOIN local_album l ON l.id = laa.album_id
                             WHERE laa.asset_id = ${assetId} AND l.backup_selection = 2)`;
}

function rependEditedBackup(assetId: string, hash: string | null, now: number): SQL {
  const notOnServer =
    hash == null
      ? sql`AND EXISTS (SELECT 1 FROM local_asset la WHERE la.id = ${assetId} AND la.modified_at > upload_queue.enqueued_at)`
      : sql`AND NOT EXISTS (SELECT 1 FROM remote_photo rp WHERE rp.image_hash = ${hash})`;
  return sql`UPDATE upload_queue
             SET state = 'pending', progress = 0, attempts = 0, last_error = NULL, next_attempt_at = NULL,
                 server_photo_id = NULL, server_ready_at = NULL, upload_id = NULL, upload_offset = 0,
                 enqueued_at = ${now}
             WHERE asset_id = ${assetId} AND state IN ('done', 'skipped_exists')
               AND EXISTS (SELECT 1 FROM local_asset la WHERE la.id = ${assetId} AND la.hash IS NULL)
               AND ${selectedForBackup(assetId)}
               ${notOnServer}`;
}

export async function storeAssetHash(db: AppDatabase, assetId: string, hash: string, now: number): Promise<void> {
  await runBatch(db, [
    rependEditedBackup(assetId, hash, now),
    sql`UPDATE local_asset SET hash = ${hash}, hashed_at = ${now}, hash_state = NULL WHERE id = ${assetId}`,
  ]);
}

export async function deferAssetHash(db: AppDatabase, assetId: string, now = Date.now()): Promise<void> {
  await runBatch(db, [
    rependEditedBackup(assetId, null, now),
    sql`UPDATE local_asset SET hash_state = ${HASH_STATE_ICLOUD} WHERE id = ${assetId}`,
  ]);
}

export async function isSharedUpload(db: AppDatabase, assetId: string): Promise<boolean> {
  const row = await db.get<{ x: number } | undefined>(
    sql`SELECT 1 AS x FROM local_album_asset WHERE album_id = ${SHARED_UPLOADS_ALBUM_ID} AND asset_id = ${assetId}`
  );
  return row != null;
}

export type UploadScope = "all" | "shared";

export async function uploadWindowCandidates(
  db: AppDatabase,
  now: number,
  limit: number,
  scope: UploadScope
): Promise<string[]> {
  const sharedOnly =
    scope === "shared"
      ? sql`AND EXISTS (SELECT 1 FROM local_album_asset laa
                        WHERE laa.asset_id = uq.asset_id AND laa.album_id = ${SHARED_UPLOADS_ALBUM_ID})`
      : sql``;
  const rows = await db.all<{ asset_id: string }>(
    sql`SELECT uq.asset_id AS asset_id
        FROM upload_queue uq JOIN local_asset la ON la.id = uq.asset_id
        WHERE (uq.state = 'pending' OR (uq.state = 'failed' AND uq.attempts < ${MAX_ATTEMPTS}))
          AND (uq.next_attempt_at IS NULL OR uq.next_attempt_at <= ${now})
          ${sharedOnly}
          AND (la.hash IS NOT NULL OR la.hash_state = ${HASH_STATE_ICLOUD})
          AND NOT EXISTS (
            SELECT 1 FROM job_queue j
            WHERE j.dedupe_key = 'upload_asset:' || uq.asset_id AND j.state IN ('pending', 'running')
          )
        ORDER BY ${LOCAL_FIRST}, uq.enqueued_at ASC, uq.asset_id ASC
        LIMIT ${limit}`
  );
  return rows.map((r) => r.asset_id);
}
