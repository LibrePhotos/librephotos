/**
 * Serial upload worker (doc 03 §5). Drains `upload_queue` one item at a time:
 *
 *   pending → checking → (exists? skipped_exists) | uploading → done
 *                                                        ↘ failed (backoff)
 *
 * For each item: gate check (wifi/charging) → `GET /api/exists/{hash}` → chunked
 * upload → `/api/upload/complete/` WITH device timestamps (EXIF-less date
 * fallback) → mark done → notify (so the orchestrator pulls a photos delta and
 * the merged-timeline badge flips). Exponential backoff + capped attempts; the
 * queue is a table, so it survives restarts.
 *
 * ## The iCloud item, and paying for the bytes once
 *
 * An item can arrive with **no hash**: the hash pass parked it as
 * `hash_state = 'icloud'` because its bytes are not on the device (iOS
 * "Optimise iPhone Storage"). For those the worker runs
 * {@link WorkerOptions.materialize} first — the one call allowed to pull an
 * original down — and that call hands back the local uri *and* the md5 of what
 * it fetched. So a single download serves the hash, the `/api/exists` dedupe
 * check and the upload itself, instead of downloading once to hash and again to
 * upload. The hash is persisted on the way past, so an interrupted run does not
 * throw the download away.
 *
 * That download only ever happens here, which means it is already behind the
 * backup toggle and the Wi-Fi/charging gate — hashing itself never triggers one.
 *
 * Pure: transport + gate + materialize + notify are injected; Node-tested with
 * fakes.
 */
import {
  BACKOFF_BASE_MS,
  beginSelectedUpload,
  forgetUploadProgress,
  HASH_STATE_ICLOUD,
  holdUploadForAccess,
  holdUploadForAlbum,
  isUploadSelected,
  markDone,
  markFailed,
  markSkipped,
  MAX_ATTEMPTS,
  nextEligible,
  QUEUE_ITEM_COLUMNS,
  refuseUpload,
  rememberUploadedHash,
  setQueueState,
  setUploadProgress,
  settleUnchangedUpload,
  uploadedHashOf,
  uploadResumeOf,
  withdrawUnselectedUpload,
  type AppDatabase,
  type QueueItem,
  type SyncLogEntry,
} from "@librephotos/local-db";
import { isNetworkFailure, judgeFailure, type Failure } from "@librephotos/api-client";
import { sql } from "drizzle-orm";
import { untilStopped } from "@/lib/requests";
import { storeHash } from "@/sync/device/hasher";
import type { AssetMaterializer, MediaAccess } from "@/sync/device/types";
import type { UploadGate } from "./gate";
import type { ExcludedAlbumCheck } from "./selection";
import { HttpError, rawMd5, uploadIsStale, type UploadResult, type UploadResume, type UploadTransport } from "./transport";

export class UploadAbortedError extends Error {
  constructor() {
    super("upload worker aborted");
    this.name = "UploadAbortedError";
  }
}

class AlbumUnknownError extends Error {}

export const SERVER_UNREACHABLE = "server unreachable";

export type WorkerOptions = {
  userId: number;
  transport: UploadTransport;
  gate?: UploadGate;
  inExcludedAlbum?: ExcludedAlbumCheck;
  serverAnswers?: () => Promise<boolean>;
  /**
   * Fetches an iCloud-only original and checksums it in one go. Absent, an
   * unhashed item fails with a message the Backup screen can show rather than
   * being silently dropped.
   */
  materialize?: AssetMaterializer["materialize"];
  mediaAccess?: () => Promise<MediaAccess>;
  signal?: AbortSignal;
  /** Max items to process in this run (background time budget). Default 50. */
  maxItems?: number;
  now?: () => number;
  backoffBase?: number;
  log?: (entry: SyncLogEntry) => void;
  /** Called after a successful upload/complete (triggers a photos delta pull). */
  onUploaded?: (assetId: string) => void;
  /** Progress callback for the UI (per-item bytes). */
  onProgress?: (assetId: string, sent: number, total: number) => void;
};

