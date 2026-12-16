/**
 * App-side wiring for the sync orchestrator. Binds the pure job handlers to the
 * real api-client source, the user's favorite_min_rating, the expo device/upload
 * seams — and mirrors queue progress into the sync UI store. This module imports
 * the app singletons (apiClient, secure-store, expo-file-system), so it is NEVER
 * imported by the Node unit tests; those drive the orchestrator core directly
 * against a fake source.
 *
 * Each seam below is one *job's worth* of work, not one pipeline stage: a scan
 * chunk, a hash batch, a single upload. The queue decides what runs next.
 */
import { AppState } from "react-native";
import { endpoints, serverAnswers, userIdFromAccessToken } from "@librephotos/api-client";
import {
  enqueueBackups,
  getBackupConfig,
  isSharedUpload,
  queueSummary,
  requestMediaDiff,
  type AppDatabase,
} from "@librephotos/local-db";
import { apiClient } from "@/lib/apiClient";
import { runClient } from "@/lib/requests";
import { tokenStorage } from "@/lib/tokenStorage";
import { useSettingsStore } from "@/stores/settings";
import { useSyncStore } from "@/stores/sync";
import { refreshMemoriesReminders } from "@/features/memories/reminders";
import {
  repairSync,
  syncAll,
  syncBackupOnly,
  syncDueJobs,
  type SyncAllOptions,
  type SyncReason,
  type SyncResult,
} from "./orchestrator";
import { createApiSyncSource } from "./remote/source";
import { replayOutbox } from "./outbox/executor";
import { prefetchNewThumbs } from "./thumb-prefetch";
import { syncDeviceMedia } from "./device/media-sync";
import { runHashPass } from "./device/hasher";
import { createExpoMediaProvider } from "./device/expo-media-provider";
import { createExpoAssetHasher } from "./device/expo-asset-hasher";
import type { MediaProvider, AssetHasher, AssetMaterializer } from "./device/types";
import { createExcludedAlbumCheck } from "./upload/selection";
import { runUploadItem } from "./upload/worker";
import { makeUploadGate, type DeviceProbe } from "./upload/gate";
import { createExpoUploadTransport } from "./upload/expo-transport";
import { createExpoDeviceProbe } from "./upload/expo-probe";
import { jobQueueSnapshot } from "./jobs/status";
import { createAdaptiveYield } from "./activity";
import { createPause } from "./pause";
import type { UploadTransport } from "./upload/transport";
import { accountKey, activeAccount, isActiveAccount, type Account } from "./account";
import { createDrainWake } from "./drain-wake";
import { createMediaChangeGate } from "./media-change";

const sourceFor = (signal: AbortSignal) => createApiSyncSource(runClient(apiClient, signal));

// Lazy app singletons for the device/upload seams (each pulls an expo native
// module, so they are created on first use, never at import time).
let mediaProvider: MediaProvider | null = null;
let assetHasher: (AssetHasher & AssetMaterializer) | null = null;
let uploadTransport: { key: string; transport: UploadTransport } | null = null;
let deviceProbe: DeviceProbe | null = null;
function getMediaProvider(): MediaProvider {
  return (mediaProvider ??= createExpoMediaProvider());
}
function getAssetHasher(): AssetHasher & AssetMaterializer {
  return (assetHasher ??= createExpoAssetHasher());
}
async function accessTokenOf(account: Account): Promise<string | null> {
  const token = await tokenStorage.getAccessToken();
  return isActiveAccount(account) && userIdFromAccessToken(token) === account.userId ? token : null;
}
function getUploadTransport(account: Account): UploadTransport {
  const key = accountKey(account);
  if (uploadTransport?.key !== key) {
    uploadTransport = {
      key,
      transport: createExpoUploadTransport({
        serverAddress: () => account.serverUrl,
        getAccessToken: () => accessTokenOf(account),
      }),
    };
  }
  return uploadTransport.transport;
}
function getDeviceProbe(): DeviceProbe {
  return (deviceProbe ??= createExpoDeviceProbe());
}

const drainWake = createDrainWake((db) => {
  void runDueJobs(db);
});

async function armDrainWake(db: AppDatabase, overdue: boolean): Promise<void> {
  await drainWake.arm(db, { overdue }).catch(() => null);
}

/** Push the current queue snapshot to the UI store after every job settles. */
async function publishQueue(db: AppDatabase): Promise<void> {
  useSyncStore.getState().setQueue(await jobQueueSnapshot(db));
}

/**
 * The worker's between-jobs yield. Backs the pipeline off while the user is
 * touching the app and lets it run flat out when they are not — the difference
 * between "a scan is running" and "the app is unresponsive". One instance, so
 * every run (full sync, backup-only, repair) shares the same policy.
 */
const pause = createPause({
  isActive: () => AppState.currentState === "active",
  onChange: (listener) => {
    AppState.addEventListener("change", listener);
  },
});
const adaptiveYield = createAdaptiveYield({ sleep: pause });
const yieldBriefly = () => pause(0);

