import {
  adoptServerInstance,
  checkClaim,
  claimExistenceChecks,
  claimNextUpload,
  enqueueBackups,
  forgetUploadProgress,
  markAbsent,
  markDone,
  markFailed,
  markSetFlagsForSync,
  markSkipped,
  refuseUpload,
  resetInFlightUploads,
  setFileHashes,
  setQueueState,
  setUploadProgress,
  uploadClaim,
  type ClaimedCheck,
  type ClaimedUpload,
} from "@librephotos/local-db";
import { ApiError, endpoints, forUser, nativeFilePart, withRequest, type ApiClient } from "@librephotos/api-client/core";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { db, hub } from "../db/database";
import { md5File, statPaths } from "../db/seams";
import { syncLocalFlags } from "../edits/serverSync";
import { t } from "../i18n";
import { inTauri } from "../ipc";
import { errorMessage, isUnreachable, NotSignedIn, serverCall } from "./errors";
import { client, isSignedIn, loadSession, onSessionChange, serverUrl, signedInUser } from "./session";

export type Upload = { name: string; sent: number; total: number };
export type BackupStats = {
  uploads: Upload[];
  rate: number;
  uploadedFiles: number;
  uploadedBytes: number;
  error: string | null;
};

export const CHUNK_BYTES = 1_000_000;
const CHECK_BATCH = 32;
const CHECK_CONCURRENCY = 4;
const UPLOAD_CONCURRENCY = 2;
const IDLE_MS = 5_000;
const OFFLINE_MS = 15_000;
const RATE_WINDOW_MS = 8_000;
const SERVER_INSTANCE_CHECK_MS = 10 * 60_000;

export function localIso(ms: number): string {
  const d = new Date(ms);
  const off = -d.getTimezoneOffset();
  const pad = (n: number, w = 2) => String(Math.trunc(Math.abs(n))).padStart(w, "0");
  const local = new Date(ms + off * 60_000).toISOString().slice(0, 23);
  return `${local}${off >= 0 ? "+" : "-"}${pad(off / 60)}:${pad(off % 60)}`;
}

const current = new Map<string, Upload>();
const samples: { at: number; bytes: number }[] = [];
let uploadedFiles = 0;
let uploadedBytes = 0;
let lastError: string | null = null;
let jobIds: string[] = [];
let paused = false;
const running = new Map<AbortController, Account>();
const listeners = new Set<() => void>();
let wakers: (() => void)[] = [];

function changed(): void {
  for (const listener of listeners) listener();
}

export function onBackupChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function backupStats(): BackupStats {
  const now = performance.now();
  while (samples.length > 0 && now - (samples[0]?.at ?? now) > RATE_WINDOW_MS) samples.shift();
  const first = samples[0];
  const secs = first ? Math.max(1, (now - first.at) / 1000) : 1;
  return {
    uploads: [...current.values()].map(u => ({ ...u })),
    rate: samples.reduce((sum, s) => sum + s.bytes, 0) / secs,
    uploadedFiles,
    uploadedBytes,
    error: lastError,
  };
}

function setError(error: string | null): void {
  if (error === lastError) return;
  lastError = error;
  changed();
}

export function wakeBackup(): void {
  const all = wakers;
  wakers = [];
  for (const wake of all) wake();
}

type Account = { url: string | null; user: number };

class Stopped extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "Stopped";
  }
}

const sameAccount = (a: Account) => a.url === serverUrl() && a.user === signedInUser();

function stopJobs(which: (account: Account) => boolean, reason: string): void {
  for (const [job, account] of running) if (which(account)) job.abort(new Stopped(reason));
}

export function setUploadsPaused(on: boolean): void {
  paused = on;
  if (on) stopJobs(() => true, t("backupErrors.paused"));
}

export function stopJobsOfOtherAccounts(): void {
  stopJobs(account => !sameAccount(account), t("backupErrors.accountChanged"));
}

async function readPaused(): Promise<void> {
  const state = await invoke<{ paused: boolean }>("server_status").catch(() => null);
  if (state) setUploadsPaused(state.paused);
}

function stoppable(api: ApiClient, signal: AbortSignal): ApiClient {
  return withRequest(api, async (endpoint, options) => {
    signal.throwIfAborted();
    return await api.request(endpoint, { ...options, signal });
  });
}

function idle(ms: number): Promise<void> {
  return new Promise(resolve => {
    const done = () => {
      window.clearTimeout(timer);
      resolve();
    };
    const timer = window.setTimeout(() => {
      wakers = wakers.filter(w => w !== done);
      resolve();
    }, ms);
    wakers.push(done);
  });
}

const sleep = (ms: number) => new Promise<void>(resolve => window.setTimeout(resolve, ms));

