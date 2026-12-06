import {
  endpoints,
  folderKeys,
  POLL_PHOTO_DRIVE_MS,
  serverKeys,
  userKeys,
  type PhotoDrive,
} from "@librephotos/api-client";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api";

function keep(client: QueryClient, drive: PhotoDrive): PhotoDrive {
  const before = client.getQueryData<PhotoDrive>(serverKeys.photoDrive());
  if (drive.switched_to !== "" && drive.switched_to !== before?.switched_to) {
    void client.invalidateQueries({ queryKey: userKeys.all });
    void client.invalidateQueries({ queryKey: folderKeys.all });
  }
  return drive;
}

export const usePhotoDriveQuery = ({ enabled }: { enabled: boolean }) =>
  useQuery({
    queryKey: serverKeys.photoDrive(),
    queryFn: async ({ client }) => keep(client, await endpoints.fetchPhotoDrive(apiClient)),
    staleTime: POLL_PHOTO_DRIVE_MS,
    refetchInterval: query => (query.state.data?.watching ? POLL_PHOTO_DRIVE_MS : false),
    enabled,
  });

export const useAcceptPhotoDriveMutation = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (path: string) => endpoints.acceptPhotoDrive(apiClient, path),
    onSuccess: drive => client.setQueryData(serverKeys.photoDrive(), keep(client, drive)),
    onSettled: () => client.invalidateQueries({ queryKey: serverKeys.photoDrive() }),
  });
};

export const useDismissPhotoDriveMutation = () => {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => endpoints.dismissPhotoDriveNotice(apiClient),
    onSuccess: drive => client.setQueryData(serverKeys.photoDrive(), drive),
  });
};
