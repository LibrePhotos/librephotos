import { useQueries, useQuery } from "@tanstack/react-query";
import { duplicateKeys, endpoints, stackKeys, useApiClient, type ReviewStatus } from "@librephotos/api-client";

export function useDuplicateCounts(
  statuses: readonly ReviewStatus[],
  enabled: boolean
): Partial<Record<ReviewStatus, number>> {
  const client = useApiClient();
  const results = useQueries({
    queries: statuses.map((status) => ({
      queryKey: duplicateKeys.list(undefined, status, 1, 1),
      queryFn: () => endpoints.fetchDuplicates(client, { status, page: 1, pageSize: 1 }),
      enabled,
    })),
  });
  const counts: Partial<Record<ReviewStatus, number>> = {};
  statuses.forEach((status, index) => {
    const count = results[index]?.data?.count;
    if (count !== undefined) counts[status] = count;
  });
  return counts;
}

export function useStackCount(enabled: boolean): number | undefined {
  const client = useApiClient();
  const query = useQuery({
    queryKey: stackKeys.list({ pageSize: 1 }),
    queryFn: () => endpoints.fetchStacks(client, { page: 1, pageSize: 1 }),
    enabled,
  });
  return query.data?.count;
}
