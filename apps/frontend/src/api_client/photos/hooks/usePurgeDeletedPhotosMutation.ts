import {
  ApiError,
  duplicateKeys,
  endpoints,
  photoGridKeys,
  ResponseParseError,
  serverKeys,
  statsKeys,
  type DeletePhotosResponse,
  type PurgeBound,
  type TrashSnapshot,
} from "@librephotos/api-client";
import { useMutation } from "@tanstack/react-query";
import { notification } from "../../../service/notifications";
import { apiClient, queryClient } from "../../api";
import { selectionArgs, type PhotoSelection } from "../photoSelection";

type PurgeRequest = Readonly<{ selection: PhotoSelection; bound?: PurgeBound }>;

export type TrashNow = Readonly<{ count: number; snapshot: TrashSnapshot | null }>;

type PurgeOptions = Readonly<{ onSelectionChanged?: (now: TrashNow) => void }>;

function firstErrorEntry(body: unknown): unknown {
  if (typeof body !== "object" || body === null || !("errors" in body)) return null;
  const errors: unknown = body.errors;
  return Array.isArray(errors) ? errors.at(0) : null;
}

export function trashNowOf(error: unknown): TrashNow | null {
  if (!(error instanceof ApiError) || error.status !== 409 || error.serverCode !== "selection_changed") return null;
  const entry = firstErrorEntry(error.body);
  if (typeof entry !== "object" || entry === null) return null;
  const count = "count" in entry ? Number(entry.count) : NaN;
  if (!Number.isInteger(count) || count < 0) return null;
  const at = "snapshot_at" in entry && typeof entry.snapshot_at === "string" ? entry.snapshot_at : null;
  const digest = "snapshot_digest" in entry && typeof entry.snapshot_digest === "string" ? entry.snapshot_digest : null;
  return { count, snapshot: at === null ? null : { at, digest } };
}

function reportedByTransport(error: unknown): boolean {
  return error instanceof ResponseParseError || (error instanceof ApiError && [401, 500].includes(error.status));
}

export function reportPurge(data: DeletePhotosResponse, selection: PhotoSelection) {
  const deleted = selection.select_all ? (data.count ?? 0) : (data.deleted?.length ?? selection.image_hashes.length);
  const driveAway = data.drive_away_count ?? 0;
  const unrecognised = data.unrecognised_count ?? 0;
  if (deleted || !(driveAway || unrecognised)) notification.removePhotos(deleted);
  if (driveAway) notification.trashKeptDriveAway(driveAway);
  if (unrecognised) notification.trashKeptUnrecognised(unrecognised);
}

export const usePurgeDeletedPhotosMutation = ({ onSelectionChanged }: PurgeOptions = {}) =>
  useMutation({
    mutationFn: async ({ selection, bound }: PurgeRequest) => {
      const [imageHashes, selectAll] = selectionArgs(selection);
      const data = await endpoints.deletePhotos(apiClient, imageHashes, selectAll, bound);

      reportPurge(data, selection);
      return data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("dateAlbums") });
      void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("dateAlbum") });
      void queryClient.invalidateQueries({ queryKey: photoGridKeys.recentlyAdded() });
      void queryClient.invalidateQueries({ queryKey: photoGridKeys.trashCount() });
      void queryClient.invalidateQueries({ queryKey: statsKeys.counts() });
      void queryClient.invalidateQueries({ queryKey: statsKeys.photoMonthCounts() });
      void queryClient.invalidateQueries({ queryKey: serverKeys.storageStats() });
      void queryClient.invalidateQueries({ queryKey: duplicateKeys.all });
    },
    onError: error => {
      const now = trashNowOf(error);
      if (now !== null) {
        void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("dateAlbums") });
        void queryClient.invalidateQueries({ queryKey: photoGridKeys.kind("dateAlbum") });
        void queryClient.invalidateQueries({ queryKey: photoGridKeys.trashCount() });
        onSelectionChanged?.(now);
        return;
      }
      if (!reportedByTransport(error)) notification.saveFailed(error instanceof ApiError ? error.serverMessage : null);
    },
  });
