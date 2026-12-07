import { useCallback } from "react";
import { Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { endpoints, pollUntil, useApiClient } from "@librephotos/api-client";
import { useDb } from "@/db/provider";
import { useMutations } from "@/mutations/useMutations";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { runSync } from "@/sync/run";

const EMPTY_TRASH_TIMEOUT_MS = 10 * 60 * 1000;

export function useTrashActions(imageHashes: readonly string[]) {
  const { t } = useTranslation();
  const client = useApiClient();
  const db = useDb();
  const mutations = useMutations();
  const userId = useAuthStore((s) => s.userId);
  const pushToast = useToastStore((s) => s.push);
  const count = imageHashes.length;

  const restoreAll = useCallback(() => {
    if (count === 0) return;
    const hashes = [...imageHashes];
    Alert.alert(t("library.restoreAllTitle", { count }), t("library.restoreAllMessage"), [
      { text: t("selection.cancel"), style: "cancel" },
      { text: t("library.restoreAllConfirm"), onPress: () => void mutations.trash(hashes, false) },
    ]);
  }, [count, imageHashes, mutations, t]);

  const startEmptying = useCallback(async () => {
    try {
      const started = await endpoints.emptyTrash(client);
      pushToast({
        level: "info",
        message: "already_running" in started ? t("library.emptyTrashRunning") : t("library.emptyTrashStarted"),
      });
    } catch {
      pushToast({ level: "error", message: t("library.emptyTrashFailed") });
      return;
    }
    const emptied = await pollUntil(() => endpoints.fetchTrashCount(client), {
      isDone: (answer) => answer.count === 0,
      timeoutMs: EMPTY_TRASH_TIMEOUT_MS,
    }).then(
      () => true,
      () => false
    );
    if (emptied) pushToast({ level: "info", message: t("library.emptyTrashDone") });
    if (userId != null) void runSync(db, { userId, reason: "manual" });
  }, [client, db, userId, pushToast, t]);

  const emptyTrash = useCallback(() => {
    if (count === 0) return;
    Alert.alert(t("library.emptyTrashTitle"), t("library.emptyTrashMessage", { count }), [
      { text: t("selection.cancel"), style: "cancel" },
      { text: t("library.emptyTrashConfirm"), style: "destructive", onPress: () => void startEmptying() },
    ]);
  }, [count, startEmptying, t]);

  return { restoreAll, emptyTrash };
}
