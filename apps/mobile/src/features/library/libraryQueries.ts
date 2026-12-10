import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  endpoints,
  jobKeys,
  jobListRefetchInterval,
  pollWhile,
  statsKeys,
  useApiClient,
  type Job,
  type ProcessingStatus,
} from "@librephotos/api-client";

export const JOB_PAGE_SIZE = 20;

type QueryState = { data: unknown; isError: boolean; isFetching: boolean };

export function isWaiting(query: QueryState): boolean {
  return query.data === undefined && query.isFetching;
}

export function hasFailed(query: QueryState): boolean {
  return query.isError && !query.isFetching;
}

export type JobOutcome = "queued" | "running" | "failed" | "cancelled" | "completed";

export function jobOutcome(job: Pick<Job, "finished" | "failed" | "cancelled" | "started_at">): JobOutcome {
  if (!job.finished) return job.started_at ? "running" : "queued";
  if (job.failed) return "failed";
  if (job.cancelled) return "cancelled";
  return "completed";
}

export function useLibraryJobs(mine: boolean, enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: jobKeys.list({ page: 1, pageSize: JOB_PAGE_SIZE, mine }),
    queryFn: () => endpoints.fetchJobs(client, 1, JOB_PAGE_SIZE, { mine }),
    refetchInterval: jobListRefetchInterval,
    enabled,
  });
}

const processingInterval = pollWhile<ProcessingStatus>((status) => status.stages.some((stage) => stage.running_job !== null));

export function useProcessingStatus(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: jobKeys.processingStatus(),
    queryFn: () => endpoints.fetchProcessingStatus(client),
    refetchInterval: processingInterval,
    enabled,
  });
}

export function useArchivedPhotoCount(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: [...statsKeys.all, "archived-photos"],
    queryFn: async () => (await endpoints.fetchDays(client, { archived: true })).reduce((sum, day) => sum + day.numberOfItems, 0),
    enabled,
  });
}

export function useCountStats(enabled: boolean) {
  const client = useApiClient();
  return useQuery({ queryKey: statsKeys.counts(), queryFn: () => endpoints.fetchCountStats(client), enabled });
}

export function useRefreshJobs(): () => void {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: jobKeys.all });
    void queryClient.invalidateQueries({ queryKey: jobKeys.worker() });
    void queryClient.invalidateQueries({ queryKey: statsKeys.all });
  };
}
