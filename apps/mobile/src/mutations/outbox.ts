/**
 * Outbox table ops (doc 03 §6). Pure SQL over the `outbox` table — no expo, no
 * network. The mutation actions (./actions) enqueue rows inside the same
 * transaction as the optimistic mirror write; the replay engine
 * (sync/outbox/replay) drains them FIFO through the api-client.
 *
 * State machine (mirrors the upload queue, doc 03 §5):
 *
 *   pending → inflight → (success ⇒ row deleted)
 *                     ↘ 4xx      ⇒ row dropped (+ sync_log + toast)
 *                     ↘ network  ⇒ failed (backoff) → pending (retry window)
 *
 * Crash-safety: a row left `inflight` by a killed process is reclaimed to
 * `pending` once it is older than a threshold, so replay never wedges.
 */
import { sql, type SQL } from "drizzle-orm";
import {
  captionSentSql,
  forgetPhotoDetailSql,
  forgetSettledPhotoEditsSql,
  forgetTempAlbumSql,
  isPhotoEditKind,
  revertPhotoEditSql,
  scheduleReseedSql,
  runBatch,
  type AppDatabase,
  type SyncEntity,
} from "@librephotos/local-db";
import { isArray, isRecord, parseJson } from "@/lib/guards";
import { OUTBOX_SCHEMAS, type OutboxKind, type OutboxPayload, type OutboxRow } from "./types";

export const MAX_ATTEMPTS = 8;
/** Backoff base (ms): delay = base * 2^attempts. */
export const BACKOFF_BASE_MS = 15_000;
/** An `inflight` row older than this (ms) is presumed crashed and reclaimed. */
export const INFLIGHT_STALE_MS = 60_000;

export function backoffDelay(attempts: number, base = BACKOFF_BASE_MS): number {
  return base * 2 ** Math.max(0, attempts);
}

/**
 * Validate + insert one outbox row. Runs inside the caller's transaction (the
 * optimistic mirror write) so the row and the write commit atomically — a
 * failed validation throws and rolls both back. Returns the new row id.
 */
export function enqueueOutboxSql<K extends OutboxKind>(kind: K, payload: OutboxPayload<K>, now = Date.now()): SQL {
  const parsed = OUTBOX_SCHEMAS[kind].parse(payload);
  return sql`INSERT INTO outbox (created_at, kind, payload, state, attempts)
             VALUES (${now}, ${kind}, ${JSON.stringify(parsed)}, 'pending', 0)
             RETURNING id`;
}

export async function enqueueOutbox<K extends OutboxKind>(
  db: AppDatabase,
  kind: K,
  payload: OutboxPayload<K>,
  now = Date.now()
): Promise<number> {
  const row = await db.get<{ id: number } | undefined>(enqueueOutboxSql(kind, payload, now));
  if (!row) throw new Error("outbox insert returned no id");
  return row.id;
}

export async function pendingOutboxCount(db: AppDatabase): Promise<number> {
  const row = await db.get<{ c: number }>(
    sql`SELECT COUNT(*) AS c FROM outbox WHERE state IN ('pending', 'failed', 'inflight')`
  );
  return row.c;
}

export async function liveOutboxCount(db: AppDatabase, kind: OutboxKind): Promise<number> {
  const row = await db.get<{ c: number }>(
    sql`SELECT COUNT(*) AS c FROM outbox WHERE kind = ${kind} AND state IN ('pending', 'failed', 'inflight')`
  );
  return row.c;
}

export async function parkedOutboxCount(db: AppDatabase, kind: OutboxKind): Promise<number> {
  const row = await db.get<{ c: number }>(
    sql`SELECT COUNT(*) AS c FROM outbox WHERE kind = ${kind} AND state = 'failed' AND attempts >= ${MAX_ATTEMPTS}`
  );
  return row.c;
}

export type OutboxSummary = { pending: number; inflight: number; failed: number; parked: number; total: number };

export const EMPTY_OUTBOX_SUMMARY: OutboxSummary = Object.freeze({ pending: 0, inflight: 0, failed: 0, parked: 0, total: 0 });

export async function outboxSummary(db: AppDatabase): Promise<OutboxSummary> {
  const rows = await db.all<{ state: string; c: number; parked: number }>(
    sql`SELECT state, COUNT(*) AS c, SUM(attempts >= ${MAX_ATTEMPTS}) AS parked FROM outbox GROUP BY state`
  );
  const s: OutboxSummary = { pending: 0, inflight: 0, failed: 0, parked: 0, total: 0 };
  for (const r of rows) {
    if (r.state === "pending") s.pending = r.c;
    else if (r.state === "inflight") s.inflight = r.c;
    else if (r.state === "failed") {
      s.failed = r.c;
      s.parked = r.parked;
    }
    s.total += r.c;
  }
  return s;
}

/**
 * Reclaim rows stuck `inflight` past the stale threshold (a crash mid-replay).
 * Returns the number reclaimed. Called once at the start of a replay pass.
 */
