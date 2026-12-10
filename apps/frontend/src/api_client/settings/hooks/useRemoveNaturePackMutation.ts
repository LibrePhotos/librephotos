import { endpoints, settingsKeys } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api";

export const useRemoveNaturePackMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => endpoints.removeNaturePack(apiClient),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: settingsKeys.site() });
    },
  });
};
