import { ApiError, endpoints, serverKeys, type DesktopApp } from "@librephotos/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { shareReach } from "../../../components/sharing/shareReach";
import { notification } from "../../../service/notifications";
import { SHOW_IN_FOLDER } from "../../../service/notifications/toastIds";
import { apiClient } from "../../api";
import { mutationErrorMeta, type MutationErrorOptions } from "../../mutationErrors";
import { reportClosedByUser } from "../backendTrouble";

export const useDesktopAppQuery = ({ enabled, fresh = false }: { enabled: boolean; fresh?: boolean }) =>
  useQuery({
    queryKey: serverKeys.desktopApp(),
    queryFn: () => endpoints.fetchDesktopApp(apiClient),
    staleTime: Infinity,
    refetchOnMount: fresh ? "always" : true,
    enabled: enabled && shareReach(window.location.href) === "computer",
  });

export const useStartWithComputerMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (on: boolean | null) => endpoints.startWithComputer(apiClient, on),
    onSuccess: (app: DesktopApp) => queryClient.setQueryData(serverKeys.desktopApp(), app),
  });
};

export const useQuitDesktopAppMutation = (options: MutationErrorOptions = {}) => {
  const queryClient = useQueryClient();
  return useMutation({
    meta: mutationErrorMeta(options),
    mutationFn: (force: boolean) => endpoints.quitDesktopApp(apiClient, force),
    onSuccess: (app: DesktopApp) => {
      queryClient.setQueryData(serverKeys.desktopApp(), app);
      reportClosedByUser();
    },
  });
};

export const useShowInFolderMutation = () =>
  useMutation({
    mutationFn: (photoId: string) => endpoints.showInFolder(apiClient, photoId),
    onSuccess: ({ shown }) => {
      if (shown) notification.hide(SHOW_IN_FOLDER);
      else notification.folderOpensLater();
    },
    onError: (error: Error) => notification.folderNotOpened(error instanceof ApiError ? error.serverCode : null),
  });
