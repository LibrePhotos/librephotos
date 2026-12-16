import { ApiError, endpoints, photoGridKeys, tagKeys } from "@librephotos/api-client";
import type { TagPhotosParams } from "@librephotos/api-client";
import { useMutation } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient, queryClient } from "../../api";

export const useAddPhotosToTagMutation = () =>
  useMutation({
    mutationFn: async ({ id, name, photos }: TagPhotosParams) => {
      await endpoints.addPhotosToTag(apiClient, id, photos);
      notification.addPhotosToTag(name, photos.length);
    },
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: tagKeys.all });
      queryClient.invalidateQueries({ queryKey: photoGridKeys.tagAlbum(String(id)) });
      void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("search") });
    },
  });

export const useRemovePhotosFromTagMutation = () =>
  useMutation({
    mutationFn: async ({ id, name, photos }: TagPhotosParams) => {
      try {
        await endpoints.removePhotosFromTag(apiClient, id, photos);
      } catch (error) {
        if (error instanceof ApiError && error.status === 404) return;
        throw error;
      }
      notification.removePhotosFromTag(name, photos.length);
    },
    onSuccess: (_, { id }) => {
      queryClient.invalidateQueries({ queryKey: tagKeys.all });
      queryClient.invalidateQueries({ queryKey: photoGridKeys.tagAlbum(String(id)) });
      void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("search") });
    },
  });
