import { endpoints, settingsKeys } from "@librephotos/api-client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api";

export const useGetSettingsQuery = () =>
  useQuery({
    queryKey: settingsKeys.site(),
    queryFn: () => endpoints.fetchSiteSettings(apiClient),
  });

export const useRefreshSiteSettings = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: settingsKeys.site() });
};
