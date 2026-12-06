/**
 * Sync orchestrator (doc 03 §1).
 *
 * `syncAll()` used to *be* the pipeline: a strict `await` chain of outbox replay
 * → remote delta → device scan → hashing → uploads → thumbs. On a real
 * 2867-photo library that shape failed three ways at once — hashing stalled
 * behind a full camera-roll enumeration, uploads never started because they sat
 * last behind the slowest steps, and the only record of progress was the call
 * stack, so a JS reload restarted everything from the top. A user watched 161
 * photos hash, reloaded, and the counter never moved again.
 *
 * So `syncAll()` no longer *runs* anything. It:
 *
 *   1. enqueues the jobs a full sync consists of (see `jobs/handlers.fullSyncJobs`),
 *   2. ensures the worker is running,
 *   3. resolves when the queue drains.
 *
 * Ordering, resumption and fairness are now properties of the `job_queue` table
 * and the worker's priority/round-robin rules, not of this file's control flow.
 * Progress is durable: kill the app mid-run and the surviving rows say exactly
 * what is left to do.
 *
 * The public surface is unchanged for callers — `syncAll`, `repairSync`,
 * `cancelSync`, `isSyncing`, `needsInitialSeed` all keep their signatures. The
 * *steps* moved from injected `SyncHooks` to injected {@link JobSeams}, which is
 * the same idea one layer down: the core stays pure and Node-testable against a
 * fake source, and the app wiring lives in ./run.
 */
import {
  appendSyncLog,
  clearMirror,
  getSyncState,
  SYNC_ENTITIES,
  type AppDatabase,
  type SyncLogEntry,
} from "@librephotos/local-db";
import { expireRequests } from "@/lib/requests";
import type { RemoteSyncSource } from "./remote/source";
import { SyncAbortedError, type PullOptions, type SyncProgress } from "./remote/delta";
import type { IntegrityReport } from "./integrity";
import { enqueueJobs, clearJobs } from "./jobs/queue";
import { formatSlowestByKind, runWorker, type WorkerStats } from "./jobs/worker";
import { JOB_KINDS, type JobSpec } from "./jobs/types";
import {
  backupJobs,
  createJobHandlers,
  fullSyncJobs,
  type JobSeams,
  type OutboxReplayResult,
} from "./jobs/handlers";

export type SyncReason = "login" | "foreground" | "refresh" | "connectivity" | "outbox" | "manual" | "wake";

export type { OutboxReplayResult };

/** Everything the app injects into a run. `source` is passed separately. */
export type SyncAllOptions = PullOptions &
  Omit<JobSeams, "source" | "pull" | "onIntegrity" | "onOutbox" | "onReseed"> & {
    reason?: SyncReason;
    /** Skip the favorite_min_rating check + integrity (used by repairSync). */
    skipIntegrity?: boolean;
    /** Called after every job settles, so the UI can refresh queue counters. */
    onWorkerProgress?: (stats: WorkerStats) => void;
    /** Yield hook between jobs (tests use a synchronous one). */
    yield?: () => Promise<void>;
    /** Safety valve on jobs processed in one drain. */
    maxJobs?: number;
  };

export type SyncResult = {
  reason: SyncReason;
  applied: number;
  deleted: number;
  reseeded: boolean;
  integrity: IntegrityReport | null;
  outbox: OutboxReplayResult | null;
  durationMs: number;
  /** Per-run queue statistics — jobs processed, succeeded, failed. */
  jobs: WorkerStats;
};

/** Whether a first full seed is still needed (photo mirror never completed). */
export async function needsInitialSeed(db: AppDatabase): Promise<boolean> {
  return (await getSyncState(db, "photo"))?.status !== "done";
}

export type RunSource = RemoteSyncSource | ((signal: AbortSignal) => RemoteSyncSource);

type JobList = () => JobSpec[];

type RunState = { requests: JobList[]; closed: boolean };

let inFlight: Promise<SyncResult> | null = null;
let controller: AbortController | null = null;
let current: RunState | null = null;
let lastRunAt = 0;

/** Timestamp (ms) of the last completed or attempted syncAll. */
export function lastSyncRunAt(): number {
  return lastRunAt;
}

/** True while a syncAll is in progress. */
export function isSyncing(): boolean {
  return inFlight != null;
}