export type WorkerResult = {
  uploaded: number;
  skipped: number;
  failed: number;
  gated?: string;
  outage?: string;
  held: number;
  waitingForAccess?: number;
  /** Set when the run stopped because the gate blocked (not drained). */
  stoppedReason?: "gated" | "aborted" | "drained" | "budget" | "outage";
  gateReason?: string;
  /** Message of the most recent per-item failure, for the caller to surface. */
  lastError?: string;
};

export async function runUploadQueue(db: AppDatabase, opts: WorkerOptions): Promise<WorkerResult> {
  const now = opts.now ?? Date.now;
  const maxItems = opts.maxItems ?? 50;
  const base = opts.backoffBase ?? BACKOFF_BASE_MS;
  const res: WorkerResult = { uploaded: 0, skipped: 0, failed: 0, held: 0 };
  let processed = 0;

  for (;;) {
    if (opts.signal?.aborted) {
      res.stoppedReason = "aborted";
      break;
    }
    if (processed >= maxItems) {
      res.stoppedReason = "budget";
      break;
    }
    if (opts.gate) {
      const decision = await opts.gate.check();
      if (!decision.allowed) {
        res.stoppedReason = "gated";
        res.gateReason = decision.reason;
        break;
      }
    }

    const item = await nextEligible(db, now());
    if (!item) {
      res.stoppedReason = "drained";
      break;
    }
    processed += 1;
    await processItem(db, item, opts, now, base, res);
    if (res.outage) {
      res.stoppedReason = "outage";
      break;
    }
  }

  opts.log?.({
    op: "upload",
    level: "info",
    applied: res.uploaded,
    message: `uploaded ${res.uploaded}, skipped ${res.skipped}, failed ${res.failed}, stop=${res.stoppedReason}`,
  });
  return res;
}

/**
 * Upload exactly ONE asset — the unit an `upload_asset` job runs.
 *
 * The queue-drain loop above still exists for the background task's small
 * budgeted top-up, but the foreground path goes through here: one photo per job
 * means one photo's worth of work is the most an interrupted run can lose, and
 * it lets uploads round-robin with hashing and scanning instead of monopolising
 * the worker until the queue is empty.
 *
 * A blocked gate is reported, not thrown: "waiting for Wi-Fi" is a state to
 * display, not a failure to retry against an attempt budget.
 */
export async function runUploadItem(
  db: AppDatabase,
  assetId: string,
  opts: WorkerOptions
): Promise<{
  uploaded: boolean;
  skipped: boolean;
  failed: boolean;
  gated?: string;
  held?: boolean;
  waitsForAccess?: boolean;
  /** Why it failed — the caller turns this into a *failed job*, not a note. */
  error?: string;
}> {
  const now = opts.now ?? Date.now;
  const base = opts.backoffBase ?? BACKOFF_BASE_MS;

  if (opts.gate) {
    const decision = await opts.gate.check();
    if (!decision.allowed) return { uploaded: false, skipped: false, failed: false, gated: decision.reason };
  }

  const item = await db.get<QueueItem | undefined>(
    sql`SELECT ${QUEUE_ITEM_COLUMNS}
        FROM upload_queue uq JOIN local_asset la ON la.id = uq.asset_id
        WHERE uq.asset_id = ${assetId}`
  );
  // The row can legitimately have vanished (the asset was deleted from the
  // device and swept) or already be done. Neither is an error.
  if (!item) return { uploaded: false, skipped: true, failed: false };
  if (item.state === "done" || item.state === "skipped_exists") {
    return { uploaded: false, skipped: true, failed: false };
  }
  if (item.state === "failed" && item.attempts >= MAX_ATTEMPTS) {
    return { uploaded: false, skipped: false, failed: false };
  }

  const res: WorkerResult = { uploaded: 0, skipped: 0, failed: 0, held: 0 };
  await processItem(db, item, opts, now, base, res);
  const waitsFor = res.gated ?? res.outage;
  if (waitsFor) return { uploaded: false, skipped: false, failed: false, gated: waitsFor };
  if (res.held > 0) return { uploaded: false, skipped: false, failed: false, held: true };
  if (res.waitingForAccess) return { uploaded: false, skipped: false, failed: false, waitsForAccess: true };
  return {
    uploaded: res.uploaded > 0,
    skipped: res.skipped > 0,
    failed: res.failed > 0,
    error: res.lastError,
  };
}

