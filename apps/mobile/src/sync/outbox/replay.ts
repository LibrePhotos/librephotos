/**
 * Outbox replay core (doc 03 §6) — the PURE engine, Node-tested with a fake
 * executor. Drains the `outbox` FIFO through an injected {@link OutboxExecutor}:
 *
 *   - success            → delete the row (next delta pull restores server truth)
 *   - 4xx (client error) → drop the row + log + push a toast (mutation invalid)
 *   - network / 5xx      → keep + backoff, and STOP the pass (server unreachable)
 *
 * Crash-safety: a pass first reclaims rows stuck `inflight` past the stale
 * threshold. The orchestrator sequences this step BEFORE the delta pull, so a
 * pull never clobbers an un-pushed optimistic change (replay-first, doc 03 §1).
 *
 * The app wiring (real api-client executor + toast store) lives in ./executor;
 * this module imports nothing from expo, so it stays in the Node test project.
 */
import { sql } from "drizzle-orm";
import { ZodError } from "zod";
import { ApiError, isNetworkFailure } from "@librephotos/api-client";
import type { AppDatabase, SyncEntity, SyncLogEntry } from "@librephotos/local-db";
import { isRecord, parseJson } from "@/lib/guards";
import {
  AlbumAddPayload,
  AlbumCoverPayload,
  AlbumCreatePayload,
  AlbumDeletePayload,
  AlbumRemovePayload,
  AlbumRenamePayload,
  CaptionPayload,
  FavoritePayload,
  HidePayload,
  PersonRenamePayload,
  RatingPayload,
  TrashPayload,
  ArchivePayload,
  type OutboxKind,
  type OutboxRow,
} from "@/mutations/types";
import {
  deleteOutboxRow,
  dropOutboxRow,
  failOutboxRow,
  MAX_ATTEMPTS,
  markInflight,
  nextOutboxRow,
  outboxWaitsUntil,
  pendingOutboxCount,
  reclaimStaleInflight,
  releaseOutboxRow,
} from "@/mutations/outbox";

export { pendingOutboxCount };

/** The seam the replay engine pushes each mutation through. */
export interface OutboxExecutor {
  favorite(p: { imageHashes: string[]; favorite: boolean }): Promise<void>;
  hide(p: { imageHashes: string[]; hidden: boolean }): Promise<void>;
  trash(p: { imageHashes: string[]; deleted: boolean }): Promise<void>;
  archive(p: { imageHashes: string[]; archived: boolean }): Promise<void>;
  rating(p: { imageHash: string; rating: number }): Promise<void>;
  caption(p: { imageHash: string; caption: string }): Promise<void>;
  albumAdd(p: { albumId: number; photoIds: string[] }): Promise<void>;
  albumRemove(p: { albumId: number; imageHashes: string[] }): Promise<void>;
  /** Returns the server-assigned album id, for temp-id reconciliation. */
  albumCreate(p: { title: string; photoIds: string[] }): Promise<{ id: number }>;
  albumRename(p: { albumId: number; title: string }): Promise<void>;
  albumDelete(p: { albumId: number }): Promise<void>;
  /** `photoId` null resets the album to its automatic cover. */
  albumCover(p: { albumId: number; photoId: string | null }): Promise<void>;
  personRename(p: { personId: number; name: string }): Promise<void>;
}

export type ReplayToast = { level: "error"; kind: OutboxKind; message: string };

export type DrainOptions = {
  now?: () => number;
  signal?: AbortSignal;
  log?: (entry: SyncLogEntry) => void;
  /** Surface a dropped (4xx) mutation to the user. */
  onToast?: (toast: ReplayToast) => void;
  /** Cap on rows processed per pass (background time budget). */
  maxRows?: number;
};

export type OutboxReplayResult = {
  replayed: number;
  dropped: number;
  remaining: number;
  dueAt?: number;
  reread?: SyncEntity[];
};

function isSignedOut(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401 && err.sessionEnded;
}

