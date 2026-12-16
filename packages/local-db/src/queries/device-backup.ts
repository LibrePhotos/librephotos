import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import { runWrite } from "../database";
import { HASH_STATE_ICLOUD, HASH_STATE_ON_UPLOAD } from "../schema";
import type { AppDatabase } from "../types";
import { getMeta, getMetaNumber, setMeta } from "./app-meta";
import { LOCAL_FIRST, MAX_ATTEMPTS } from "./upload-queue";

export const SHARED_UPLOADS_ALBUM_ID = "__shared_uploads__";

export const META_MEDIA_SCAN_PASS = "media_scan_pass";
export const META_MEDIA_DIFF_REQUESTS = "media_diff_requests";
export const META_MEDIA_DIFF_SERVED = "media_diff_served";
export const META_MEDIA_DIFF_DONE_AT = "media_diff_done_at";
export const META_SERVER_INSTANCE = "server_instance";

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

export async function albumMembersNotSeen(
  db: AppDatabase,
  albumId: string,
  round: number,
  limit: number
): Promise<string[]> {
  const rows = await db.all<{ id: string }>(
    sql`SELECT asset_id AS id FROM local_album_asset
        WHERE album_id = ${albumId} AND (seen_round IS NULL OR seen_round <> ${round})
        ORDER BY asset_id LIMIT ${limit}`
  );
  return rows.map((r) => r.id);
}

export async function getMediaScanPass(db: AppDatabase): Promise<string | null> {
  return await getMeta(db, META_MEDIA_SCAN_PASS);
}

export async function setMediaScanPass(db: AppDatabase, pass: string, now = Date.now()): Promise<void> {
  await setMeta(db, META_MEDIA_SCAN_PASS, pass, now);
}

export type MediaDiffState = { requests: number; served: number; doneAt: number | null };

export async function getMediaDiffState(db: AppDatabase): Promise<MediaDiffState> {
  return {
    requests: (await getMetaNumber(db, META_MEDIA_DIFF_REQUESTS)) ?? 0,
    served: (await getMetaNumber(db, META_MEDIA_DIFF_SERVED)) ?? 0,
    doneAt: await getMetaNumber(db, META_MEDIA_DIFF_DONE_AT),
  };
}

function putMeta(key: string, value: number, now: number): SQL {
  return sql`INSERT INTO app_meta (key, value, updated_at) VALUES (${key}, ${String(value)}, ${now})
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`;
}

export async function finishMediaScanPass(
  db: AppDatabase,
  diff: { startedAt: number; requests: number } | null,
  now = Date.now()
): Promise<void> {
  await runBatch(db, [
    sql`DELETE FROM app_meta WHERE key = ${META_MEDIA_SCAN_PASS}`,
    ...(diff == null
      ? []
      : [putMeta(META_MEDIA_DIFF_DONE_AT, diff.startedAt, now), putMeta(META_MEDIA_DIFF_SERVED, diff.requests, now)]),
  ]);
}

export async function requestMediaDiff(db: AppDatabase, now = Date.now()): Promise<void> {
  await db.run(
    sql`INSERT INTO app_meta (key, value, updated_at) VALUES (${META_MEDIA_DIFF_REQUESTS}, '1', ${now})
        ON CONFLICT(key) DO UPDATE SET value = CAST(CAST(app_meta.value AS INTEGER) + 1 AS TEXT), updated_at = excluded.updated_at`
  );
}

function maySend(assetId: SQL): SQL {
  return sql`(EXISTS (SELECT 1 FROM local_album_asset laa
                      WHERE laa.asset_id = ${assetId} AND laa.album_id = ${SHARED_UPLOADS_ALBUM_ID})
              OR (EXISTS (SELECT 1 FROM local_album_asset laa JOIN local_album l ON l.id = laa.album_id
                          WHERE laa.asset_id = ${assetId} AND l.backup_selection = 1)
                  AND NOT EXISTS (SELECT 1 FROM local_album_asset laa JOIN local_album l ON l.id = laa.album_id
                                  WHERE laa.asset_id = ${assetId} AND l.backup_selection = 2)))`;
}

