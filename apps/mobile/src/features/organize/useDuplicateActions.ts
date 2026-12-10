import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { duplicateKeys, endpoints, useApiClient } from "@librephotos/api-client";
import { useDb } from "@/db/provider";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { runSync } from "@/sync/run";

export type DuplicateOutcome =
  | { kind: "resolved"; id: string; trashed: number }
  | { kind: "dismissed"; id: string }
  | { kind: "reverted"; id: string; restored: number };

export type ResolveRequest = { id: string; keepPhotoId: string; shownPhotoIds: readonly string[] };

export class GroupChangedError extends Error {
  constructor() {
    super("the duplicate group changed since it was shown");
    this.name = "GroupChangedError";
  }
}

export function samePhotos(a: readonly string[], b: readonly string[]): boolean {
  const left = new Set(a);
  const right = new Set(b);
  return left.size === right.size && [...left].every((id) => right.has(id));
}

export function useDuplicateActions(onDone: (outcome: DuplicateOutcome) => void) {
  const { t } = useTranslation();
  const client = useApiClient();
  const db = useDb();
  const queryClient = useQueryClient();
  const userId = useAuthStore((s) => s.userId);
  const pushToast = useToastStore((s) => s.push);

  const settle = useCallback(
    (trashChanged: boolean) => {
      void queryClient.invalidateQueries({ queryKey: duplicateKeys.all });
      if (trashChanged && userId != null) void runSync(db, { userId, reason: "manual" });
    },
    [queryClient, db, userId]
  );
  const failed = useCallback(() => pushToast({ level: "error", message: t("duplicates.actionFailed") }), [pushToast, t]);

  const resolve = useMutation({
    mutationFn: async ({ id, keepPhotoId, shownPhotoIds }: ResolveRequest) => {
      const fresh = await queryClient.fetchQuery({
        queryKey: duplicateKeys.detail(id),
        queryFn: () => endpoints.fetchDuplicate(client, id),
        staleTime: 0,
      });
      if (!samePhotos(fresh.photos.map((photo) => photo.id), shownPhotoIds) || !shownPhotoIds.includes(keepPhotoId)) {
        throw new GroupChangedError();
      }
      return endpoints.resolveDuplicate(client, id, keepPhotoId, true);
    },
    onSuccess: (result, { id }) => {
      settle(result.trashed_count > 0);
      onDone({ kind: "resolved", id, trashed: result.trashed_count });
    },
    onError: (error) => {
      if (error instanceof GroupChangedError) pushToast({ level: "info", message: t("duplicates.changed") });
      else failed();
    },
  });

  const dismiss = useMutation({
    mutationFn: (id: string) => endpoints.dismissDuplicate(client, id),
    onSuccess: (_result, id) => {
      settle(false);
      onDone({ kind: "dismissed", id });
    },
    onError: failed,
  });

  const revert = useMutation({
    mutationFn: (id: string) => endpoints.revertDuplicate(client, id),
    onSuccess: (result, id) => {
      settle(result.restored_count > 0);
      onDone({ kind: "reverted", id, restored: result.restored_count });
    },
    onError: failed,
  });

  const detect = useMutation({
    mutationFn: () => endpoints.detectDuplicates(client),
    onSuccess: (result) =>
      pushToast({
        level: "info",
        message: "already_running" in result ? t("common.jobAlreadyRunning") : t("duplicates.detectStarted"),
      }),
    onError: () => pushToast({ level: "error", message: t("duplicates.detectFailed") }),
  });

  const busy = resolve.isPending || dismiss.isPending || revert.isPending;
  return { resolve, dismiss, revert, detect, busy };
}
