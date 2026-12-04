import { endpoints, statsKeys } from "@librephotos/api-client";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api";

export const useFetchCountStatsQuery = (options?: Readonly<{ refetchOnMount?: "always" }>) =>
  useQuery({
    queryKey: statsKeys.counts(),
    queryFn: () => endpoints.fetchCountStats(apiClient),
    ...options,
  });
