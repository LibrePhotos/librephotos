import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints, photoGridKeys, useApiClient, type SharedFromMePhoto, type SimpleUser } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";

export type PhotoSharingChange = { imageHashes: string[]; userIds: number[]; shared: boolean };

type ShareRow = Pick<SharedFromMePhoto, "user"> & { photo: { image_hash: string } };

export function recipientsOf(rows: readonly ShareRow[], imageHashes: readonly string[]): SimpleUser[] {
  const picked = new Set(imageHashes);
  const users = new Map<number, SimpleUser>();
  for (const row of rows) {
    if (picked.has(row.photo.image_hash) && !users.has(row.user.id)) users.set(row.user.id, row.user);
  }
  return [...users.values()];
}

export function usePhotoSharingMutation() {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  return useMutation({
    mutationFn: async (change: PhotoSharingChange) => {
      for (const userId of change.userIds) {
        await endpoints.setPhotosShared(client, change.imageHashes, userId, change.shared);
      }
    },
    onSuccess: (_, change) =>
      pushToast({ level: "info", message: t(change.shared ? "sharing.shareSuccess" : "sharing.unshareSuccess") }),
    onError: () => pushToast({ level: "error", message: t("sharing.shareError") }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: photoGridKeys.sharedByMe(), refetchType: "all" }),
  });
}
