import { endpoints, isForeignAnswer, isOutage, photoKeys, type Photo } from "@librephotos/api-client";
import { notifyManager, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useSyncExternalStore } from "react";
import { apiClient, ApiError } from "../api";
import { invalidatePhotoLists } from "./invalidatePhotoLists";

export function turnFailure(error: unknown): "refused" | "failed" | "lost" {
  if (!(error instanceof ApiError) || isOutage(error) || isForeignAnswer(error)) return "lost";
  return error.status < 500 ? "refused" : "failed";
}

export function useTurnedPhoto(imageHash: string | undefined) {
  const queryClient = useQueryClient();
  const subscribe = useCallback(
    (onChange: () => void) => queryClient.getQueryCache().subscribe(notifyManager.batchCalls(onChange)),
    [queryClient]
  );
  const detailsUpdatedAt = useSyncExternalStore(subscribe, () =>
    imageHash ? (queryClient.getQueryState(photoKeys.detail(imageHash))?.dataUpdatedAt ?? 0) : 0
  );
  const turned = useMemo(
    () => ({
      knownRevision: (hash: string) =>
        queryClient.getQueryData<Photo | null>(photoKeys.detail(hash))?.thumbnail_revision,
      knownTurnState: (hash: string) =>
        queryClient.getQueryData<Photo | null>(photoKeys.detail(hash))?.turn_state ?? undefined,
      askRevision: async (hash: string) => (await endpoints.fetchPhotoDetails(apiClient, hash)).thumbnail_revision,
      refresh: (hash: string) => {
        invalidatePhotoLists(queryClient);
        void queryClient.invalidateQueries({ queryKey: photoKeys.detail(hash) });
      },
    }),
    [queryClient]
  );
  return { detailsUpdatedAt, ...turned };
}
