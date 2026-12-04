import { authKeys, endpoints, type OtherDevicesRequest, type OwnWindowPage } from "@librephotos/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api";
import { mutationErrorMeta } from "../../mutationErrors";
import { reportUnlessRefused } from "../../ownerCheck";

export const useOwnComputerQuery = ({ enabled }: Readonly<{ enabled: boolean }>) =>
  useQuery({
    queryKey: authKeys.ownComputer(),
    queryFn: () => endpoints.fetchOwnComputer(apiClient),
    enabled,
    retry: false,
  });

export const useOpenOwnWindowMutation = () =>
  useMutation({
    meta: mutationErrorMeta({ reportsErrors: true }),
    mutationFn: (page: OwnWindowPage) => endpoints.openOwnWindow(apiClient, page),
  });

export function useAskEachTimeMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (ask: boolean) => endpoints.saveAskEachTime(apiClient, ask),
    onError: reportUnlessRefused,
    onSettled: () => queryClient.invalidateQueries({ queryKey: authKeys.ownComputer() }),
  });
}

export const useOtherDevicesQuery = ({ enabled }: Readonly<{ enabled: boolean }>) =>
  useQuery({
    queryKey: authKeys.otherDevices(),
    queryFn: () => endpoints.fetchOtherDevices(apiClient),
    enabled,
  });

export function useSaveOtherDevicesMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: OtherDevicesRequest) => endpoints.saveOtherDevices(apiClient, data),
    onSuccess: answer => queryClient.setQueryData(authKeys.otherDevices(), answer),
    onError: reportUnlessRefused,
    onSettled: () => queryClient.invalidateQueries(),
  });
}
