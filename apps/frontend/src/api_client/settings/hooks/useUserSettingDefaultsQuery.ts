import { endpoints, settingsKeys } from "@librephotos/api-client";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "../../api";

export const useUserSettingDefaultsQuery = () =>
  useQuery({
    queryKey: settingsKeys.userSettingDefaults(),
    queryFn: () => endpoints.fetchUserSettingDefaults(apiClient),
    staleTime: Infinity,
  });