const OUTAGE_STATUSES: ReadonlySet<number> = new Set([408, 429, 502, 503, 504, 520, 521, 522, 523, 524, 530]);

function isOutage(err: unknown): boolean {
  return err instanceof ApiError ? OUTAGE_STATUSES.has(err.status) : isNetworkFailure(err);
}

/** True for a hard client error we should NOT retry (drop the row). */
function isPermanent(err: unknown): boolean {
  if (err instanceof ZodError || err instanceof SyntaxError) return true;
  if (!(err instanceof ApiError)) return false;
  // 408/429 are retryable despite being 4xx; everything else 4xx is permanent.
  if (err.status === 401 || err.status === 408 || err.status === 429) return false;
  return err.status >= 400 && err.status < 500;
}

/**
 * Reconcile a temp (offline-created) album against its server id: remap the
 * mirror rows AND rewrite any still-pending outbox payloads that reference the
 * temp id, so chained offline edits (add/remove/rename) target the real album.
 */
export async function reconcileTempAlbum(db: AppDatabase, tempId: number, realId: number): Promise<void> {
  if (tempId === realId) return;
  const temp = await db.get<{ title: string; owner_id: number | null; shared: number; favorited: number; cover_hash: string | null; created_on: number | null; last_modified: number | null; } | undefined>(
    sql`SELECT title, owner_id, shared, favorited, cover_hash, created_on, last_modified
        FROM user_album WHERE id = ${tempId}`
  );

  if (temp) {
    // Upsert the album row under the real id (merge onto an already-synced row).
    await db.run(
      sql`INSERT INTO user_album (id, title, owner_id, shared, favorited, cover_hash, photo_count, created_on, last_modified)
          VALUES (${realId}, ${temp.title}, ${temp.owner_id}, ${temp.shared}, ${temp.favorited},
                  ${temp.cover_hash}, 0, ${temp.created_on}, ${temp.last_modified})
          ON CONFLICT(id) DO NOTHING`
    );
    // Move membership across, then drop the temp album.
    await db.run(
      sql`INSERT OR IGNORE INTO user_album_photo (album_id, photo_id, ordering)
          SELECT ${realId}, photo_id, ordering FROM user_album_photo WHERE album_id = ${tempId}`
    );
    await db.run(sql`DELETE FROM user_album_photo WHERE album_id = ${tempId}`);
    await db.run(sql`DELETE FROM user_album WHERE id = ${tempId}`);
    await db.run(
      sql`UPDATE user_album SET photo_count = (SELECT COUNT(*) FROM user_album_photo WHERE album_id = ${realId})
          WHERE id = ${realId}`
    );
  }

  // Rewrite pending outbox rows still pointing at the temp album.
  const rows = await db.all<{ id: number; kind: string; payload: string }>(
    sql`SELECT id, kind, payload FROM outbox
        WHERE kind IN ('album_add', 'album_remove', 'album_rename', 'album_delete', 'album_cover')
          AND payload IS NOT NULL`
  );
  for (const r of rows) {
    try {
      const p = parseJson(r.payload);
      if (isRecord(p) && p.albumId === tempId) {
        await db.run(sql`UPDATE outbox SET payload = ${JSON.stringify({ ...p, albumId: realId })} WHERE id = ${r.id}`);
      }
    } catch {
      // Unparseable payload — skip; replay will drop it as a 4xx later.
    }
  }
}