export async function reclaimStaleInflight(
  db: AppDatabase,
  now = Date.now(),
  staleMs = INFLIGHT_STALE_MS
): Promise<number> {
  const cutoff = now - staleMs;
  const before = (
    await db.get<{ c: number }>(
      sql`SELECT COUNT(*) AS c FROM outbox WHERE state = 'inflight' AND (inflight_at IS NULL OR inflight_at <= ${cutoff})`
    )
  ).c;
  await db.run(
    sql`UPDATE outbox SET state = 'pending', inflight_at = NULL
        WHERE state = 'inflight' AND (inflight_at IS NULL OR inflight_at <= ${cutoff})`
  );
  return before;
}

const ROW_COLUMNS = sql`id, created_at, kind, payload, state, attempts, last_error, inflight_at, next_attempt_at`;

const parked = sql`state = 'failed' AND attempts >= ${MAX_ATTEMPTS}`;

type Target = { photos: Map<string, Set<string>>; keys: Set<string> };

const PHOTO_COLUMNS: Partial<Record<string, readonly string[]>> = {
  favorite: ["rating", "is_favorite"],
  rating: ["rating", "is_favorite"],
  hide: ["hidden"],
  trash: ["in_trashcan"],
  archive: ["archived"],
  caption: ["caption"],
};

function targetOf(row: Pick<OutboxRow, "kind" | "payload">): Target {
  const target: Target = { photos: new Map(), keys: new Set() };
  const columns = PHOTO_COLUMNS[row.kind];
  if (columns) {
    for (const hash of editedHashes(row)) target.photos.set(hash, new Set(columns));
    return target;
  }
  try {
    const raw = row.payload ? parseJson(row.payload) : null;
    if (!isRecord(raw)) return target;
    if (typeof raw.albumId === "number") target.keys.add(`album:${raw.albumId}`);
    if (typeof raw.tempId === "number") target.keys.add(`album:${raw.tempId}`);
    if (typeof raw.personId === "number") target.keys.add(`person:${raw.personId}`);
  } catch {
    return target;
  }
  return target;
}

function overlaps(a: Target, b: Target): boolean {
  for (const key of a.keys) if (b.keys.has(key)) return true;
  for (const [hash, columns] of a.photos) {
    const other = b.photos.get(hash);
    if (other && [...columns].some((c) => other.has(c))) return true;
  }
  return false;
}

function waiting(row: OutboxRow, now: number): boolean {
  if (row.state === "pending") return false;
  if (row.state === "failed") return row.next_attempt_at != null && row.next_attempt_at > now;
  return true;
}

async function headOfOutbox(db: AppDatabase): Promise<OutboxRow | null> {
  const live = await db.all<OutboxRow>(
    sql`SELECT ${ROW_COLUMNS} FROM outbox WHERE state IN ('pending', 'inflight', 'failed') ORDER BY id ASC`
  );
  const skipped: Target[] = [];
  for (const row of live) {
    const target = targetOf(row);
    if (row.attempts >= MAX_ATTEMPTS || skipped.some((held) => overlaps(held, target))) {
      skipped.push(target);
      continue;
    }
    return row;
  }
  return null;
}

export async function nextOutboxRow(db: AppDatabase, now = Date.now()): Promise<OutboxRow | null> {
  const head = await headOfOutbox(db);
  return head && !waiting(head, now) ? head : null;
}

export async function outboxWaitsUntil(db: AppDatabase, now = Date.now()): Promise<number | null> {
  const head = await headOfOutbox(db);
  if (!head || !waiting(head, now)) return null;
  return head.state === "inflight" ? (head.inflight_at ?? now) + INFLIGHT_STALE_MS : head.next_attempt_at;
}

export async function markInflight(db: AppDatabase, id: number, now = Date.now()): Promise<void> {
  await db.run(sql`UPDATE outbox SET state = 'inflight', inflight_at = ${now} WHERE id = ${id}`);
}

export async function deleteOutboxRow(
  db: AppDatabase,
  id: number,
  now = Date.now(),
  settle: readonly SQL[] = []
): Promise<void> {
  await runBatch(db, [
    captionSentSql(id, now),
    ...settle,
    sql`DELETE FROM outbox WHERE id = ${id}`,
    forgetSettledPhotoEditsSql(),
  ]);
}

export function outboxAlbumIdIs(albumId: number): SQL {
  return sql`CASE WHEN json_valid(payload) THEN json_extract(payload, '$.albumId') END = ${albumId}`;
}

function dropTempAlbumEditsSql(tempId: number): SQL {
  return sql`DELETE FROM outbox
             WHERE kind IN ('album_add', 'album_remove', 'album_rename', 'album_delete', 'album_cover')
               AND ${outboxAlbumIdIs(tempId)}`;
}

function editedHashes(row: Pick<OutboxRow, "payload">): string[] {
  try {
    const raw = row.payload ? parseJson(row.payload) : null;
    if (!isRecord(raw)) return [];
    if (isArray(raw.imageHashes)) return raw.imageHashes.filter((h) => typeof h === "string");
    return typeof raw.imageHash === "string" ? [raw.imageHash] : [];
  } catch {
    return [];
  }
}

