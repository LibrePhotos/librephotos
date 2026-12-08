import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ApiError, endpoints, photoKeys, useApiClient } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";

export function useGenerateCaption() {
  const { t } = useTranslation();
  const client = useApiClient();
  const queryClient = useQueryClient();
  const pushToast = useToastStore((s) => s.push);
  return useMutation({
    mutationFn: (imageHash: string) => endpoints.generatePhotoCaption(client, imageHash),
    onSuccess: (_, imageHash) => queryClient.invalidateQueries({ queryKey: photoKeys.detail(imageHash) }),
    onError: (error) => {
      const downloading = error instanceof ApiError && error.serverCode === "model_downloading";
      pushToast({
        level: "error",
        message: downloading ? t("viewer.captionModelDownloading") : t("viewer.captionSuggestError"),
      });
    },
  });
}
