import { Alert, Modal, Pressable, ScrollView, Text, View } from "react-native";
import { Toggle } from "@/components/Toggle";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints, useApiClient, type LibraryShare, type LibraryShareSwitches } from "@librephotos/api-client";
import { userDisplayName } from "@/lib/sharing";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { useInvalidateLibraryShares } from "./libraryShareQueries";

type SwitchField = keyof LibraryShareSwitches;

export const LIBRARY_SWITCHES: { field: SwitchField; label: string; description: string }[] = [
  { field: "share_location", label: "librarySharing.location", description: "librarySharing.locationDesc" },
  { field: "share_faces", label: "librarySharing.people", description: "librarySharing.peopleDesc" },
  { field: "share_camera_info", label: "librarySharing.camera", description: "librarySharing.cameraDesc" },
  { field: "share_captions", label: "librarySharing.captions", description: "librarySharing.captionsDesc" },
  { field: "share_originals", label: "librarySharing.originals", description: "librarySharing.originalsDesc" },
];

export function LibraryShareSheet({ share, onClose }: { share: LibraryShare; onClose: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const pushToast = useToastStore((s) => s.push);
  const invalidate = useInvalidateLibraryShares();
  const name = userDisplayName(share.recipient);

  const update = useMutation({
    mutationFn: (patch: Partial<LibraryShareSwitches>) => endpoints.updateLibraryShare(client, share.id, patch),
    onSuccess: invalidate,
    onError: () => pushToast({ level: "error", message: t("librarySharing.failed") }),
  });

  const stop = useMutation({
    mutationFn: () => endpoints.deleteLibraryShare(client, share.id),
    onSuccess: () => {
      invalidate();
      pushToast({ level: "info", message: t("librarySharing.stopped", { name }) });
      onClose();
    },
    onError: () => pushToast({ level: "error", message: t("librarySharing.failed") }),
  });

  const confirmStop = () =>
    Alert.alert(t("librarySharing.stopTitle", { name }), t("librarySharing.stopMessage", { name }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("librarySharing.stop"), style: "destructive", onPress: () => stop.mutate() },
    ]);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }}>
        <Pressable
          testID="library-share-sheet"
          onPress={() => {}}
          style={{ backgroundColor: theme.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: 28, maxHeight: "85%" }}
        >
          <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("librarySharing.whatSees", { name })}</Text>
          <Text style={{ color: theme.muted, fontSize: 12, marginTop: 4, marginBottom: 8 }}>{t("librarySharing.alwaysShared")}</Text>
          <ScrollView>
            {LIBRARY_SWITCHES.map(({ field, label, description }) => (
              <View key={field} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text }}>{t(label)}</Text>
                  <Text style={{ color: theme.muted, fontSize: 12 }}>{t(description)}</Text>
                  {field === "share_originals" ? (
                    <Text style={{ color: "#d97706", fontSize: 12 }}>{t("librarySharing.originalsWarning")}</Text>
                  ) : null}
                </View>
                <Toggle
                  testID={`library-switch-${field}`}
                  accessibilityLabel={t(label)}
                  value={share[field]}
                  disabled={update.isPending}
                  onValueChange={(on) => update.mutate({ [field]: on })}
                />
              </View>
            ))}
            <Pressable
              testID="library-share-stop"
              accessibilityRole="button"
              onPress={confirmStop}
              disabled={stop.isPending}
              style={{ paddingVertical: 14, borderTopColor: theme.border, borderTopWidth: 1, marginTop: 8 }}
            >
              <Text style={{ color: "#dc2626", fontWeight: "600" }}>{t("librarySharing.stop")}</Text>
            </Pressable>
          </ScrollView>
          <Pressable testID="library-share-close" onPress={onClose} style={{ paddingTop: 10, alignItems: "center" }}>
            <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("common.done")}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
