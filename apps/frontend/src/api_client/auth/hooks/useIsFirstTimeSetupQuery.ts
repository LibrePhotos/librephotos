import { authKeys, endpoints } from "@librephotos/api-client";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api";

const firstTimeSetup = queryOptions({
  queryKey: authKeys.firstTimeSetup(),
  queryFn: () => endpoints.fetchIsFirstTimeSetup(apiClient),
});

export const useIsFirstTimeSetupQuery = () =>
  useQuery({ ...firstTimeSetup, select: response => response.isFirstTimeSetup });

export const useInstallationQuery = () => useQuery({ ...firstTimeSetup, select: response => response.installation });