/** Build the seams shared by every app-side run. */
function appSeams(account: Account): SyncAllOptions {
  const { userId } = account;
  return {
    yield: adaptiveYield,
    onProgress: (p) => useSyncStore.getState().setProgress(p),
    getFavoriteMinRating: async (ctx) => {
      try {
        const user = await endpoints.fetchUserSelfDetails(runClient(apiClient, ctx.signal), userId);
        return user.favorite_min_rating;
      } catch {
        return null;
      }
    },

    replayOutbox: (ctx, budget) => replayOutbox(ctx.db, { signal: ctx.signal, log: ctx.log, maxRows: budget }),

    // One chunk of the camera roll. `maxAssetsPerRun` is what makes it a chunk:
    // the scan stores an ascending per-album watermark, so a truncated pass
    // resumes exactly where it stopped on the next job instead of re-walking the
    // library from the start (which is what used to make a reload fatal).
    scanChunk: async (ctx, budget) => {
      try {
        const result = await syncDeviceMedia(ctx.db, getMediaProvider(), {
          signal: ctx.signal,
          log: ctx.log,
          maxAssetsPerRun: budget,
          yield: yieldBriefly,
          onProgress: (p) => useSyncStore.getState().setDeviceProgress(p),
        });
        return {
          complete: result.complete,
          added: result.added,
          scanned: result.scanned,
          diffDue: result.diffDue,
        };
      } finally {
        useSyncStore.getState().setDeviceProgress(null);
      }
    },

    // One batch of md5s over new/changed images (videos are hashed lazily at
    // upload time). Enqueuing uploads is the job handler's business, not ours.
    hashBatch: async (ctx, budget) => {
      const result = await runHashPass(ctx.db, getAssetHasher(), {
        userId,
        signal: ctx.signal,
        log: ctx.log,
        maxAssets: budget,
        batchSize: budget,
        yield: yieldBriefly,
      });
      // Materialise upload_queue rows for whatever just became hashable; the
      // handler then opens an upload window over them. iCloud-deferred assets
      // are queued too — unhashed and sorted last — because the upload path is
      // the only place allowed to fetch their bytes, and it hashes them on the
      // way out.
      if ((await getBackupConfig(ctx.db)).enabled) (await enqueueBackups(ctx.db));
      return {
        hashed: result.hashed,
        failed: result.failed,
        deferred: result.deferred,
        more: result.more === true,
      };
    },

    uploadAsset: async (ctx, assetId) => {
      const config = await getBackupConfig(ctx.db);
      if (!config.enabled && !(await isSharedUpload(ctx.db, assetId))) return { uploaded: false, skipped: true };

      const gate = makeUploadGate(
        { wifiOnly: config.wifiOnly, chargingOnly: config.chargingOnly },
        getDeviceProbe()
      );
      // Publish the gate decision so the Backup screen can name the blocker
      // ("Waiting for Wi-Fi") instead of showing a stalled queue with no reason.
      const decision = await gate.check();
      useSyncStore.getState().setGate(decision);
      if (!decision.allowed) return { uploaded: false, skipped: false, gated: decision.reason };

      const result = await runUploadItem(ctx.db, assetId, {
        userId,
        serverAnswers: () => serverAnswers(runClient(apiClient, ctx.signal)),
        transport: getUploadTransport(account),
        gate,
        inExcludedAlbum: createExcludedAlbumCheck(ctx.db, getMediaProvider()),
        materialize: (asset, signal) => getAssetHasher().materialize(asset, signal),
        mediaAccess: async () => {
          const permission = await getMediaProvider().getPermissions();
          return permission.granted ? permission.accessPrivileges : "none";
        },
        signal: ctx.signal,
        log: ctx.log,
        onProgress: (id, sent, total) =>
          useSyncStore.getState().setProgress({
            entity: "photo",
            current: sent,
            total: Math.max(total, 1),
            phase: "delta",
          }),
      });
      // `failed` must survive this hop. Dropping it is how a 403 on
      // /api/upload/complete/ used to report a *done* job with applied=0 — a
      // queue that believed it had succeeded and therefore never retried.
      return {
        uploaded: result.uploaded,
        skipped: result.skipped,
        gated: result.gated,
        held: result.held,
        waitsForAccess: result.waitsForAccess,
        failed: result.failed,
        error: result.error,
      };
    },

    prefetchThumbs: async (ctx, limit) => {
      const token = await accessTokenOf(account);
      const fetched = await prefetchNewThumbs(ctx.db, {
        serverAddress: account.serverUrl,
        accessToken: token,
        capBytes: useSettingsStore.getState().thumbCapBytes,
        limit,
        signal: ctx.signal,
      });
      return { fetched, more: fetched >= limit };
    },

    backupEnabled: async (db) => (await getBackupConfig(db)).enabled,
  };
}

/** Live upload-queue summary for the Backup screen header. */
export async function backupQueueSummary(db: AppDatabase) {
  return await queueSummary(db);
}