const RESEEDED_ON_DROP: Partial<Record<string, SyncEntity>> = {
  album_add: "user_album",
  album_remove: "user_album",
  album_create: "user_album",
  album_rename: "user_album",
  album_delete: "user_album",
  album_cover: "user_album",
  person_rename: "person",
};

function tempAlbumOf(row: Pick<OutboxRow, "kind" | "payload">): number | null {
  if (row.kind !== "album_create" || !row.payload) return null;
  try {
    const raw = parseJson(row.payload);
    return isRecord(raw) && typeof raw.tempId === "number" ? raw.tempId : null;
  } catch {
    return null;
  }
}

function revertSql(row: Pick<OutboxRow, "kind" | "payload">): SQL[] {
  const hashes = editedHashes(row);
  if (row.kind === "caption") return hashes.map(forgetPhotoDetailSql);
  if (isPhotoEditKind(row.kind)) return revertPhotoEditSql({ kind: row.kind, imageHashes: hashes });
  const tempId = tempAlbumOf(row);
  const reseeded = RESEEDED_ON_DROP[row.kind];
  const forget = tempId === null ? [] : [dropTempAlbumEditsSql(tempId), ...forgetTempAlbumSql(tempId)];
  return [...forget, ...(reseeded ? scheduleReseedSql(reseeded) : [])];
}

export async function dropOutboxRow(
  db: AppDatabase,
  row: Pick<OutboxRow, "id" | "kind" | "payload">
): Promise<SyncEntity | null> {
  await runBatch(db, [sql`DELETE FROM outbox WHERE id = ${row.id}`, ...revertSql(row), forgetSettledPhotoEditsSql()]);
  return RESEEDED_ON_DROP[row.kind] ?? null;
}

export async function releaseOutboxRow(db: AppDatabase, row: Pick<OutboxRow, "id" | "state">): Promise<void> {
  await db.run(sql`UPDATE outbox SET state = ${row.state}, inflight_at = NULL WHERE id = ${row.id}`);
}

export const MAX_BACKOFF_EXPONENT = 6;

export const MAX_BACKOFF_MS = backoffDelay(MAX_BACKOFF_EXPONENT);

export type FailOptions = { now?: number; base?: number; counted?: boolean; unreachable?: boolean; retryAfterMs?: number | null };

function waitFor(retryAfterMs: number | null | undefined, backoff: number, base: number): number {
  if (retryAfterMs == null || !Number.isFinite(retryAfterMs)) return backoff;
  return Math.min(Math.max(0, retryAfterMs), backoffDelay(MAX_BACKOFF_EXPONENT, base));
}

export async function failOutboxRow(db: AppDatabase, id: number, error: string, opts: FailOptions = {}): Promise<number> {
  const now = opts.now ?? Date.now();
  const base = opts.base ?? BACKOFF_BASE_MS;
  const counted = opts.counted ?? true;
  const row = await db.get<{ attempts: number; retries: number } | undefined>(
    sql`SELECT attempts, retries FROM outbox WHERE id = ${id}`
  );
  const attempts = (row?.attempts ?? 0) + (counted ? 1 : 0);
  const retries = (row?.retries ?? 0) + (counted || opts.unreachable ? 0 : 1);
  const backoff = opts.unreachable ? base : backoffDelay(Math.min(attempts + retries, MAX_BACKOFF_EXPONENT), base);
  const delay = waitFor(opts.retryAfterMs, backoff, base);
  await db.run(
    sql`UPDATE outbox
        SET state = 'failed', attempts = ${attempts}, retries = ${retries}, last_error = ${error},
            inflight_at = NULL, next_attempt_at = ${now + delay}
        WHERE id = ${id}`
  );
  return attempts;
}

export async function retryParkedOutbox(db: AppDatabase): Promise<number> {
  const rows = await db.all<{ id: number }>(
    sql`UPDATE outbox SET attempts = ${MAX_ATTEMPTS - 1}, next_attempt_at = NULL WHERE ${parked} RETURNING id`
  );
  return rows.length;
}

export async function discardParkedOutbox(db: AppDatabase): Promise<number> {
  const rows = await db.all<OutboxRow>(sql`SELECT ${ROW_COLUMNS} FROM outbox WHERE ${parked} ORDER BY id`);
  if (rows.length === 0) return 0;
  const ids = sql.join(
    rows.map((r) => sql`${r.id}`),
    sql`, `
  );
  const [deleted] = await db.batch([
    db.all<{ id: number }>(sql`DELETE FROM outbox WHERE id IN (${ids}) AND ${parked} RETURNING id`),
    ...rows.flatMap(revertSql).map((statement) => db.run(statement)),
    db.run(forgetSettledPhotoEditsSql()),
  ]);
  return deleted.length;
}

/** Rows for the sync-status screen (newest first). */
export async function outboxList(db: AppDatabase, limit = 100): Promise<OutboxRow[]> {
  return await db.all<OutboxRow>(
    sql`SELECT id, created_at, kind, payload, state, attempts, last_error, inflight_at, next_attempt_at
        FROM outbox ORDER BY id DESC LIMIT ${limit}`
  );
}
