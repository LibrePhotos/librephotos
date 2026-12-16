/**
 * Outbox replay core (doc 03 §6) — the PURE engine, Node-tested with a fake
 * executor. Drains the `outbox` FIFO through an injected {@link OutboxExecutor}:
 *
 *   - success            → delete the row (next delta pull restores server truth)
 *
 * Crash-safety: a pass first reclaims rows stuck `inflight` past the stale
 * threshold. The orchestrator sequences this step BEFORE the delta pull, so a
 * pull never clobbers an un-pushed optimistic change (replay-first, doc 03 §1).
 *
 * The app wiring (real api-client executor + toast store) lives in ./executor;
 * this module imports nothing from expo, so it stays in the Node test project.
 */
import { sql, type SQL } from "drizzle-orm";
import { ZodError } from "zod";
import { ApiError, isNetworkFailure, judgeFailure, type Failure } from "@librephotos/api-client";
import { runBatch, type AppDatabase, type SyncEntity, type SyncLogEntry } from "@librephotos/local-db";
import { parseJson } from "@/lib/guards";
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
  outboxAlbumIdIs,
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
  serverAnswers(): Promise<boolean>;
}

export type ReplayToast = { level: "error"; kind: OutboxKind; message: string; code: string | null };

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

async function judge(err: unknown, executor: OutboxExecutor): Promise<Failure> {
  if (err instanceof ZodError || err instanceof SyntaxError) return "refused";
  return await judgeFailure(err, () => executor.serverAnswers());
}

/**
 * Reconcile a temp (offline-created) album against its server id: remap the
 * mirror rows AND rewrite any still-pending outbox payloads that reference the
 * temp id, so chained offline edits (add/remove/rename) target the real album.
 */
export function reconcileTempAlbumSql(tempId: number, realId: number): SQL[] {
  if (tempId === realId) return [];
  const tempExists = sql`EXISTS (SELECT 1 FROM user_album WHERE id = ${tempId})`;
  return [
    sql`INSERT INTO user_album (id, title, owner_id, shared, favorited, cover_hash, photo_count, created_on, last_modified)
        SELECT ${realId}, title, owner_id, shared, favorited, cover_hash, 0, created_on, last_modified
        FROM user_album WHERE id = ${tempId}
        ON CONFLICT(id) DO NOTHING`,
    sql`INSERT OR IGNORE INTO user_album_photo (album_id, photo_id, ordering)
        SELECT ${realId}, photo_id, ordering FROM user_album_photo WHERE album_id = ${tempId}`,
    sql`UPDATE user_album SET photo_count = (SELECT COUNT(*) FROM user_album_photo WHERE album_id = ${realId})
        WHERE id = ${realId} AND ${tempExists}`,
    sql`DELETE FROM user_album_photo WHERE album_id = ${tempId}`,
    sql`DELETE FROM user_album WHERE id = ${tempId}`,
    sql`UPDATE outbox SET payload = json_set(payload, '$.albumId', ${realId})
        WHERE kind IN ('album_add', 'album_remove', 'album_rename', 'album_delete', 'album_cover')
          AND ${outboxAlbumIdIs(tempId)}`,
  ];
}

export async function reconcileTempAlbum(db: AppDatabase, tempId: number, realId: number): Promise<void> {
  await runBatch(db, reconcileTempAlbumSql(tempId, realId));
}

async function execRow(executor: OutboxExecutor, row: OutboxRow): Promise<readonly SQL[]> {
  const raw = row.payload ? parseJson(row.payload) : {};
  switch (row.kind as OutboxKind) {
    case "favorite":
      await executor.favorite(FavoritePayload.parse(raw));
      return [];
    case "hide":
      await executor.hide(HidePayload.parse(raw));
      return [];
    case "trash":
      await executor.trash(TrashPayload.parse(raw));
      return [];
    case "archive":
      await executor.archive(ArchivePayload.parse(raw));
      return [];
    case "rating":
      await executor.rating(RatingPayload.parse(raw));
      return [];
    case "caption":
      await executor.caption(CaptionPayload.parse(raw));
      return [];
    case "album_add": {
      const p = AlbumAddPayload.parse(raw);
      await executor.albumAdd({ albumId: p.albumId, photoIds: p.photoIds });
      return [];
    }
    case "album_remove": {
      const p = AlbumRemovePayload.parse(raw);
      await executor.albumRemove({ albumId: p.albumId, imageHashes: p.imageHashes });
      return [];
    }
    case "album_create": {
      const p = AlbumCreatePayload.parse(raw);
      const { id } = await executor.albumCreate({ title: p.title, photoIds: p.photoIds });
      return reconcileTempAlbumSql(p.tempId, id);
    }
    case "album_rename": {
      const p = AlbumRenamePayload.parse(raw);
      await executor.albumRename(p);
      return [];
    }
    case "album_delete":
      await executor.albumDelete(AlbumDeletePayload.parse(raw));
      return [];
    case "album_cover": {
      const p = AlbumCoverPayload.parse(raw);
      await executor.albumCover({ albumId: p.albumId, photoId: p.photoId });
      return [];
    }
    case "person_rename": {
      const p = PersonRenamePayload.parse(raw);
      await executor.personRename(p);
      return [];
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
      const settle = await execRow(executor, row);
      await deleteOutboxRow(db, row.id, now(), settle);
      replayed += 1;
    } catch (err) {
      if (isSignedOut(err)) {
        await releaseOutboxRow(db, row);
        opts.log?.({ op: "replay", entity: row.kind, level: "warn", message: "kept until the next sign-in: the session ended" });
        break;
      }
      const message = err instanceof Error ? err.message : String(err);
      const failure = await judge(err, executor);
      if (opts.signal?.aborted) {
        await releaseOutboxRow(db, row);
        break;
      }
      if (failure === "refused") {
        const entity = await dropOutboxRow(db, row);
        if (entity) reread.add(entity);
        dropped += 1;
        opts.log?.({ op: "replay", entity: row.kind, level: "error", message: `dropped: ${message}` });
        const code = err instanceof ApiError ? err.serverCode : null;
        opts.onToast?.({ level: "error", kind: row.kind as OutboxKind, message, code });
        continue;
      }
      const attempts = await failOutboxRow(db, row.id, message, {
        now: now(),
        counted: failure === "counted",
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
