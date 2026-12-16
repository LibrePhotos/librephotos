import { useState } from "react";
import { Modal, Pressable, Text } from "react-native";
import { useTranslation } from "react-i18next";
import * as Clipboard from "expo-clipboard";
import { endpoints, useApiClient, useUserSelfDetailsQuery } from "@librephotos/api-client";
import { UserPickerSheet } from "@/components/UserPickerSheet";
import { useDb } from "@/db/provider";
import { serverAddress } from "@/lib/apiClient";
import { useAuthStore } from "@/stores/auth";
import { runSync } from "@/sync/run";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { usePhotoSharingMutation } from "./unsharePhotos";

/**
 * Share actions for a set of photos (online-only, doc 05). Two paths: share to
 * another user (setPhotosShared) or make the photos public and copy the owner's
 * public-gallery link. Direct api-client calls gated by the caller's online
 * check; results surface as toasts.
 */
export function ShareSheet({
  visible,
  imageHashes,
  onClose,
}: {
  visible: boolean;
  imageHashes: string[];
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const db = useDb();
  const selfId = useAuthStore((s) => s.userId);
  const self = useUserSelfDetailsQuery(selfId ?? undefined);
  const pushToast = useToastStore((s) => s.push);
  const [picking, setPicking] = useState<"share" | "unshare" | null>(null);
  const sharing = usePhotoSharingMutation();

  const pickUser = (userId: number) => {
    const shared = picking === "share";
    setPicking(null);
    onClose();
    sharing.mutate({ imageHashes, userIds: [userId], shared });
  };

  const setPublic = async (isPublic: boolean) => {
    await endpoints.setPhotosPublic(client, imageHashes, isPublic);
    if (selfId != null) void runSync(db, { userId: selfId, reason: "manual" });
  };

  const makePublicAndCopy = async () => {
    onClose();
    try {
      await setPublic(true);
      const username = self.data?.username;
      if (username) {
        await Clipboard.setStringAsync(`${serverAddress()}/public/${username}`);
        pushToast({ level: "info", message: t("sharing.linkCopied") });
      } else {
        pushToast({ level: "info", message: t("sharing.shareSuccess") });
      }
    } catch {
      pushToast({ level: "error", message: t("sharing.shareError") });
    }
  };

  const revokePublic = async () => {
    onClose();
    try {
      await setPublic(false);
      pushToast({ level: "info", message: t("sharing.shareSuccess") });
    } catch {
      pushToast({ level: "error", message: t("sharing.shareError") });
    }
  };

  return (
    <>
      <Modal visible={visible && picking == null} transparent animationType="slide" onRequestClose={onClose}>
        <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }}>
          <Pressable
            testID="share-sheet"
            onPress={() => {}}
            style={{ backgroundColor: theme.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, gap: 4 }}
          >
            <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16, marginBottom: 8 }}>{t("sharing.share")}</Text>
            <Pressable
              testID="share-with-person"
              onPress={() => setPicking("share")}
              style={{ paddingVertical: 14, borderBottomColor: theme.border, borderBottomWidth: 1 }}
            >
              <Text style={{ color: theme.text }}>{t("sharing.shareWith")}</Text>
            </Pressable>
            <Pressable
              testID="unshare-with-person"
              onPress={() => setPicking("unshare")}
              style={{ paddingVertical: 14, borderBottomColor: theme.border, borderBottomWidth: 1 }}
            >
              <Text style={{ color: theme.text }}>{t("sharing.unshareWith")}</Text>
            </Pressable>
            <Pressable testID="share-public-link" onPress={makePublicAndCopy} style={{ paddingVertical: 14, borderBottomColor: theme.border, borderBottomWidth: 1 }}>
              <Text style={{ color: theme.text }}>{t("sharing.makePublic")}</Text>
            </Pressable>
            <Pressable testID="share-revoke-link" onPress={revokePublic} style={{ paddingVertical: 14 }}>
              <Text style={{ color: theme.text }}>{t("sharing.makePrivate")}</Text>
            </Pressable>
            <Text style={{ color: theme.muted, fontSize: 12, marginTop: 4 }}>{t("sharing.publicNote")}</Text>
            <Pressable testID="share-sheet-cancel" onPress={onClose} style={{ paddingVertical: 14, alignItems: "center" }}>
              <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("common.cancel")}</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      <UserPickerSheet
        visible={picking != null}
        title={t(picking === "unshare" ? "sharing.chooseUserToUnshare" : "sharing.chooseUser")}
        onPick={(u) => pickUser(u.id)}
        onCancel={() => {
          setPicking(null);
          onClose();
        }}
      />
    </>
  );
}