/**
 * Cancel the in-flight run. Safe to call when idle, and safe to call on app
 * background: the worker stops between jobs and hands its claimed job back to
 * `pending` with the attempt refunded, so nothing is lost and nothing is
 * punished for being interrupted.
 */
export function cancelSync(): void {
  controller?.abort();
}

export async function stopSync(): Promise<void> {
  while (inFlight) {
    const running = inFlight;
    controller?.abort();
    await running.then(
      () => undefined,
      () => undefined
    );
  }
}

export function syncDueJobs(
  db: AppDatabase,
  source: RunSource,
  opts: SyncAllOptions = {}
): Promise<SyncResult> {
  return startRun(db, source, { ...opts, skipIntegrity: true }, () => []);
}

/**
 * Enqueue a full sync and drain the queue. Single-flight: concurrent callers
 * share the one in-flight drain (the jobs themselves are deduped by key, so an
 * overlapping trigger adds nothing anyway). The caller's `signal` is linked to
 * the shared controller.
 */
export function syncAll(
  db: AppDatabase,
  source: RunSource,
  opts: SyncAllOptions = {}
): Promise<SyncResult> {
  return startRun(db, source, opts, () => fullSyncJobs({ skipIntegrity: opts.skipIntegrity }));
}

/**
 * Backup-only run for the Backup tab: device scan → hash → upload, skipping the
 * remote delta pull (that is what "Sync now" is for). Uploads that land still
 * chain a photos delta, so the merged-timeline badge flips.
 */
export function syncBackupOnly(
  db: AppDatabase,
  source: RunSource,
  opts: SyncAllOptions = {}
): Promise<SyncResult> {
  return startRun(db, source, { ...opts, skipIntegrity: true }, backupJobs);
}

function startRun(
  db: AppDatabase,
  source: RunSource,
  opts: SyncAllOptions,
  jobs: JobList,
  prepare?: () => Promise<void>
): Promise<SyncResult> {
  expireRequests();
  if (inFlight && !prepare && current && !current.closed) {
    current.requests.push(jobs);
    return inFlight;
  }
  const previous = inFlight;
  if (prepare) controller?.abort();
  const own = new AbortController();
  const state: RunState = { requests: [], closed: false };
  controller = own;
  current = state;
  const signal = own.signal;
  if (opts.signal) {
    if (opts.signal.aborted) own.abort();
    else opts.signal.addEventListener("abort", () => own.abort(), { once: true });
  }

  const run = (async () => {
    if (previous) {
      await previous.then(
        () => undefined,
        () => undefined
      );
    }
    if (prepare) {
      if (signal.aborted) throw new SyncAbortedError();
      await prepare();
    }
    return await drain(db, typeof source === "function" ? source(signal) : source, { ...opts, signal }, jobs, state);
  })();
  const tracked: Promise<SyncResult> = run.finally(() => {
    state.closed = true;
    if (inFlight === tracked) {
      inFlight = null;
      controller = null;
      current = null;
    }
    lastRunAt = Date.now();
  });
  inFlight = tracked;
  return tracked;
}

function mergeStats(a: WorkerStats, b: WorkerStats): WorkerStats {
  const byKind = { ...a.byKind };
  const slowestByKind = { ...a.slowestByKind };
  for (const kind of JOB_KINDS) {
    const done = b.byKind[kind];
    if (done != null) byKind[kind] = (byKind[kind] ?? 0) + done;
    const slow = b.slowestByKind[kind];
    if (slow != null) slowestByKind[kind] = Math.max(slowestByKind[kind] ?? 0, slow);
  }
  return {
    processed: a.processed + b.processed,
    succeeded: a.succeeded + b.succeeded,
    failed: a.failed + b.failed,
    applied: a.applied + b.applied,
    deleted: a.deleted + b.deleted,
    byKind,
    slowest: Math.max(a.slowest, b.slowest),
    slowestByKind,
    stoppedReason: b.stoppedReason,
  };
}

