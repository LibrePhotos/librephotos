import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  albumKeys,
  ApiError,
  endpoints,
  photoGridKeys,
  useApiClient,
  type AlbumLikes,
  type SimpleUser,
} from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";

export const SHOWN_COMMENTS = 100;
export const MAX_COMMENT_LENGTH = 1000;
const SETTINGS_STALE_MS = 60_000;

export function personName(user: SimpleUser): string {
  const full = `${user.first_name} ${user.last_name}`.trim();
  return full || user.username;
}

export function likedByNames(likes: AlbumLikes): string {
  return likes.users.map(personName).join(", ");
}

function commentsOff(error: unknown): boolean {
  return error instanceof ApiError && error.serverCode === "comments_off";
}

export function useAlbumThread(albumId: number, photoId: string, isOnline: boolean) {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  const album = String(albumId);
  const commentsKey = albumKeys.photoComments(album, photoId);
  const likesKey = albumKeys.photoLikes(album, photoId);
  const settingsKey = [...photoGridKeys.userAlbum(album), "detail"] as const;

  const comments = useQuery({
    queryKey: commentsKey,
    queryFn: () => endpoints.fetchAlbumPhotoComments(client, albumId, photoId),
    enabled: isOnline,
  });
  const likes = useQuery({
    queryKey: likesKey,
    queryFn: () => endpoints.fetchAlbumPhotoLikes(client, albumId, photoId),
    enabled: isOnline,
  });
  const settings = useQuery({
    queryKey: settingsKey,
    queryFn: () => endpoints.fetchUserAlbum(client, albumId),
    select: (detail) => detail.comments_enabled ?? true,
    staleTime: SETTINGS_STALE_MS,
    enabled: isOnline,
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: commentsKey });
  const failed = (key: string) => (error: unknown) => {
    if (commentsOff(error)) {
      pushToast({ level: "error", message: t("albumThread.commentsOff") });
      void queryClient.invalidateQueries({ queryKey: settingsKey });
      return;
    }
    pushToast({ level: "error", message: t(key) });
  };

  const add = useMutation({
    mutationFn: (text: string) => endpoints.addAlbumPhotoComment(client, albumId, photoId, text),
    onSuccess: refresh,
    onError: failed("albumThread.sendFailed"),
  });
  const edit = useMutation({
    mutationFn: ({ commentId, text }: { commentId: number; text: string }) =>
      endpoints.editAlbumPhotoComment(client, albumId, photoId, commentId, text),
    onSuccess: refresh,
    onError: failed("albumThread.editFailed"),
  });
  const remove = useMutation({
    mutationFn: (commentId: number) => endpoints.deleteAlbumPhotoComment(client, albumId, photoId, commentId),
    onSuccess: refresh,
    onError: failed("albumThread.deleteFailed"),
  });
  const setLiked = useMutation({
    mutationFn: (liked: boolean) => endpoints.setAlbumPhotoLiked(client, albumId, photoId, liked),
    onSuccess: (next) => queryClient.setQueryData(likesKey, next),
    onError: failed("albumThread.likeFailed"),
  });

  return {
    comments,
    likes,
    commentsEnabled: settings.data ?? true,
    add,
    edit,
    remove,
    setLiked,
  };
}