function forgetBackupOfOldBytes(assetId: string, hash: string | null): SQL {
  const notOnServer =
    hash == null ? sql`` : sql`AND NOT EXISTS (SELECT 1 FROM remote_photo rp WHERE rp.image_hash = ${hash})`;
  return sql`DELETE FROM upload_queue
             WHERE asset_id = ${assetId} AND state IN ('done', 'skipped_exists')
               AND EXISTS (SELECT 1 FROM local_asset la
                           WHERE la.id = ${assetId} AND la.hash IS NULL
                             AND (${hash} IS NULL OR la.uploaded_hash IS NOT ${hash}))
               ${notOnServer}`;
}

export async function linkedAlbumsMissingFrom(db: AppDatabase, presentIds: readonly string[]): Promise<string[]> {
  const notPresent = presentIds.length > 0 ? sql`AND l.id NOT IN (${idList(presentIds)})` : sql``;
  const rows = await db.all<{ id: string }>(
    sql`SELECT l.id AS id FROM local_album l
        WHERE l.source = 'device' AND substr(l.id, 1, 2) <> '__' ${notPresent}
          AND EXISTS (SELECT 1 FROM local_album_asset laa WHERE laa.album_id = l.id)
        ORDER BY l.id`
  );
  return rows.map((r) => r.id);
}

export async function unlinkVanishedAlbum(db: AppDatabase, albumId: string): Promise<string[]> {
  const rows = await db.all<{ asset_id: string }>(
    sql`DELETE FROM local_album_asset WHERE album_id = ${albumId} RETURNING asset_id`
  );
  return rows.map((r) => r.asset_id);
}

function forgetUploadsSql(): SQL[] {
  return [
    sql`DELETE FROM upload_queue WHERE state IN ('done', 'skipped_exists')`,
    sql`UPDATE local_asset SET uploaded_hash = NULL WHERE uploaded_hash IS NOT NULL`,
  ];
}

export async function forgetUploads(db: AppDatabase): Promise<void> {
  await runBatch(db, forgetUploadsSql());
}

