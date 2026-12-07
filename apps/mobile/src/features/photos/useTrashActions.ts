import { useCallback, useEffect, useRef } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { endpoints, useApiClient } from "@librephotos/api-client";
import { useDb } from "@/db/provider";
import { liveOutboxCount } from "@/mutations/outbox";
import { useMutations } from "@/mutations/useMutations";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { runSync } from "@/sync/run";
import { emptyTrashToasts, followJob } from "./followJob";

export function useTrashActions(imageHashes: readonly string[]) {
  const { t } = useTranslation();
  const client = useApiClient();
  const db = useDb();
  const mutations = useMutations();
  const userId = useAuthStore((s) => s.userId);
  const pushToast = useToastStore((s) => s.push);
  const following = useRef<AbortController | null>(null);
  const count = imageHashes.length;

  useEffect(
    () => () => {
      following.current?.abort();
      following.current = null;
    },
    []
  );

  const sync = useCallback(() => {
    if (userId != null) void runSync(db, { userId, reason: "manual" });
  }, [db, userId]);

  const restoreAll = useCallback(() => {
    if (count === 0) return;
    const hashes = [...imageHashes];
    const restore = () =>
      mutations.trash(hashes, false).catch(() => {
        pushToast({ level: "error", message: t("selection.changeFailed") });
      });
    Alert.alert(t("library.restoreAllTitle", { count }), t("library.restoreAllMessage"), [
      { text: t("selection.cancel"), style: "cancel" },
      { text: t("library.restoreAllConfirm"), onPress: () => void restore() },
    ]);
  }, [count, imageHashes, mutations, pushToast, t]);

  const restoresWaiting = useCallback(async () => {
    if ((await liveOutboxCount(db, "trash")) === 0) return false;
    pushToast({ level: "info", message: t("library.emptyTrashWaiting") });
    sync();
    return true;
  }, [db, pushToast, sync, t]);

  const follow = useCallback(
    async (jobId: string) => {
      following.current?.abort();
      const controller = new AbortController();
      following.current = controller;
      try {
        const ended = await followJob(client, jobId, controller.signal);
        for (const toast of emptyTrashToasts(ended, t)) pushToast(toast);
        sync();
      } catch {
        if (!controller.signal.aborted) pushToast({ level: "error", message: t("library.emptyTrashFailed") });
      } finally {
        if (following.current === controller) following.current = null;
      }
    },
    [client, pushToast, sync, t]
  );

  const startEmptying = useCallback(async () => {
    if (await restoresWaiting()) return;
    let jobId: string;
    try {
      const started = await endpoints.emptyTrash(client);
      jobId = started.job_id;
      pushToast({
        level: "info",
        message: "already_running" in started ? t("library.emptyTrashRunning") : t("library.emptyTrashStarted"),
      });
    } catch {
      pushToast({ level: "error", message: t("library.emptyTrashFailed") });
      return;
    }
    await follow(jobId);
  }, [client, follow, pushToast, restoresWaiting, t]);

  const emptyTrash = useCallback(async () => {
    if (await restoresWaiting()) return;
    let onServer: number;
    try {
      onServer = (await endpoints.fetchTrashCount(client)).count;
    } catch {
      pushToast({ level: "error", message: t("library.emptyTrashFailed") });
      return;
    }
    if (onServer === 0) {
      pushToast({ level: "info", message: t("library.emptyTrashAlreadyEmpty") });
      sync();
      return;
    }
    Alert.alert(t("library.emptyTrashTitle"), t("library.emptyTrashMessage", { count: onServer }), [
      { text: t("selection.cancel"), style: "cancel" },
      { text: t("library.emptyTrashConfirm"), style: "destructive", onPress: () => void startEmptying() },
    ]);
  }, [client, pushToast, restoresWaiting, startEmptying, sync, t]);

  return { restoreAll, emptyTrash };
}
