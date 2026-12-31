import { endpoints } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import { invalidateUserAlbumPhotos } from "../invalidateUserAlbumPhotos";
import type { RemovePhotoFromUserAlbumParams } from "../types";

type PutBack = Readonly<{ id: string; title: string; photoIds: string[] }>;

export const useRemovePhotoFromUserAlbumMutation = () => {
  const queryClient = useQueryClient();
  const putBack = useMutation({
    mutationFn: ({ id, title, photoIds }: PutBack) => endpoints.addPhotosToUserAlbum(apiClient, id, title, photoIds),
    onSettled: (_answer, _error, { id }) => invalidateUserAlbumPhotos(queryClient, id),
  });
  return useMutation({
    mutationFn: async ({ id, title, photos, photoIds }: RemovePhotoFromUserAlbumParams) => {
      await endpoints.removePhotosFromUserAlbum(apiClient, id, photos);
      const undo = photoIds.length > 0 ? () => putBack.mutateAsync({ id, title, photoIds }) : undefined;
      notification.removePhotosFromAlbum(title, photos.length, undo);
    },
    onSuccess: (_, { id }) => invalidateUserAlbumPhotos(queryClient, id),
  });
};
