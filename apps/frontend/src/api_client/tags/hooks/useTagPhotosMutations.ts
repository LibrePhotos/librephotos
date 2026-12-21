import { ApiError, endpoints, photoGridKeys, tagKeys } from "@librephotos/api-client";
import type { Tag, TagList, TagRemoval } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import type { PhotoTagChange, RemoveFromTagParams } from "../types";
import { refreshTagViews } from "./tagRefresh";

async function removeTag(tag: Tag, photoId: string) {
  try {
    await endpoints.removePhotosFromTag(apiClient, tag.id, [photoId]);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return;
    throw error;
  }
}

async function sendChange(change: PhotoTagChange): Promise<Tag> {
  if (change.kind === "remove") {
    await removeTag(change.tag, change.photoId);
    return change.tag;
  }
  const tag = change.tag ?? (await endpoints.createTag(apiClient, change.name));
  await endpoints.addPhotosToTag(apiClient, tag.id, [change.photoId]);
  return tag;
}

function withChange(current: TagList | undefined, change: PhotoTagChange, tag: Tag): TagList | undefined {
  if (current === undefined) return current;
  if (change.kind === "remove") return current.filter(known => known.id !== tag.id);
  if (current.some(known => known.id === tag.id)) return current;
  return [...current, { ...tag, cover_photos: [], child_count: 0 }];
}

export const usePhotoTagChangeMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: sendChange,
    onSuccess: async (tag, change) => {
      const photoTags = tagKeys.photo(change.photoId);
      await queryClient.cancelQueries({ queryKey: photoTags });
      queryClient.setQueryData<TagList>(photoTags, current => withChange(current, change, tag));
      void queryClient.invalidateQueries({ queryKey: tagKeys.list() });
      void queryClient.invalidateQueries({ queryKey: tagKeys.smart(String(tag.id)) });
      void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("tagAlbum") });
      void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("search") });
    },
  });
};

async function putBack(queryClient: QueryClient, removed: TagRemoval["removed"]) {
  for (const { tag, photos } of removed) {
    if (photos.length > 0) await endpoints.addPhotosToTag(apiClient, tag, photos);
  }
  refreshTagViews(queryClient);
}

export const useRemoveFromTagMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, name, photos, selectAll, count }: RemoveFromTagParams) => {
      const answer = await endpoints.removePhotosFromTag(apiClient, id, photos, {
        selectAll,
        includeDescendants: true,
      });
      const undo = selectAll ? undefined : () => putBack(queryClient, answer.removed);
      notification.removePhotosFromTag(name, count, undo);
    },
    onSuccess: () => refreshTagViews(queryClient),
  });
};