export async function adoptServerInstance(db: AppDatabase, instance: string, now = Date.now()): Promise<boolean> {
  const known = await getMeta(db, META_SERVER_INSTANCE);
  if (known === instance) return false;
  await runBatch(db, [
    ...(known == null ? [] : forgetUploadsSql()),
    sql`INSERT INTO app_meta (key, value, updated_at) VALUES (${META_SERVER_INSTANCE}, ${instance}, ${now})
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ]);
  return known != null;
}

export function rememberServerCopiesSql(hashes: SQL): SQL {
  return sql`UPDATE local_asset SET uploaded_hash = hash
             WHERE hash IN (${hashes}) AND uploaded_hash IS NOT hash`;
}

export function rememberDeletedServerCopiesSql(photoIds: readonly string[]): SQL[] {
  if (photoIds.length === 0) return [];
  return [
    rememberServerCopiesSql(
      sql`SELECT image_hash FROM remote_photo WHERE id IN (SELECT value FROM json_each(${JSON.stringify(photoIds)}))`
    ),
  ];
}

export async function uploadedHashOf(db: AppDatabase, assetId: string): Promise<string | null> {
  const row = await db.get<{ uploaded_hash: string | null } | undefined>(
    sql`SELECT uploaded_hash FROM local_asset WHERE id = ${assetId}`
  );
  return row?.uploaded_hash ?? null;
}

export async function rememberUploadedHash(db: AppDatabase, assetId: string, hash: string): Promise<void> {
  await db.run(sql`UPDATE local_asset SET uploaded_hash = ${hash} WHERE id = ${assetId}`);
}

export async function settleUnchangedUpload(db: AppDatabase, assetId: string, now: number): Promise<void> {
  await db.run(
    sql`UPDATE upload_queue SET state = 'done', progress = 1, last_error = NULL, next_attempt_at = NULL,
               server_ready_at = ${now}
        WHERE asset_id = ${assetId}`
  );
}

export const ALBUM_UNKNOWN = "album_unknown";
export const ALBUM_UNKNOWN_RETRY_MS = 15 * 60 * 1000;
export const ACCESS_LOST = "access_lost";
export const ACCESS_LOST_RETRY_MS = 15 * 60 * 1000;

export type UploadHold = typeof ALBUM_UNKNOWN | typeof ACCESS_LOST;

const HOLD_RETRY_MS: Record<UploadHold, number> = {
  [ALBUM_UNKNOWN]: ALBUM_UNKNOWN_RETRY_MS,
  [ACCESS_LOST]: ACCESS_LOST_RETRY_MS,
};

async function holdUpload(db: AppDatabase, assetId: string, hold: UploadHold, now: number): Promise<void> {
  await db.run(
    sql`UPDATE upload_queue SET state = 'pending', progress = 0, last_error = ${hold},
               next_attempt_at = ${now + HOLD_RETRY_MS[hold]}
        WHERE asset_id = ${assetId}`
  );
}

export async function holdUploadForAlbum(db: AppDatabase, assetId: string, now: number): Promise<void> {
  await holdUpload(db, assetId, ALBUM_UNKNOWN, now);
}

export async function holdUploadForAccess(db: AppDatabase, assetId: string, now: number): Promise<void> {
  await holdUpload(db, assetId, ACCESS_LOST, now);
}

export async function heldUploadCount(db: AppDatabase, hold: UploadHold = ALBUM_UNKNOWN): Promise<number> {
  const row = await db.get<{ c: number }>(
    sql`SELECT COUNT(*) AS c FROM upload_queue WHERE state = 'pending' AND last_error = ${hold}`
  );
  return row.c;
}

export async function releaseHeldUploads(db: AppDatabase): Promise<void> {
  await db.run(
    sql`UPDATE upload_queue SET last_error = NULL, next_attempt_at = NULL
        WHERE state = 'pending' AND last_error IN (${ALBUM_UNKNOWN}, ${ACCESS_LOST})`
  );
}

export async function storeAssetHash(db: AppDatabase, assetId: string, hash: string, now: number): Promise<void> {
  await runBatch(db, [
    forgetBackupOfOldBytes(assetId, hash),
    sql`UPDATE local_asset SET hash = ${hash}, hashed_at = ${now}, hash_state = NULL WHERE id = ${assetId}`,
  ]);
}

export async function deferAssetHash(
  db: AppDatabase,
  assetId: string,
  state: typeof HASH_STATE_ICLOUD | typeof HASH_STATE_ON_UPLOAD = HASH_STATE_ICLOUD
): Promise<void> {
  await runBatch(db, [
    forgetBackupOfOldBytes(assetId, null),
    sql`UPDATE local_asset SET hash_state = ${state} WHERE id = ${assetId}`,
  ]);
}

export async function isUploadSelected(db: AppDatabase, assetId: string): Promise<boolean> {
  const row = await db.get<{ ok: number }>(sql`SELECT ${maySend(sql`${assetId}`)} AS ok`);
  return row.ok === 1;
}

export async function beginSelectedUpload(db: AppDatabase, assetId: string): Promise<boolean> {
  const { changes } = await runWrite(
    db,
    sql`UPDATE upload_queue SET state = 'uploading', progress = 0
        WHERE asset_id = ${assetId} AND ${maySend(sql`${assetId}`)}`
  );
  return changes > 0;
}

export async function withdrawUnselectedUpload(db: AppDatabase, assetId: string): Promise<boolean> {
  const { changes } = await runWrite(
    db,
    sql`DELETE FROM upload_queue
        WHERE asset_id = ${assetId} AND state NOT IN ('done', 'skipped_exists') AND NOT ${maySend(sql`${assetId}`)}`
  );
  return changes > 0;
}

export async function withdrawUnselectedUploads(db: AppDatabase): Promise<number> {
  const { changes } = await runWrite(
    db,
    sql`DELETE FROM upload_queue
        WHERE state IN ('pending', 'failed') AND NOT ${maySend(sql`upload_queue.asset_id`)}`
  );
  return changes;
}

export async function excludedAlbumIds(db: AppDatabase): Promise<string[]> {
  return (await db.all<{ id: string }>(sql`SELECT id FROM local_album WHERE backup_selection = 2 ORDER BY id`)).map(
    (r) => r.id
  );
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
          AND (la.hash IS NOT NULL OR la.hash_state IN (${HASH_STATE_ICLOUD}, ${HASH_STATE_ON_UPLOAD}))
          AND NOT EXISTS (
            SELECT 1 FROM job_queue j
            WHERE j.dedupe_key = 'upload_asset:' || uq.asset_id AND j.state IN ('pending', 'running')
          )
        ORDER BY ${LOCAL_FIRST}, uq.enqueued_at ASC, uq.asset_id ASC
        LIMIT ${limit}`
  );
  return rows.map((r) => r.asset_id);
}