/** Parse + dispatch one row to the executor. `albumCreate` reconciles the id. */
async function execRow(db: AppDatabase, executor: OutboxExecutor, row: OutboxRow): Promise<void> {
  const raw = row.payload ? parseJson(row.payload) : {};
  switch (row.kind as OutboxKind) {
    case "favorite":
      return executor.favorite(FavoritePayload.parse(raw));
    case "hide":
      return executor.hide(HidePayload.parse(raw));
    case "trash":
      return executor.trash(TrashPayload.parse(raw));
    case "archive":
      return executor.archive(ArchivePayload.parse(raw));
    case "rating":
      return executor.rating(RatingPayload.parse(raw));
    case "caption":
      return executor.caption(CaptionPayload.parse(raw));
    case "album_add": {
      const p = AlbumAddPayload.parse(raw);
      return executor.albumAdd({ albumId: p.albumId, photoIds: p.photoIds });
    }
    case "album_remove": {
      const p = AlbumRemovePayload.parse(raw);
      return executor.albumRemove({ albumId: p.albumId, imageHashes: p.imageHashes });
    }
    case "album_create": {
      const p = AlbumCreatePayload.parse(raw);
      const { id } = await executor.albumCreate({ title: p.title, photoIds: p.photoIds });
      await reconcileTempAlbum(db, p.tempId, id);
      return;
    }
    case "album_rename": {
      const p = AlbumRenamePayload.parse(raw);
      return executor.albumRename(p);
    }
    case "album_delete":
      return executor.albumDelete(AlbumDeletePayload.parse(raw));
    case "album_cover": {
      const p = AlbumCoverPayload.parse(raw);
      return executor.albumCover({ albumId: p.albumId, photoId: p.photoId });
    }
    case "person_rename": {
      const p = PersonRenamePayload.parse(raw);
      return executor.personRename(p);
    }
  }
}

/**
 * Drain the outbox once. Returns counts; the orchestrator surfaces them in
 * `SyncResult.outbox`. Stops early on a network error (server unreachable) or
 * when the row/time budget is exhausted.
 */
export async function drainOutbox(
  db: AppDatabase,
  executor: OutboxExecutor,
  opts: DrainOptions = {}
): Promise<OutboxReplayResult> {
  const now = opts.now ?? Date.now;
  const maxRows = opts.maxRows ?? Infinity;
  let replayed = 0;
  let dropped = 0;
  const reread = new Set<SyncEntity>();

  await reclaimStaleInflight(db, now());

  let processed = 0;
  for (;;) {
    if (opts.signal?.aborted) break;
    if (processed >= maxRows) break;
    const row = await nextOutboxRow(db, now());
    if (!row) break;
    processed += 1;
    await markInflight(db, row.id, now());
    try {
      await execRow(db, executor, row);
      await deleteOutboxRow(db, row.id, now());
      replayed += 1;
    } catch (err) {
      if (isSignedOut(err)) {
        await releaseOutboxRow(db, row);
        opts.log?.({ op: "replay", entity: row.kind, level: "warn", message: "kept until the next sign-in: the session ended" });
        break;
      }
      const message = err instanceof Error ? err.message : String(err);
      if (isPermanent(err)) {
        const entity = await dropOutboxRow(db, row);
        if (entity) reread.add(entity);
        dropped += 1;
        opts.log?.({ op: "replay", entity: row.kind, level: "error", message: `dropped: ${message}` });
        opts.onToast?.({ level: "error", kind: row.kind as OutboxKind, message });
        continue;
      }
      const attempts = await failOutboxRow(db, row.id, message, {
        now: now(),
        counted: !isOutage(err),
        unreachable: isNetworkFailure(err),
        retryAfterMs: err instanceof ApiError ? err.retryAfterMs : null,
      });
      if (attempts >= MAX_ATTEMPTS) {
        opts.log?.({ op: "replay", entity: row.kind, level: "error", message: `kept until Retry or Discard: ${message}` });
      } else if (row.last_error !== message) {
        opts.log?.({ op: "replay", entity: row.kind, level: "warn", message: `retry: ${message}` });
      }
      break;
    }
  }

  const remaining = await pendingOutboxCount(db);
  const dueAt = (await outboxWaitsUntil(db, now())) ?? undefined;
  if (replayed > 0 || dropped > 0) {
    opts.log?.({ op: "replay", level: "info", applied: replayed, message: `replayed ${replayed}, dropped ${dropped}, remaining ${remaining}` });
  }
  return { replayed, dropped, remaining, dueAt, ...(reread.size > 0 ? { reread: [...reread] } : {}) };
}
