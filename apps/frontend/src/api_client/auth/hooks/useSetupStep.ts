import { authKeys, endpoints, type SetupStep } from "@librephotos/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api";
import { useAccessToken } from "./useAccessToken";
import { useIsAuthenticatedQuery } from "./useIsAuthenticatedQuery";

type PendingSetup = {
  step: SetupStep | null;
  isChecking: boolean;
};

export function usePendingSetup(): PendingSetup {
  const { data: isAuthenticated } = useIsAuthenticatedQuery();
  const { data: auth } = useAccessToken();
  const isAdmin = isAuthenticated && auth?.access?.is_admin === true;
  const { data, isLoading } = useQuery({
    queryKey: authKeys.setupStep(),
    queryFn: () => endpoints.fetchSetupStep(apiClient),
    enabled: isAdmin,
    staleTime: Infinity,
  });
  return {
    step: isAdmin ? (data?.next_step ?? null) : null,
    isChecking: isAuthenticated && (auth === undefined || (isAdmin && isLoading)),
  };
}

export function useSaveSetupStepMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (step: SetupStep | null) => endpoints.saveSetupStep(apiClient, step),
    onSuccess: answer => queryClient.setQueryData(authKeys.setupStep(), answer),
  });
}