async function stillSelected(db: AppDatabase, assetId: string, opts: WorkerOptions): Promise<boolean> {
  if (!(await isUploadSelected(db, assetId))) return false;
  try {
    return !(await opts.inExcludedAlbum?.(assetId));
  } catch (err) {
    throw new AlbumUnknownError(err instanceof Error ? err.message : String(err));
  }
}

async function withdraw(db: AppDatabase, assetId: string): Promise<void> {
  if (!(await withdrawUnselectedUpload(db, assetId))) await setQueueState(db, assetId, "pending", 0);
}

async function judgeUploadFailure(
  err: unknown,
  answered: boolean,
  serverAnswers?: () => Promise<boolean>
): Promise<Failure> {
  const failure = await judgeFailure(err, serverAnswers ?? (async () => true));
  if (failure !== "outage" || !answered || !serverAnswers || !isNetworkFailure(err)) return failure;
  return (await serverAnswers()) ? "counted" : "outage";
}

async function accessLost(opts: WorkerOptions): Promise<boolean> {
  if (!opts.mediaAccess) return false;
  try {
    return (await opts.mediaAccess()) !== "all";
  } catch {
    return false;
  }
}

async function failItem(
  db: AppDatabase,
  assetId: string,
  error: string,
  opts: WorkerOptions,
  now: () => number,
  base: number,
  res: WorkerResult
): Promise<void> {
  if (await accessLost(opts)) {
    await holdUploadForAccess(db, assetId, now());
    res.waitingForAccess = (res.waitingForAccess ?? 0) + 1;
    opts.log?.({ op: "upload", level: "warn", message: `${assetId} waits for photo access: ${error}` });
    return;
  }
  await markFailed(db, assetId, error, now(), base);
  res.failed += 1;
  res.lastError = error;
}

