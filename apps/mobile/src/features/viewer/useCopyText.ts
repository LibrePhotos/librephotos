import { useCallback } from "react";
import { Platform } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import { useToastStore } from "@/stores/toasts";

export function systemShowsCopyNotice(os: string, version: string | number): boolean {
  return os === "android" && Number(version) >= 33;
}

export function useCopyText() {
  const { t } = useTranslation();
  const pushToast = useToastStore((s) => s.push);
  return useCallback(
    async (text: string) => {
      const copied = await Clipboard.setStringAsync(text).catch(() => false);
      if (!copied) {
        pushToast({ level: "error", message: t("viewer.liveTextCopyFailed") });
        return;
      }
      if (!systemShowsCopyNotice(Platform.OS, Platform.Version)) {
        pushToast({ level: "info", message: t("viewer.liveTextCopied") });
      }
    },
    [pushToast, t]
  );
}
