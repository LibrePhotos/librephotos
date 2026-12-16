import { useEffect, useState } from "react";
import { ActivityIndicator, Modal, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { PhotoShare } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { PhotoLinkControls, usePhotoLinkMutation } from "./PhotoLinkControls";

type ShownLink = { url: string; expiresAt: string | null };

function shownLink(share: PhotoShare): ShownLink | null {
  return share.enabled && share.url ? { url: share.url, expiresAt: share.expires_at ?? null } : null;
}

export function PhotoLinkSheet({ photoId, onClose }: { photoId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const pushToast = useToastStore((s) => s.push);
  const [link, setLink] = useState<ShownLink | null>(null);
  const create = usePhotoLinkMutation((share) => setLink(shownLink(share)));
  const { mutate } = create;

  useEffect(() => {
    mutate({ photoId, action: "enable" });
  }, [mutate, photoId]);

  const onChanged = (share: PhotoShare) => {
    const next = shownLink(share);
    setLink(next);
    if (!next) {
      pushToast({ level: "info", message: t("photoLinks.revoked") });
      onClose();
    }
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }}>
        <Pressable
          testID="photo-link-sheet"
          onPress={() => {}}
          style={{ backgroundColor: theme.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: 28, gap: 10 }}
        >
          <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("photoLinks.title")}</Text>
          <Text style={{ color: theme.muted, fontSize: 12 }}>{t("photoLinks.explanation")}</Text>
          {link ? (
            <PhotoLinkControls photoId={photoId} url={link.url} expiresAt={link.expiresAt} onChanged={onChanged} onClosed={onClose} />
          ) : create.isError ? (
            <Text testID="photo-link-failed" style={{ color: theme.muted }}>
              {t("photoLinks.failed")}
            </Text>
          ) : (
            <View style={{ paddingVertical: 16 }}>
              <ActivityIndicator color={theme.brand} />
            </View>
          )}
          <Pressable testID="photo-link-close" onPress={onClose} style={{ paddingTop: 10, alignItems: "center" }}>
            <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("common.done")}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