export function registerDeviceMediaListener(
  db: AppDatabase,
  getUserId: () => number | null
): () => void {
  void requestMediaDiff(db).catch(() => undefined);
  const gate = createMediaChangeGate(
    {
      requestDiff: () => {
        void requestMediaDiff(db).catch(() => undefined);
      },
      runScan: () => {
        void runBackupNow(db, getUserId());
      },
    },
    {
      now: () => Date.now(),
      setTimeout: (fire, ms) => setTimeout(fire, ms),
      clearTimeout: (handle) => clearTimeout(handle),
    }
  );
  const sub = getMediaProvider().addChangeListener(() => gate.onChange());
  return () => {
    gate.cancel();
    sub.remove();
  };
}

export type RunSyncOptions = {
  userId?: number | null;
  reason: SyncReason;
  signal?: AbortSignal;
  /**
   * Cap on jobs processed in this drain. The OS background window is short and
   * unpredictable, so the background task passes one: whatever prefix completes
   * is durable, and the rest stays queued for the next window.
   */
  maxJobs?: number;
};

function accountFor(userId: number | null | undefined): Account | null {
  const account = activeAccount();
  return account && (userId == null || userId === account.userId) ? account : null;
}

async function runDueJobs(db: AppDatabase): Promise<void> {
  const account = accountFor(null);
  if (!account) return;
  useSyncStore.getState().setRunning(true, "wake");
  try {
    await syncDueJobs(db, sourceFor, {
      ...appSeams(account),
      reason: "wake",
      onWorkerProgress: () => {
        publishQueue(db).catch(() => undefined);
      },
    });
  } catch (err) {
    useSyncStore.getState().setError(err instanceof Error ? err.message : String(err));
  } finally {
    await publishQueue(db);
    useSyncStore.getState().setRunning(false);
    await armDrainWake(db, true);
  }
}

/** Run a full sync (single-flight in the orchestrator), updating the UI store. */
export async function runSync(db: AppDatabase, opts: RunSyncOptions): Promise<SyncResult | null> {
  const account = accountFor(opts.userId);
  if (!account) return null;
  useSyncStore.getState().setRunning(true, opts.reason);
  try {
    const result = await syncAll(db, sourceFor, {
      ...appSeams(account),
      reason: opts.reason,
      signal: opts.signal,
      maxJobs: opts.maxJobs,
      onWorkerProgress: () => {
        publishQueue(db).catch(() => undefined);
      },
    });
    useSyncStore.getState().setResult(result);
    // New or removed photos change which days have memories. Awaited, so a
    // background pass plans them before the OS suspends it.
    await refreshMemoriesReminders(db);
    return result;
  } catch (err) {
    useSyncStore.getState().setError(err instanceof Error ? err.message : String(err));
    return null;
  } finally {
    await publishQueue(db);
    useSyncStore.getState().setRunning(false);
    await armDrainWake(db, opts.maxJobs === undefined);
  }
}

/**
 * Backup-only run for the Backup tab: device scan → hash → upload, skipping the
 * heavy remote delta pull (that's what "Sync now" is for). Uploads that land
 * chain a photos delta so the merged-timeline badge flips. Returns the resulting
 * queue summary.
 */
export async function runBackupNow(
  db: AppDatabase,
  userId?: number | null,
  opts: { maxJobs?: number } = {}
) {
  const account = accountFor(userId);
  if (!account) return await queueSummary(db);
  useSyncStore.getState().setRunning(true, "manual");
  try {
    await syncBackupOnly(db, sourceFor, {
      ...appSeams(account),
      reason: "manual",
      maxJobs: opts.maxJobs,
      onWorkerProgress: () => {
        publishQueue(db).catch(() => undefined);
      },
    });
  } catch (err) {
    useSyncStore.getState().setError(err instanceof Error ? err.message : String(err));
  } finally {
    await publishQueue(db);
    useSyncStore.getState().setRunning(false);
    await armDrainWake(db, opts.maxJobs === undefined);
  }
  return await queueSummary(db);
}

/** Manual "Repair sync": wipe the mirror and reseed. */
export async function repair(db: AppDatabase, userId?: number | null): Promise<SyncResult | null> {
  const account = accountFor(userId);
  if (!account) return null;
  useSyncStore.getState().setRunning(true, "manual");
  try {
    const result = await repairSync(db, sourceFor, {
      ...appSeams(account),
      onWorkerProgress: () => {
        publishQueue(db).catch(() => undefined);
      },
    });
    useSyncStore.getState().setResult(result);
    // New or removed photos change which days have memories. Awaited, so a
    // background pass plans them before the OS suspends it.
    await refreshMemoriesReminders(db);
    return result;
  } catch (err) {
    useSyncStore.getState().setError(err instanceof Error ? err.message : String(err));
    return null;
  } finally {
    await publishQueue(db);
    useSyncStore.getState().setRunning(false);
    await armDrainWake(db, true);
  }
}
