import { endpoints, photoGridKeys, photoKeys, useApiClient, type Photo, type PhotoTrim } from "@librephotos/api-client";
import { useDisclosure } from "@mantine/hooks";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { editMovedOnVersion } from "../../../api_client/editing/photoEdits";
import { mutationErrorMeta, reportSaveFailure } from "../../../api_client/mutationErrors";
import { notification } from "../../../service/notifications";
import type { TrimRange } from "./trimState";

type Args = Readonly<{
  photoId: string;
  imageHash: string;
  baseVersion: number;
  onSaved: (range: TrimRange | null) => void;
  onLoaded: (trim: PhotoTrim) => void;
  onDone: () => void;
}>;

export type TrimPersistence = Readonly<{
  save: (range: TrimRange, after?: () => void) => void;
  saving: boolean;
  revert: (after?: () => void) => void;
  reverting: boolean;
  conflictAsked: boolean;
  overwrite: () => void;
  loadStored: () => void;
  loading: boolean;
}>;

type SaveRequest = Readonly<{ range: TrimRange; base: number }>;

function shownTrim(photo: Photo, trim: PhotoTrim | null): Photo {
  if (trim === null || trim.start === null || trim.end === null) return { ...photo, trim: null, edit: null };
  const width = photo.edit?.width ?? photo.width ?? 0;
  const height = photo.edit?.height ?? photo.height ?? 0;
  return {
    ...photo,
    trim: { start: trim.start, end: trim.end, exact: trim.exact },
    edit: { version: trim.version, rendition: trim.rendition, width, height },
  };
}

export function useTrimPersistence({
  photoId,
  imageHash,
  baseVersion,
  onSaved,
  onLoaded,
  onDone,
}: Args): TrimPersistence {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [conflictAsked, conflictDialog] = useDisclosure(false);
  const base = useRef(baseVersion);
  const named = useRef<number | null>(null);
  const pending = useRef<{ range: TrimRange; after: () => void } | null>(null);

  const show = (trim: PhotoTrim | null) =>
    queryClient.setQueryData<Photo>(photoKeys.detail(imageHash), photo => photo && shownTrim(photo, trim));

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: photoKeys.details() }),
      queryClient.invalidateQueries({ queryKey: photoGridKeys.all }),
    ]);

  const saveMutation = useMutation({
    mutationFn: ({ range, base: version }: SaveRequest) =>
      endpoints.savePhotoTrim(client, photoId, {
        start: range.start,
        end: range.end,
        exact: range.exact,
        base_version: version,
      }),
    meta: mutationErrorMeta({ reportsErrors: true }),
    onSuccess: (saved: PhotoTrim) => {
      queryClient.setQueryData(photoKeys.trim(photoId), saved);
      show(saved);
      void refresh();
    },
    onError: (error: unknown) => {
      const stored = editMovedOnVersion(error);
      if (stored === null) {
        reportSaveFailure(error);
        return;
      }
      named.current = stored;
      conflictDialog.open();
    },
  });

  const revertMutation = useMutation({
    mutationFn: () => endpoints.deletePhotoTrim(client, photoId),
    meta: mutationErrorMeta({ reportsErrors: true }),
    onSuccess: () => {
      show(null);
      void queryClient.invalidateQueries({ queryKey: photoKeys.trim(photoId) });
      void refresh();
    },
    onError: reportSaveFailure,
  });

  const send = (range: TrimRange, after: () => void) => {
    pending.current = { range, after };
    saveMutation.mutate(
      { range, base: base.current },
      {
        onSuccess: saved => {
          base.current = saved.version;
          pending.current = null;
          onSaved(range);
          notification.success(t("trim.saved"));
          after();
        },
      }
    );
  };

  const overwrite = () => {
    conflictDialog.close();
    const retry = pending.current;
    if (named.current === null || retry === null) return;
    base.current = named.current;
    named.current = null;
    send(retry.range, retry.after);
  };

  const loadMutation = useMutation({
    mutationFn: () => endpoints.fetchPhotoTrim(client, photoId),
    meta: mutationErrorMeta({ reportsErrors: true }),
    onSuccess: (stored: PhotoTrim) => {
      queryClient.setQueryData(photoKeys.trim(photoId), stored);
      show(stored);
      base.current = stored.version;
      named.current = null;
      pending.current = null;
      conflictDialog.close();
      onLoaded(stored);
    },
    onError: reportSaveFailure,
  });

  const revert = (after: () => void = onDone) =>
    revertMutation.mutate(undefined, {
      onSuccess: () => {
        onSaved(null);
        notification.success(t("trim.reverted"));
        after();
      },
    });

  return {
    save: (range, after = onDone) => send(range, after),
    saving: saveMutation.isPending,
    revert,
    reverting: revertMutation.isPending,
    conflictAsked,
    overwrite,
    loadStored: () => loadMutation.mutate(),
    loading: loadMutation.isPending,
  };
}
