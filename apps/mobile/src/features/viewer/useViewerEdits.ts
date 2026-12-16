import { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import * as FileSystem from "expo-file-system/legacy";
import {
  ApiError,
  bigThumbnailUrl,
  endpoints,
  photoKeys,
  useApiClient,
  type GeocodeResult,
  type Photo,
  type RotatePhotoResponse,
} from "@librephotos/api-client";
import { useDb } from "@/db/provider";
import { remotePhotoIdByHash, type ViewerSlide } from "@librephotos/local-db";
import { useOnlineSelectionActions } from "@/features/selection/useOnlineSelectionActions";
import { serverAddress } from "@/lib/apiClient";
import { tokenStorage } from "@/lib/tokenStorage";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { runSync } from "@/sync/run";
import { getThumb, removeThumb } from "@/sync/thumbs";
import { shareMedia } from "./shareMedia";
import { toNaiveTimestamp } from "./timestamp";

export type RotateDirection = "left" | "right";

/**
 * The viewer's online-only actions (doc 07 §4): each is a direct api-client
 * call that the bar and sheets disable while offline, with the result as a
 * toast. Share of a phone copy is the exception: it needs no server at all.
 *
 * After a server-side edit the photo's details are re-read, and a sync pulls
 * the edited row into the mirror, so the timeline, the header and the sheet
 * catch up without waiting for the next scheduled pass.
 */
export function useViewerEdits() {
  const { t } = useTranslation();
  const client = useApiClient();
  const db = useDb();
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.userId);
  const pushToast = useToastStore((s) => s.push);
  const { saveToPhone, confirmDeletePermanently } = useOnlineSelectionActions();
  /** Image hash → version, for photos rotated here: their thumbnails are re-fetched. */
  const [thumbnailVersions, setThumbnailVersions] = useState<Readonly<Record<string, number>>>({});

  const refresh = useCallback(
    (hash: string) => {
      void queryClient.invalidateQueries({ queryKey: photoKeys.detail(hash) });
      if (userId != null) void runSync(db, { userId, reason: "manual" });
    },
    [queryClient, db, userId]
  );

  const share = useCallback(
    async (slide: ViewerSlide, filename: string | null) => {
      const target = slide.local_uri
        ? { kind: "local" as const, localId: slide.local_id, uri: slide.local_uri, filename }
        : slide.image_hash
          ? { kind: "remote" as const, imageHash: slide.image_hash, filename }
          : null;
      if (!target) return;
      const accessToken = target.kind === "remote" ? await Promise.resolve(tokenStorage.getAccessToken()) : null;
      const result = await shareMedia({ target, serverAddress: serverAddress(), accessToken });
      if (result === "unavailable") pushToast({ level: "error", message: t("viewer.shareUnavailable") });
      else if (result === "failed") pushToast({ level: "error", message: t("viewer.shareFailed") });
    },
    [pushToast, t]
  );

  const saveToDevice = useCallback((hash: string) => saveToPhone([hash]), [saveToPhone]);

  const togglePublic = useCallback(
    async (hash: string, makePublic: boolean) => {
      try {
        await endpoints.setPhotosPublic(client, [hash], makePublic);
        refresh(hash);
        if (makePublic) {
          await Clipboard.setStringAsync(bigThumbnailUrl(serverAddress(), hash));
          pushToast({ level: "info", message: t("sharing.linkCopied") });
        } else {
          pushToast({ level: "info", message: t("sharing.shareSuccess") });
        }
      } catch {
        pushToast({ level: "error", message: t("sharing.shareError") });
      }
    },
    [client, pushToast, t, refresh]
  );

  const turning = useRef(new Set<string>());

  const dropTurnedThumbnail = useCallback(
    async (hash: string) => {
      setThumbnailVersions((v) => ({ ...v, [hash]: Date.now() }));
      const photoId = await remotePhotoIdByHash(db, hash);
      const cached = photoId ? await getThumb(db, photoId) : null;
      if (photoId && cached) {
        await removeThumb(db, photoId);
        await FileSystem.deleteAsync(cached.file_path, { idempotent: true }).catch(() => undefined);
      }
    },
    [db]
  );

  const rotate = useCallback(
    async (hash: string, direction: RotateDirection) => {
      if (turning.current.has(hash)) return;
      turning.current.add(hash);
      const fromTurnState = queryClient.getQueryData<Photo>(photoKeys.detail(hash))?.turn_state;
      let answer: RotatePhotoResponse | null = null;
      let movedOn = false;
      try {
        answer = await endpoints.rotatePhoto(client, hash, direction === "left" ? 90 : -90, fromTurnState);
      } catch (error) {
        movedOn = error instanceof ApiError && error.serverCode === "turn_moved_on";
      } finally {
        turning.current.delete(hash);
      }
      const turnState = answer?.turn_state;
      if (turnState) {
        queryClient.setQueryData<Photo>(photoKeys.detail(hash), (photo) => photo && { ...photo, turn_state: turnState });
      }
      if (!answer && !movedOn) {
        pushToast({ level: "error", message: t("viewer.rotateError") });
        return;
      }
      await dropTurnedThumbnail(hash);
      pushToast(answer ? { level: "info", message: t("viewer.rotated") } : { level: "error", message: t("viewer.rotateMovedOn") });
      refresh(hash);
    },
    [client, queryClient, dropTurnedThumbnail, pushToast, t, refresh]
  );

  const saveTimestamp = useCallback(
    async (hash: string, date: Date) => {
      try {
        await endpoints.setPhotoTimestamp(client, hash, toNaiveTimestamp(date));
        pushToast({ level: "info", message: t("viewer.timestampSaved") });
        refresh(hash);
      } catch {
        pushToast({ level: "error", message: t("viewer.timestampError") });
      }
    },
    [client, pushToast, t, refresh]
  );

  const setLocation = useCallback(
    async (hash: string, place: GeocodeResult) => {
      try {
        const res = await endpoints.updatePhoto(client, hash, { exif_gps_lat: place.lat, exif_gps_lon: place.lon });
        const named = res.geocoded !== false && res.geocode_status !== "no_place" && res.geocode_status !== "failed";
        pushToast({ level: "info", message: named ? t("viewer.locationSaved") : t("viewer.locationSavedNoPlace") });
        refresh(hash);
      } catch {
        pushToast({ level: "error", message: t("viewer.locationError") });
      }
    },
    [client, pushToast, t, refresh]
  );

  const removeLocation = useCallback(
    async (hash: string) => {
      try {
        await endpoints.updatePhoto(client, hash, { exif_gps_lat: null, exif_gps_lon: null });
        pushToast({ level: "info", message: t("viewer.locationRemoved") });
        refresh(hash);
      } catch {
        pushToast({ level: "error", message: t("viewer.locationError") });
      }
    },
    [client, pushToast, t, refresh]
  );

  return {
    thumbnailVersions,
    share,
    saveToDevice,
    togglePublic,
    rotate,
    saveTimestamp,
    setLocation,
    removeLocation,
    confirmDeletePermanently,
  };
}
