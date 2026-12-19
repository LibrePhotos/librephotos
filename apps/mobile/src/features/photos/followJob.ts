import {
  ApiError,
  endpoints,
  isNetworkFailure,
  pollUntil,
  PollTimeoutError,
  POLL_ACTIVE_MS,
  type ApiClient,
  type JobDetail,
} from "@librephotos/api-client";
import type { Toast } from "@/stores/toasts";

const LOOKUP_PAGE_SIZE = 100;
export const LOOKUP_TIMEOUT_MS = 60_000;
export const FOLLOW_TIMEOUT_MS = 30 * 60_000;

type JobLookup = { state: "found"; id: number } | { state: "gone" } | { state: "notYet" };

const NOT_YET: JobLookup = { state: "notYet" };

async function findOwnJob(client: ApiClient, jobId: string): Promise<JobLookup> {
  const page = await endpoints.fetchJobs(client, 1, LOOKUP_PAGE_SIZE, { mine: true });
  const job = page.results.find((candidate) => candidate.job_id === jobId);
  if (job) return { state: "found", id: job.id };
  return page.next === null ? { state: "gone" } : NOT_YET;
}

const isGone = (error: unknown) => error instanceof ApiError && error.status === 404;

const isTransient = (error: unknown) => isNetworkFailure(error) || (error instanceof ApiError && error.status >= 500);

async function retrying<T>(check: () => Promise<T>, meanwhile: T): Promise<T> {
  try {
    return await check();
  } catch (error) {
    if (isTransient(error)) return meanwhile;
    throw error;
  }
}

export type FollowOptions = { intervalMs?: number; lookupTimeoutMs?: number; timeoutMs?: number };

export async function followJob(
  client: ApiClient,
  jobId: string,
  signal: AbortSignal,
  { intervalMs = POLL_ACTIVE_MS, lookupTimeoutMs = LOOKUP_TIMEOUT_MS, timeoutMs = FOLLOW_TIMEOUT_MS }: FollowOptions = {}
): Promise<JobDetail | null> {
  try {
    const lookup = await pollUntil(() => retrying(() => findOwnJob(client, jobId), NOT_YET), {
      isDone: (found) => found.state !== "notYet",
      intervalMs,
      signal,
      timeoutMs: lookupTimeoutMs,
    });
    if (lookup.state !== "found") return null;
    return await pollUntil(() => retrying<JobDetail | null>(() => endpoints.fetchJob(client, lookup.id), null), {
      isDone: (job) => job?.finished === true,
      intervalMs,
      signal,
      timeoutMs,
    });
  } catch (error) {
    if (error instanceof PollTimeoutError || isGone(error)) return null;
    throw error;
  }
}

const countIn = (result: JobDetail["result"], key: string): number | null => {
  const value = result?.[key];
  return typeof value === "number" ? value : null;
};

type Translate = (key: string, options?: Record<string, number>) => string;

export function emptyTrashToasts(
  job: Pick<JobDetail, "cancelled" | "failed" | "result"> | null,
  t: Translate
): Omit<Toast, "id">[] {
  if (job === null) return [{ level: "info", message: t("library.emptyTrashUnknown") }];
  if (job.cancelled) return [{ level: "info", message: t("library.emptyTrashCancelled") }];
  const deleted = countIn(job.result, "deleted");
  const failed = countIn(job.result, "failed_count");
  const driveAway = countIn(job.result, "drive_away_count") ?? 0;
  const unrecognised = countIn(job.result, "unrecognised_count") ?? 0;
  const toasts: Omit<Toast, "id">[] = [];
  const jobFailed = { level: "error", message: t("library.emptyTrashJobFailed") } as const;
  if (deleted === null) toasts.push(jobFailed);
  else if (failed) toasts.push({ level: "error", message: t("library.emptyTrashWithErrors", { deleted, count: failed }) });
  else if (job.failed) toasts.push(jobFailed);
  else if (deleted || !(driveAway || unrecognised))
    toasts.push({ level: "info", message: t("library.emptyTrashDone", { count: deleted }) });
  if (driveAway) toasts.push({ level: "error", message: t("library.emptyTrashKeptDriveAway", { count: driveAway }) });
  if (unrecognised)
    toasts.push({ level: "error", message: t("library.emptyTrashKeptUnrecognised", { count: unrecognised }) });
  return toasts;
}