async function processItem(
  db: AppDatabase,
  item: QueueItem,
  opts: WorkerOptions,
  now: () => number,
  base: number,
  res: WorkerResult
): Promise<void> {
  const { asset_id: assetId, uri, name } = item;
  if (!uri) {
    await markFailed(db, assetId, "asset missing uri", now(), base);
    res.failed += 1;
    res.lastError = "asset missing uri";
    return;
  }
  let answered = false;
  try {
    if (!(await stillSelected(db, assetId, opts))) return await withdraw(db, assetId);

    // 0. The iCloud case: no hash because the bytes are not here yet. Fetch them
    //    once — this single download feeds the hash, the dedupe check and the
    //    upload below, which all read `hash`/`readableUri`/`fetchedMd5` from here.
    let hash = item.hash;
    let readableUri = uri;
    let fetchedMd5: string | undefined;
    if (!hash) {
      if (!opts.materialize) {
        await markFailed(db, assetId, "asset has no hash and no way to fetch it", now(), base);
        res.failed += 1;
        res.lastError = "asset has no hash and no way to fetch it";
        return;
      }
      await setQueueState(db, assetId, "checking");
      const { materialize } = opts;
      const fetched = await untilStopped(opts.signal, (signal) =>
        materialize({ id: assetId, uri, type: item.type === "video" ? "video" : "image" }, signal)
      );
      if (!fetched) {
        const error =
          item.hash_state === HASH_STATE_ICLOUD ? "could not download the original from iCloud" : "could not read the file";
        return await failItem(db, assetId, error, opts, now, base, res);
      }
      readableUri = fetched.uri;
      fetchedMd5 = fetched.md5;
      hash = fetched.md5 + String(opts.userId);
      // Persist before the network round trips: a run killed mid-upload must not
      // have to download the same original all over again.
      await storeHash(db, assetId, fetched.md5, opts.userId, now());
    }

    if ((await uploadedHashOf(db, assetId)) === hash) {
      await settleUnchangedUpload(db, assetId, now());
      res.skipped += 1;
      return;
    }

    // 1. Dedup check — a server row will arrive via delta; the join absorbs it.
    await setQueueState(db, assetId, "checking");
    const checked = hash;
    const known = await untilStopped(opts.signal, (signal) => opts.transport.exists(checked, signal));
    answered = true;
    if (known) {
      await rememberUploadedHash(db, assetId, hash);
      await markSkipped(db, assetId);
      res.skipped += 1;
      return;
    }

    if (opts.gate) {
      const decision = await opts.gate.check();
      if (!decision.allowed) {
        await setQueueState(db, assetId, "pending");
        res.gated = decision.reason;
        return;
      }
    }
    if (!(await stillSelected(db, assetId, opts)) || !(await beginSelectedUpload(db, assetId))) {
      return await withdraw(db, assetId);
    }
    const filename = name ?? assetId;
    const transfer = new AbortController();
    let blockedBy: string | undefined;
    const unwatch = opts.gate?.watch?.((reason) => {
      blockedBy = reason;
      transfer.abort();
    });
    let uploaded: UploadResult | undefined;
    try {
      const input = {
        assetId,
        uri: readableUri,
        filename,
        type: item.type,
        hash,
        userId: opts.userId,
        md5: fetchedMd5,
        resume: await uploadResumeOf(db, assetId),
        onChunk: (saved: UploadResume) => {
          answered = true;
          return setUploadProgress(db, assetId, saved);
        },
        signal: transfer.signal,
      };
      uploaded = await untilStopped(opts.signal, (stop) => {
        stop.addEventListener("abort", () => transfer.abort(), { once: true });
        return opts.transport.uploadFile(input, (p) => {
          if (stop.aborted) return;
          if (p.total > 0) setQueueState(db, assetId, "uploading", p.sent / p.total).catch(() => undefined);
          opts.onProgress?.(assetId, p.sent, p.total);
        });
      });
    } catch (err) {
      if (opts.signal?.aborted) throw err;
      if (blockedBy === undefined && opts.gate) {
        const decision = await opts.gate.check();
        if (!decision.allowed) blockedBy = decision.reason;
      }
      if (blockedBy === undefined) throw err;
    } finally {
      unwatch?.();
    }
    if (!uploaded) {
      await setQueueState(db, assetId, "pending", 0);
      res.gated = blockedBy;
      return;
    }
    const { uploadId, md5: uploadedMd5 } = uploaded;

    const sentMd5 = uploadedMd5 ?? fetchedMd5 ?? rawMd5(hash, opts.userId);
    const completed = await untilStopped(opts.signal, (signal) =>
      opts.transport.complete({
        uploadId,
        filename,
        md5: sentMd5,
        userId: opts.userId,
        deviceCreatedAt: item.created_at ?? null,
        deviceModifiedAt: item.modified_at ?? null,
        signal,
      })
    ).catch(async (err: unknown) => {
      if (uploadIsStale(err)) await forgetUploadProgress(db, assetId);
      throw err;
    });

    if (sentMd5 !== rawMd5(hash, opts.userId)) await storeHash(db, assetId, sentMd5, opts.userId, now());
    await rememberUploadedHash(db, assetId, sentMd5 + String(opts.userId));
    await markDone(db, assetId, completed.photoId);
    res.uploaded += 1;
    opts.onUploaded?.(assetId);
  } catch (err) {
    if (opts.signal?.aborted) {
      await setQueueState(db, assetId, "pending", 0);
      throw new UploadAbortedError();
    }
    if (err instanceof AlbumUnknownError) {
      await holdUploadForAlbum(db, assetId, now());
      opts.log?.({ op: "upload", level: "warn", message: `held ${assetId}: album unknown (${err.message})` });
      res.held += 1;
      return;
    }
    const message = err instanceof Error ? err.message : String(err);
    if (err instanceof HttpError && err.status === 413) {
      await refuseUpload(db, assetId);
      res.failed += 1;
      res.lastError = message;
      return;
    }
    if ((await judgeUploadFailure(err, answered, opts.serverAnswers)) === "outage") {
      await setQueueState(db, assetId, "pending", 0);
      opts.log?.({ op: "upload", level: "warn", message: `server unreachable, ${assetId} waits: ${message}` });
      res.outage = SERVER_UNREACHABLE;
      return;
    }
    await failItem(db, assetId, message, opts, now, base, res);
  }
}
