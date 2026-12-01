import {
  ApiError,
  duplicateKeys,
  endpoints,
  photoGridKeys,
  ResponseParseError,
  serverKeys,
  statsKeys,
} from "@librephotos/api-client";
import { useMutation } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient, queryClient } from "../../api";
import { selectionArgs, type PhotoSelection } from "../photoSelection";

type PurgeRequest = Readonly<{ selection: PhotoSelection; expectedCount?: number }>;

type PurgeOptions = Readonly<{ onSelectionChanged?: (count: number) => void }>;

function firstErrorEntry(body: unknown): unknown {
  if (typeof body !== "object" || body === null || !("errors" in body)) return null;
  const errors: unknown = body.errors;
  return Array.isArray(errors) ? errors.at(0) : null;
}

export function selectionChangedCount(error: unknown): number | null {
  if (!(error instanceof ApiError) || error.status !== 409 || error.serverCode !== "selection_changed") return null;
  const entry = firstErrorEntry(error.body);
  const count = typeof entry === "object" && entry !== null && "count" in entry ? Number(entry.count) : NaN;
  return Number.isInteger(count) && count >= 0 ? count : null;
}

function reportedByTransport(error: unknown): boolean {
  return error instanceof ResponseParseError || (error instanceof ApiError && [401, 500].includes(error.status));
}

export const usePurgeDeletedPhotosMutation = ({ onSelectionChanged }: PurgeOptions = {}) =>
  useMutation({
    mutationFn: async ({ selection, expectedCount }: PurgeRequest) => {
      const [imageHashes, selectAll] = selectionArgs(selection);
      const data = await endpoints.deletePhotos(apiClient, imageHashes, selectAll, expectedCount);

      if (selection.select_all) {
        notification.removePhotos(data.count ?? 0);
      } else {
        notification.removePhotos(data.deleted?.length ?? selection.image_hashes.length);
      }

      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("dateAlbums") });
      queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("dateAlbum") });
      queryClient.invalidateQueries({ queryKey: photoGridKeys.recentlyAdded() });
      queryClient.invalidateQueries({ queryKey: statsKeys.counts() });
      queryClient.invalidateQueries({ queryKey: statsKeys.photoMonthCounts() });
      queryClient.invalidateQueries({ queryKey: serverKeys.storageStats() });
      queryClient.invalidateQueries({ queryKey: duplicateKeys.all });
    },
    onError: error => {
      const count = selectionChangedCount(error);
      if (count !== null) {
        void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("dateAlbums") });
        void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("dateAlbum") });
        onSelectionChanged?.(count);
        return;
      }
      if (!reportedByTransport(error)) notification.saveFailed(error instanceof ApiError ? error.serverMessage : null);
    },
  });
