import { authKeys, endpoints, type OtherDevicesRequest, type OwnWindowPage } from "@librephotos/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api";
import { mutationErrorMeta, type MutationErrorOptions } from "../../mutationErrors";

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

export const useOtherDevicesQuery = ({ enabled }: Readonly<{ enabled: boolean }>) =>
  useQuery({
    queryKey: authKeys.otherDevices(),
    queryFn: () => endpoints.fetchOtherDevices(apiClient),
    enabled,
  });

export function useSaveOtherDevicesMutation(options: MutationErrorOptions = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: mutationErrorMeta(options),
    mutationFn: (data: OtherDevicesRequest) => endpoints.saveOtherDevices(apiClient, data),
    onSuccess: answer => queryClient.setQueryData(authKeys.otherDevices(), answer),
    onSettled: () => queryClient.invalidateQueries(),
  });
}
