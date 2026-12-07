import { ApiError, endpoints, pollUntil, POLL_ACTIVE_MS, type ApiClient, type JobDetail } from "@librephotos/api-client";
import type { Toast } from "@/stores/toasts";

const LOOKUP_PAGE_SIZE = 100;

type JobLookup = { state: "found"; id: number } | { state: "gone" } | { state: "notYet" };

async function findOwnJob(client: ApiClient, jobId: string): Promise<JobLookup> {
  const page = await endpoints.fetchJobs(client, 1, LOOKUP_PAGE_SIZE, { mine: true });
  const job = page.results.find((candidate) => candidate.job_id === jobId);
  if (job) return { state: "found", id: job.id };
  return page.next === null ? { state: "gone" } : { state: "notYet" };
}

const isGone = (error: unknown) => error instanceof ApiError && error.status === 404;

export async function followJob(
  client: ApiClient,
  jobId: string,
  signal: AbortSignal,
  intervalMs: number = POLL_ACTIVE_MS
): Promise<JobDetail | null> {
  const lookup = await pollUntil(() => findOwnJob(client, jobId), {
    isDone: (found) => found.state !== "notYet",
    intervalMs,
    signal,
  });
  if (lookup.state !== "found") return null;
  try {
    return await pollUntil(() => endpoints.fetchJob(client, lookup.id), {
      isDone: (job) => job.finished,
      intervalMs,
      signal,
    });
  } catch (error) {
    if (isGone(error)) return null;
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
  if (job === null) return [{ level: "info", message: t("library.emptyTrashLost") }];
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