async function drain(
  db: AppDatabase,
  source: RemoteSyncSource,
  opts: SyncAllOptions,
  jobs: JobList,
  state: RunState
): Promise<SyncResult> {
  const now = opts.now ?? Date.now();
  const reason = opts.reason ?? "foreground";
  const wallStart = Date.now();
  const log = (entry: SyncLogEntry): void => {
    appendSyncLog(db, entry, Date.now()).catch(() => undefined);
  };

  const wake = reason === "wake";
  if (!wake) log({ op: "run", level: "info", message: `start:${reason}` });

  // Results the handlers report back out of band — they belong to the *run*,
  // not to any single job. Held in one object rather than three `let`s so
  // TypeScript does not narrow them to their initial values across the await.
  const out: {
    integrity: IntegrityReport | null;
    outbox: OutboxReplayResult | null;
    reseeded: boolean;
  } = { integrity: null, outbox: null, reseeded: false };

  const seams: JobSeams = {
    source,
    getFavoriteMinRating: opts.skipIntegrity ? undefined : opts.getFavoriteMinRating,
    replayOutbox: opts.replayOutbox,
    scanChunk: opts.scanChunk,
    hashBatch: opts.hashBatch,
    uploadAsset: opts.uploadAsset,
    prefetchThumbs: opts.prefetchThumbs,
    backupEnabled: opts.backupEnabled,
    budgets: opts.budgets,
    skipIntegrity: opts.skipIntegrity,
    pull: { pageSize: opts.pageSize, onProgress: opts.onProgress },
    onIntegrity: (r) => {
      out.integrity = r;
    },
    onOutbox: (r) => {
      out.outbox = r;
    },
    onReseed: () => {
      out.reseeded = true;
    },
  };

  const takeRequests = async (): Promise<void> => {
    for (const list of state.requests.splice(0)) await enqueueJobs(db, list(), now);
  };

  let stats: WorkerStats | null = null;
  let pending: JobList[] = [jobs];
  while (pending.length > 0) {
    for (const list of pending) await enqueueJobs(db, list(), now);
    pending = state.requests.splice(0);
    if (pending.length > 0) continue;
    const pass = await runWorker(db, {
      handlers: createJobHandlers(seams),
      signal: opts.signal,
      log,
      takeRequests,
      yield: opts.yield,
      maxJobs: opts.maxJobs === undefined ? undefined : opts.maxJobs - (stats?.processed ?? 0),
      onProgress: opts.onWorkerProgress,
    });
    stats = stats ? mergeStats(stats, pass) : pass;
    pending = pass.stoppedReason === "drained" ? state.requests.splice(0) : [];
  }
  while (state.requests.length > 0) await takeRequests();
  state.closed = true;
  if (!stats) throw new SyncAbortedError();

  // A cancelled drain is not a completed sync. Throwing keeps the contract the
  // old sequence had (callers treat an abort as an error), and the queue rows
  // survive so the next run picks up exactly where this one stopped.
  if (stats.stoppedReason === "cancelled") throw new SyncAbortedError();

  const result: SyncResult = {
    reason,
    applied: stats.applied,
    deleted: stats.deleted,
    reseeded: out.reseeded,
    integrity: out.integrity,
    outbox: out.outbox,
    durationMs: Date.now() - wallStart,
    jobs: stats,
  };
  if (wake && stats.applied === 0 && stats.deleted === 0 && stats.failed === 0) return result;
  log({
    op: "run",
    level: stats.failed > 0 ? "warn" : "info",
    applied: stats.applied,
    deleted: stats.deleted,
    durationMs: result.durationMs,
    // The responsiveness numbers, in the one row that outlives the per-job rows:
    // however long the whole drain took, what the user feels is the longest
    // single job in it, and which kind that was.
    message:
      `done:${reason} — ${stats.processed} job(s), ${stats.failed} failed; ` +
      `slowest ${formatSlowestByKind(stats)}`,
  });
  return result;
}

/**
 * Manual "Repair sync": wipe the whole mirror and re-seed from zero. Also clears
 * the job queue, because a repair invalidates every cursor those jobs were
 * resuming from — leaving them would have the new seed race a stale continuation.
 */
export function repairSync(
  db: AppDatabase,
  source: RunSource,
  opts: SyncAllOptions = {}
): Promise<SyncResult> {
  return startRun(
    db,
    source,
    { ...opts, reason: "manual" },
    () => fullSyncJobs({ skipIntegrity: opts.skipIntegrity }),
    async () => {
      await clearMirror(db);
      await clearJobs(db);
      await appendSyncLog(db, { op: "reseed", level: "warn", message: "manual repair" }, Date.now());
    }
  );
}

export { SyncAbortedError, SYNC_ENTITIES };
export type { SyncProgress, JobSeams, WorkerStats };