async function pool<T>(items: T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const lane = async () => {
    while (next < items.length) {
      const item = items[next++];
      if (item !== undefined) await work(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
}

function userId(): number {
  const id = signedInUser();
  if (id === null) throw new NotSignedIn();
  return id;
}

const md5Of = (hash: string) => hash.slice(0, 32);

export async function checkServerInstance(force = false): Promise<boolean> {
  if (!isSignedIn()) return false;
  if (!force && lastInstanceCheck > 0 && Date.now() - lastInstanceCheck < SERVER_INSTANCE_CHECK_MS) {
    return false;
  }
  if (instanceCheckInFlight) return await instanceCheckInFlight;
  const account = { url: serverUrl(), user: userId() };
  lastInstanceCheck = Date.now();
  const run = (async () => {
    try {
      const counts = await serverCall(() => endpoints.syncCounts(forUser(client, account.user)));
      if (!sameAccount(account) || !counts.database_id) return false;
      const changed = await adoptServerInstance(db, counts.database_id);
      if (changed) {
        await enqueueBackups(db);
        wakeBackup();
      }
      return changed;
    } catch {
      return false;
    }
  })().finally(() => {
    if (instanceCheckInFlight === run) instanceCheckInFlight = null;
  });
  instanceCheckInFlight = run;
  return await run;
}

async function syncFlags(assetId: string): Promise<void> {
  try {
    await markSetFlagsForSync(db, [assetId]);
    await syncLocalFlags();
  } catch (e: unknown) {
    console.warn("[backup] hidden and archived:", e);
  }
}

export async function runCheck(item: ClaimedCheck): Promise<void> {
  const claim = checkClaim(item);
  try {
    const account = { url: serverUrl(), user: userId() };
    const answer = await serverCall(() => endpoints.uploadExists(forUser(client, account.user), md5Of(item.hash), account.user));
    if (!sameAccount(account)) await setQueueState(db, claim, "pending");
    else if (answer.exists) {
      await markSkipped(db, claim);
      await syncFlags(item.asset_id);
    } else await markAbsent(db, claim);
  } catch (error) {
    if (await isUnreachable(error, client)) {
      await setQueueState(db, claim, "pending");
      throw error;
    }
    await markFailed(db, claim, errorMessage(error));
  }
}

async function checkLoop(): Promise<void> {
  for (;;) {
    if (!isSignedIn()) {
      await idle(IDLE_MS);
      continue;
    }
    await checkServerInstance().catch(() => false);
    const items = await claimExistenceChecks(db, CHECK_BATCH).catch(() => []);
    if (items.length === 0) {
      await idle(IDLE_MS);
      continue;
    }
    let offline: unknown = null;
    await pool(items, CHECK_CONCURRENCY, item =>
      runCheck(item).catch((error: unknown) => {
        offline = error;
      }),
    );
    wakeBackup();
    if (offline !== null) {
      setError(errorMessage(offline));
      await sleep(OFFLINE_MS);
    } else {
      setError(null);
    }
  }
}

function offsetOf(body: unknown): number | null {
  if (typeof body !== "object" || body === null || !("offset" in body)) return null;
  return typeof body.offset === "number" ? body.offset : null;
}

const STALE_UPLOAD_DETAIL = /md5 checksum does not match|already been marked as complete/;

function uploadIsStale(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  if (error.status === 404 || error.status === 410) return true;
  const detail = error.serverMessage ?? "";
  return error.status === 400 && STALE_UPLOAD_DETAIL.test(detail);
}

async function prepare(job: ClaimedUpload, path: string, user: number) {
  const [now] = await statPaths([path]);
  if (!now) throw new Error(t("backupErrors.gone", { path }));
  if (now.size === 0) throw new Error(t("backupErrors.empty"));
  const fresh = now.size === job.size_bytes && now.mtimeMs === job.modified_at;
  let md5 = job.hash && fresh ? md5Of(job.hash) : null;
  if (!md5) {
    md5 = await md5File(path);
    await setFileHashes(db, [{ path, md5 }], user, Date.now(), new Map([[path, { size_bytes: now.size, modified_at: now.mtimeMs }]]));
  }
  const resume = fresh && job.upload_id ? { uploadId: job.upload_id, offset: Math.min(Math.max(job.upload_offset, 0), now.size) } : null;
  return { md5, size: now.size, mtime: now.mtimeMs, uploadId: resume?.uploadId ?? null, offset: resume?.offset ?? 0 };
}

type Outcome = { kind: "skipped" } | { kind: "done"; photoId: string };

async function upload(job: ClaimedUpload, account: Account, signal: AbortSignal): Promise<Outcome> {
  const path = job.uri;
  if (!path) throw new Error(t("backupErrors.noPath"));
  const { user } = account;
  const api = stoppable(forUser(client, user), signal);
  const prep = await prepare(job, path, user);
  const known = await serverCall(() => endpoints.uploadExists(api, prep.md5, user));
  if (known.exists) return { kind: "skipped" };

  const name = job.name ?? path.split(/[\\/]/).pop() ?? "file";
  const progress: Upload = { name, sent: prep.offset, total: prep.size };
  current.set(job.asset_id, progress);
  changed();
  let uploadId = prep.uploadId;
  let offset = prep.offset;
  let restarts = 0;
  while (offset < prep.size) {
    const len = Math.min(CHUNK_BYTES, prep.size - offset);
    const form = new FormData();
    form.append("file", nativeFilePart({ path, offset, len }, name));
    form.append("offset", String(offset));
    form.append("md5", prep.md5);
    if (uploadId) form.append("upload_id", uploadId);
    let answer;
    try {
      answer = await serverCall(() => endpoints.uploadChunk(api, { form_data: form, offset, chunk_size: len }));
    } catch (error) {
      const serverOffset = error instanceof ApiError && error.status === 400 ? offsetOf(error.body) : null;
      if (serverOffset !== null && uploadId && restarts < 3) {
        restarts++;
        offset = serverOffset;
        continue;
      }
      if (error instanceof ApiError && (error.status === 404 || error.status === 410) && uploadId && restarts < 3) {
        restarts++;
        uploadId = null;
        offset = 0;
        continue;
      }
      throw error;
    }
    if (answer.offset <= offset) throw new Error(t("backupErrors.kept", { kept: answer.offset, total: offset + len }));
    const sent = answer.offset - offset;
    uploadId = answer.upload_id;
    offset = answer.offset;
    await setUploadProgress(db, uploadClaim(job), { uploadId, offset, fraction: offset / prep.size });
    samples.push({ at: performance.now(), bytes: sent });
    uploadedBytes += sent;
    progress.sent = offset;
    changed();
  }
  if (!uploadId) throw new Error(t("backupErrors.noUploadId"));

  const form = new FormData();
  form.append("upload_id", uploadId);
  form.append("md5", prep.md5);
  form.append("filename", name);
  form.append("device_modified_at", localIso(prep.mtime));
  const done = await serverCall(() => endpoints.completeUpload(api, form)).catch(async (error: unknown) => {
    if (uploadIsStale(error)) await forgetUploadProgress(db, uploadClaim(job));
    throw error;
  });
  if (done.job_id) jobIds.push(done.job_id);
  uploadedFiles++;
  if (!done.photo_id) throw new Error(t("backupErrors.noPhoto"));
  return { kind: "done", photoId: done.photo_id };
}

async function seal(): Promise<void> {
  if (jobIds.length === 0) return;
  const ids = jobIds;
  jobIds = [];
  try {
    await serverCall(() => endpoints.sealUploadImports(client, ids));
  } catch {
    jobIds.push(...ids);
  }
}

export async function runUpload(job: ClaimedUpload): Promise<{ offline: boolean }> {
  const claim = uploadClaim(job);
  const stop = new AbortController();
  let offline = false;
  try {
    const account = { url: serverUrl(), user: userId() };
    running.set(stop, account);
    if (paused) stop.abort(new Stopped(t("backupErrors.paused")));
    const outcome = await upload(job, account, stop.signal);
    if (!sameAccount(account)) await setQueueState(db, claim, "pending");
    else {
      if (outcome.kind === "done") await markDone(db, claim, outcome.photoId);
      else await markSkipped(db, claim);
      await syncFlags(job.asset_id);
    }
    setError(null);
  } catch (error) {
    if (!stop.signal.aborted && error instanceof ApiError && error.status === 413) {
      console.warn(`[backup] ${job.uri ?? job.asset_id}: the server refused a part as too large (HTTP 413)`);
      await refuseUpload(db, claim).catch(() => undefined);
      return { offline };
    }
    offline = !stop.signal.aborted && (await isUnreachable(error, client));
    if (stop.signal.aborted || offline) {
      await setQueueState(db, claim, "pending").catch(() => undefined);
      if (offline) setError(errorMessage(error));
    } else {
      console.warn(`[backup] ${job.uri ?? job.asset_id}: ${errorMessage(error)}`);
      await markFailed(db, claim, errorMessage(error)).catch(() => undefined);
    }
  } finally {
    running.delete(stop);
    current.delete(job.asset_id);
    changed();
  }
  return { offline };
}

async function uploadLoop(): Promise<void> {
  for (;;) {
    if (!isSignedIn() || paused) {
      await idle(IDLE_MS);
      continue;
    }
    const job = await claimNextUpload(db).catch(() => null);
    if (!job) {
      await seal();
      await idle(IDLE_MS);
      continue;
    }
    const { offline } = await runUpload(job);
    if (offline) await sleep(OFFLINE_MS);
  }
}

let started = false;
let lastInstanceCheck = 0;
let instanceCheckInFlight: Promise<boolean> | null = null;

export function startBackup(): void {
  if (started || !inTauri) return;
  started = true;
  void (async () => {
    await loadSession().catch(() => undefined);
    await readPaused();
    await resetInFlightUploads(db).catch(() => undefined);
    onSessionChange(() => {
      lastInstanceCheck = 0;
      stopJobsOfOtherAccounts();
      wakeBackup();
    });
    hub.watch(["upload_queue"], wakeBackup);
    void listen("server://status", () => {
      void readPaused().then(wakeBackup);
    });
    void checkLoop();
    for (let i = 0; i < UPLOAD_CONCURRENCY; i++) void uploadLoop();
  })();
}
