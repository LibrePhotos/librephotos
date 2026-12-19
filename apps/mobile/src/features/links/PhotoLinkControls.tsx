import { useState } from "react";
import { Alert } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ApiError, endpoints, photoKeys, useApiClient, type PhotoShare, type PhotoShareAction } from "@librephotos/api-client";
import { LinkButton, LinkRow } from "@/components/LinkRow";
import { OptionSheet } from "@/components/OptionSheet";
import { serverAddress } from "@/lib/apiClient";
import { formatFullDate } from "@/lib/format";
import { expiryInDays, isLinkExpired, serverLinkUrl } from "@/lib/sharing";
import { useToastStore } from "@/stores/toasts";

export type PhotoLinkChange = {
  photoId: string;
  action: PhotoShareAction;
  expiresAt?: string | null;
};

export function changesOpenLink(change: PhotoLinkChange): boolean {
  if (change.action === "disable") return false;
  return change.action === "rotate" || change.expiresAt !== undefined;
}

export function isLinkClosed(error: unknown): boolean {
  return error instanceof ApiError && error.serverCode === "link_closed";
}

export function usePhotoLinkMutation(
  onDone?: (share: PhotoShare, change: PhotoLinkChange) => void,
  onClosed?: () => void
) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const { t } = useTranslation();
  const pushToast = useToastStore((s) => s.push);
  return useMutation({
    mutationFn: (change: PhotoLinkChange) =>
      endpoints.setPhotoShareLink(client, change.photoId, change.action, change.expiresAt, changesOpenLink(change)),
    onSuccess: (share, change) => {
      void queryClient.invalidateQueries({ queryKey: photoKeys.shares() });
      onDone?.(share, change);
    },
    onError: (error) => {
      if (!isLinkClosed(error)) {
        pushToast({ level: "error", message: t("photoLinks.failed") });
        return;
      }
      void queryClient.invalidateQueries({ queryKey: photoKeys.shares() });
      pushToast({ level: "error", message: t("sharing.linkClosedElsewhere") });
      onClosed?.();
    },
  });
}

const EXPIRY_DAYS = [7, 30, 90] as const;

export function expiryCaption(
  t: TFunction,
  expiresAt: string | null | undefined,
  locale: string
): string | null {
  if (!expiresAt) return t("photoLinks.neverExpires");
  const date = formatFullDate(expiresAt, { locale, withTime: false });
  return isLinkExpired(expiresAt) ? t("photoLinks.expired", { date }) : t("photoLinks.expires", { date });
}

export function PhotoLinkControls({
  photoId,
  url,
  expiresAt,
  testID = "photo-link",
  onChanged,
  onClosed,
}: {
  photoId: string;
  url: string;
  expiresAt: string | null | undefined;
  testID?: string;
  onChanged?: (share: PhotoShare, change: PhotoLinkChange) => void;
  onClosed?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [choosingExpiry, setChoosingExpiry] = useState(false);
  const mutation = usePhotoLinkMutation(onChanged, onClosed);

  const setExpiry = (value: string | null) => {
    setChoosingExpiry(false);
    mutation.mutate({ photoId, action: "enable", expiresAt: value });
  };

  const confirm = (title: string, message: string, label: string, action: PhotoShareAction) =>
    Alert.alert(title, message, [
      { text: t("common.cancel"), style: "cancel" },
      { text: label, style: "destructive", onPress: () => mutation.mutate({ photoId, action }) },
    ]);

  return (
    <>
      <LinkRow
        testID={testID}
        url={serverLinkUrl(serverAddress(), url)}
        caption={expiryCaption(t, expiresAt, i18n.language)}
        captionWarning={isLinkExpired(expiresAt)}
      >
        <LinkButton
          icon="calendar"
          label={t("photoLinks.expiry")}
          testID={`${testID}-expiry`}
          onPress={() => setChoosingExpiry(true)}
        />
        <LinkButton
          icon="refresh"
          label={t("photoLinks.rotate")}
          testID={`${testID}-rotate`}
          onPress={() => confirm(t("photoLinks.rotate"), t("photoLinks.rotateConfirm"), t("photoLinks.rotate"), "rotate")}
        />
        <LinkButton
          icon="trash"
          label={t("photoLinks.revoke")}
          testID={`${testID}-revoke`}
          onPress={() => confirm(t("photoLinks.revoke"), t("photoLinks.revokeConfirm"), t("photoLinks.revoke"), "disable")}
        />
      </LinkRow>
      <OptionSheet
        visible={choosingExpiry}
        title={t("photoLinks.expiry")}
        testID={`${testID}-expiry-sheet`}
        onClose={() => setChoosingExpiry(false)}
        options={[
          ...EXPIRY_DAYS.map((days) => ({
            key: `days-${days}`,
            label: t("photoLinks.inDays", { count: days }),
            onPress: () => setExpiry(expiryInDays(days)),
          })),
          { key: "never", label: t("photoLinks.never"), selected: !expiresAt, onPress: () => setExpiry(null) },
        ]}
      />
    </>
  );
}
