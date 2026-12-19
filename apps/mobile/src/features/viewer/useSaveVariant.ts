import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { tokenStorage } from "@/lib/tokenStorage";
import { useToastStore } from "@/stores/toasts";
import { saveFileToDevice } from "./saveFileToDevice";

export function useSaveVariant() {
  const { t } = useTranslation();
  const pushToast = useToastStore((s) => s.push);
  return useCallback(
    async (url: string) => {
      pushToast({ level: "info", message: t("selection.downloadStarted", { count: 1 }) });
      const accessToken = await Promise.resolve(tokenStorage.getAccessToken());
      const result = await saveFileToDevice(url, accessToken);
      if (result === "saved") pushToast({ level: "info", message: t("selection.downloadDone", { count: 1 }) });
      else if (result === "permissionDenied") pushToast({ level: "error", message: t("selection.downloadPermission") });
      else pushToast({ level: "error", message: t("selection.downloadFailed") });
    },
    [t, pushToast]
  );
}
