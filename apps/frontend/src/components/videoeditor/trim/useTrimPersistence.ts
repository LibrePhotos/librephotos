import { endpoints, photoGridKeys, photoKeys, useApiClient, type PhotoTrim } from "@librephotos/api-client";
import { useDisclosure } from "@mantine/hooks";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { editMovedOnVersion } from "../../../api_client/editing/photoEdits";
import { reportSaveFailure } from "../../../api_client/mutationErrors";
import { notification } from "../../../service/notifications";
import type { TrimRange } from "./trimState";

type Args = Readonly<{
  photoId: string;
  baseVersion: number;
  onSaved: (range: TrimRange | null) => void;
  onDone: () => void;
}>;

export type TrimPersistence = Readonly<{
  save: (range: TrimRange, after?: () => void) => void;
  saving: boolean;
  revert: (after?: () => void) => void;
  reverting: boolean;
  conflictAsked: boolean;
  overwrite: () => void;
  keepEditing: () => void;
}>;

type SaveRequest = Readonly<{ range: TrimRange; base: number }>;

export function useTrimPersistence({ photoId, baseVersion, onSaved, onDone }: Args): TrimPersistence {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const [conflictAsked, conflictDialog] = useDisclosure(false);
  const base = useRef(baseVersion);
  const named = useRef<number | null>(null);
  const pending = useRef<{ range: TrimRange; after: () => void } | null>(null);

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
    onSuccess: (saved: PhotoTrim) => {
      queryClient.setQueryData(photoKeys.trim(photoId), saved);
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
    onSuccess: () => {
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

  const keepEditing = () => {
    named.current = null;
    conflictDialog.close();
  };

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
    keepEditing,
  };
}
