import { useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints, photoKeys, stackKeys, useApiClient } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";

export type StackPhotoTarget = {
  stackId: string;
  imageHash: string;
  stackHashes: readonly string[];
};

export function useStackActions(onRemoved?: (target: StackPhotoTarget, stackDeleted: boolean) => void) {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);

  const refresh = useCallback(
    (hashes: readonly string[]) => {
      void queryClient.invalidateQueries({ queryKey: stackKeys.all });
      for (const hash of hashes) void queryClient.invalidateQueries({ queryKey: photoKeys.detail(hash) });
    },
    [queryClient]
  );

  const setPrimary = useMutation({
    mutationFn: (target: StackPhotoTarget) => endpoints.setStackPrimary(client, target.stackId, target.imageHash),
    onSuccess: (_result, target) => {
      refresh(target.stackHashes);
      pushToast({ level: "info", message: t("stacks.coverSet") });
    },
    onError: () => pushToast({ level: "error", message: t("stacks.actionFailed") }),
  });

  const remove = useMutation({
    mutationFn: (target: StackPhotoTarget) =>
      endpoints.removePhotosFromStack(client, target.stackId, [target.imageHash]),
    onSuccess: (result, target) => {
      refresh(target.stackHashes);
      const deleted = result.status === "deleted";
      pushToast({ level: "info", message: deleted ? t("stacks.removedLast") : t("stacks.removed") });
      onRemoved?.(target, deleted);
    },
    onError: () => pushToast({ level: "error", message: t("stacks.actionFailed") }),
  });

  const unstack = useMutation({
    mutationFn: (target: { stackId: string; stackHashes: readonly string[] }) =>
      endpoints.deleteStack(client, target.stackId),
    onSuccess: (_result, target) => {
      refresh(target.stackHashes);
      pushToast({ level: "info", message: t("stacks.unstacked") });
    },
    onError: () => pushToast({ level: "error", message: t("stacks.actionFailed") }),
  });

  const detect = useMutation({
    mutationFn: () => endpoints.detectStacks(client),
    onSuccess: (result) =>
      pushToast({
        level: "info",
        message: "already_running" in result ? t("common.jobAlreadyRunning") : t("stacks.detectStarted"),
      }),
    onError: () => pushToast({ level: "error", message: t("stacks.detectFailed") }),
  });

  return {
    setPrimary,
    remove,
    unstack,
    detect,
    busy: setPrimary.isPending || remove.isPending || unstack.isPending,
  };
}
