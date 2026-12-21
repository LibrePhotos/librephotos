import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import {
  albumKeys,
  endpoints,
  faceKeys,
  photoGridKeys,
  photoKeys,
  Photoset,
  UNKNOWN_PERSON_NAME,
  useApiClient,
  type FaceLabels,
  type SetFacesLabelResponse,
} from "@librephotos/api-client";
import { useDb } from "@/db/provider";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { runSync } from "@/sync/run";

type LabelRequest = { faceIds: number[]; personName: string };
type UndoRequest = { previous: FaceLabels[]; labelledAs: number | null };

export type FaceEdits = {
  label: (faceIds: number[], personName: string, photoHash?: string) => Promise<SetFacesLabelResponse | null>;
  remove: (faceIds: number[], photoHash?: string) => Promise<boolean>;
  restore: (faceIds: number[]) => Promise<boolean>;
  undoLabel: (answer: SetFacesLabelResponse) => Promise<boolean>;
  refresh: (photoHash?: string) => void;
  busy: boolean;
};

export function labelledAs(answer: SetFacesLabelResponse): number | null {
  return answer.results[0]?.person ?? null;
}

export function useFaceEdits(): FaceEdits {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const db = useDb();
  const userId = useAuthStore((s) => s.userId);
  const pushToast = useToastStore((s) => s.push);

  const refresh = useCallback(
    (photoHash?: string) => {
      for (const queryKey of [faceKeys.all, albumKeys.peopleAlbums(), photoGridKeys.dateAlbumLists(Photoset.PERSON)]) {
        void queryClient.invalidateQueries({ queryKey });
      }
      if (photoHash) void queryClient.invalidateQueries({ queryKey: photoKeys.detail(photoHash) });
      if (userId != null) void runSync(db, { userId, reason: "manual" });
    },
    [queryClient, db, userId]
  );

  const labelMutation = useMutation({
    mutationFn: ({ faceIds, personName }: LabelRequest) => endpoints.labelFaces(client, faceIds, personName),
  });
  const removeMutation = useMutation({
    mutationFn: (faceIds: number[]) => endpoints.deleteFaces(client, faceIds),
  });
  const restoreMutation = useMutation({
    mutationFn: (faceIds: number[]) => endpoints.restoreFaces(client, faceIds),
  });
  const undoMutation = useMutation({
    mutationFn: ({ previous, labelledAs: person }: UndoRequest) => endpoints.restoreFaceLabels(client, previous, person),
  });

  const label = useCallback(
    async (faceIds: number[], personName: string, photoHash?: string) => {
      if (faceIds.length === 0) return null;
      try {
        const answer = await labelMutation.mutateAsync({ faceIds, personName });
        pushToast({
          level: "info",
          message:
            personName === UNKNOWN_PERSON_NAME
              ? t("faces.movedToUnknown", { count: faceIds.length })
              : t("faces.assigned", { name: personName }),
        });
        refresh(photoHash);
        return answer;
      } catch {
        pushToast({ level: "error", message: t("faces.labelFailed") });
        return null;
      }
    },
    [labelMutation, pushToast, t, refresh]
  );

  const remove = useCallback(
    async (faceIds: number[], photoHash?: string) => {
      if (faceIds.length === 0) return false;
      try {
        await removeMutation.mutateAsync(faceIds);
        pushToast({ level: "info", message: t("faces.deleted", { count: faceIds.length }) });
        refresh(photoHash);
        return true;
      } catch {
        pushToast({ level: "error", message: t("faces.deleteFailed") });
        return false;
      }
    },
    [removeMutation, pushToast, t, refresh]
  );

  const restore = useCallback(
    async (faceIds: number[]) => {
      if (faceIds.length === 0) return false;
      try {
        const answer = await restoreMutation.mutateAsync(faceIds);
        pushToast({ level: "info", message: t("faces.restored", { count: answer.restored_ids.length }) });
        refresh();
        return true;
      } catch {
        pushToast({ level: "error", message: t("faces.restoreFailed") });
        return false;
      }
    },
    [restoreMutation, pushToast, t, refresh]
  );

  const undoLabel = useCallback(
    async (answer: SetFacesLabelResponse) => {
      const previous = answer.previous ?? [];
      if (previous.length === 0) return false;
      try {
        await undoMutation.mutateAsync({ previous, labelledAs: labelledAs(answer) });
        pushToast({ level: "info", message: t("faces.undone") });
        refresh();
        return true;
      } catch {
        pushToast({ level: "error", message: t("faces.undoFailed") });
        return false;
      }
    },
    [undoMutation, pushToast, t, refresh]
  );

  const busy = labelMutation.isPending || removeMutation.isPending || restoreMutation.isPending || undoMutation.isPending;
  return { label, remove, restore, undoLabel, refresh, busy };
}
