import { ApiError, endpoints, photoGridKeys, tagKeys } from "@librephotos/api-client";
import type { Tag, TagList, TagRemoval } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient } from "../../api";
import type { PhotoTagChange, RemoveFromTagParams } from "../types";
import { refreshTagViews } from "./tagRefresh";

const isGone = (error: unknown) => error instanceof ApiError && error.status === 404;

const toldByTransport = (error: unknown) => error instanceof ApiError && (error.status === 500 || error.status === 401);

async function removeTag(tag: Tag, photoId: string) {
  try {
    await endpoints.removePhotosFromTag(apiClient, tag.id, [photoId]);
  } catch (error) {
    if (isGone(error)) return;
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

const asRow = (tag: Tag) => ({ ...tag, cover_photos: [], child_count: 0 });

function withChange(current: TagList | undefined, change: PhotoTagChange, tag: Tag): TagList | undefined {
  if (current === undefined) return current;
  if (change.kind === "remove") return current.filter(known => known.id !== tag.id);
  if (current.some(known => known.id === tag.id)) return current;
  return [...current, asRow(tag)];
}

function withNewTag(current: TagList | undefined, tag: Tag): TagList | undefined {
  if (current === undefined || current.some(known => known.id === tag.id)) return current;
  return [...current, asRow(tag)];
}

async function writePhotoTags(queryClient: QueryClient, change: PhotoTagChange, tag: Tag) {
  const photoTags = tagKeys.photo(change.photoId);
  await queryClient.cancelQueries({ queryKey: photoTags });
  queryClient.setQueryData<TagList>(photoTags, current => withChange(current, change, tag));
  void queryClient.invalidateQueries({ queryKey: photoTags });
}

export const usePhotoTagChangeMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: sendChange,
    onSuccess: async (tag, change) => {
      await writePhotoTags(queryClient, change, tag);
      if (change.kind === "add" && change.tag === undefined) {
        queryClient.setQueryData<TagList>(tagKeys.list(), current => withNewTag(current, tag));
      }
      void queryClient.invalidateQueries({ queryKey: tagKeys.list(), refetchType: "none" });
      void queryClient.invalidateQueries({ queryKey: tagKeys.smart(String(tag.id)) });
      void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("tagAlbum") });
      void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("search") });
    },
    onError: (error, change) => {
      if (isGone(error)) void queryClient.invalidateQueries({ queryKey: tagKeys.list() });
      if (toldByTransport(error)) return;
      notification.tagChangeFailed(change.kind, change.kind === "add" ? change.name : change.tag.name);
    },
  });
};

async function putBack(removed: TagRemoval["removed"]): Promise<number[]> {
  const failed: number[] = [];
  for (const { tag, photos } of removed) {
    if (photos.length === 0) continue;
    try {
      await endpoints.addPhotosToTag(apiClient, tag, photos);
    } catch (error) {
      if (!isGone(error)) failed.push(tag);
    }
  }
  return failed;
}

function tagNames(queryClient: QueryClient, ids: readonly number[], fallback: Map<number, string>): string[] {
  const known = queryClient.getQueryData<TagList>(tagKeys.list()) ?? [];
  return ids.map(id => known.find(tag => tag.id === id)?.name ?? fallback.get(id) ?? String(id));
}

const usePutBackMutation = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ removed }: { removed: TagRemoval["removed"]; names: Map<number, string> }) => putBack(removed),
    onSuccess: (failed, { names }) => {
      if (failed.length > 0) notification.undoIncomplete(tagNames(queryClient, failed, names));
    },
    onSettled: () => refreshTagViews(queryClient),
  });
};

function nestedLostPhotos(id: number, removed: TagRemoval["removed"]): boolean {
  return removed.some(entry => entry.tag !== id && entry.photos.length > 0);
}

export const useRemoveFromTagMutation = () => {
  const queryClient = useQueryClient();
  const { mutateAsync: undoRemoval } = usePutBackMutation();
  return useMutation({
    mutationFn: async ({ id, name, photos, selectAll, count, hasInside }: RemoveFromTagParams) => {
      const answer = await endpoints.removePhotosFromTag(apiClient, id, photos, {
        selectAll,
        includeDescendants: true,
      });
      const removed = answer.removed_count ?? count;
      const inside = selectAll ? hasInside : nestedLostPhotos(id, answer.removed);
      const names = new Map([[id, name]]);
      const undo = selectAll || removed === 0 ? undefined : () => undoRemoval({ removed: answer.removed, names });
      notification.removePhotosFromTag(name, removed, inside, undo);
    },
    onSuccess: () => refreshTagViews(queryClient),
  });
};
