import { useState } from "react";
import { Alert, Modal, Pressable, ScrollView, Text } from "react-native";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints, useApiClient, type NameShare, type NameShareChoice } from "@librephotos/api-client";
import { usePersonGroupsQuery } from "@/features/albums/personGroups";
import type { ShareTargetUser } from "@/components/UserPickerSheet";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { choiceOf, EVERYONE, isComplete, toggledGroup, useInvalidateNameShares } from "./nameShareQueries";

const REJECT_COLOR = "#dc2626";

function Chip({ testID, label, active, onPress }: { testID: string; label: string; active: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: active }}
      onPress={onPress}
      style={{
        borderRadius: 16,
        paddingHorizontal: 14,
        paddingVertical: 8,
        backgroundColor: active ? theme.brand : theme.background,
        borderWidth: 1,
        borderColor: active ? theme.brand : theme.border,
      }}
    >
      <Text style={{ color: active ? "#fff" : theme.text, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

export function NameShareSheet({
  recipient,
  share,
  onClose,
}: {
  recipient: ShareTargetUser;
  share: NameShare | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const pushToast = useToastStore((s) => s.push);
  const invalidate = useInvalidateNameShares();
  const groups = usePersonGroupsQuery();
  const [choice, setChoice] = useState<NameShareChoice>(() => choiceOf(share));
  const name = recipient.label;

  const failed = () => pushToast({ level: "error", message: t("nameSharing.failed") });

  const save = useMutation({
    mutationFn: () =>
      share ? endpoints.updateNameShare(client, share.id, choice) : endpoints.createNameShare(client, recipient.id, choice),
    onSuccess: () => {
      invalidate();
      if (!share) pushToast({ level: "info", message: t("nameSharing.shared", { name }) });
      onClose();
    },
    onError: failed,
  });

  const stop = useMutation({
    mutationFn: (shareId: number) => endpoints.deleteNameShare(client, shareId),
    onSuccess: () => {
      invalidate();
      pushToast({ level: "info", message: t("nameSharing.stopped", { name }) });
      onClose();
    },
    onError: failed,
  });

  const confirmStop = (shareId: number) =>
    Alert.alert(t("nameSharing.stopTitle", { name }), t("nameSharing.stopMessage", { name }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("nameSharing.stop"), style: "destructive", onPress: () => stop.mutate(shareId) },
    ]);

  const busy = save.isPending || stop.isPending;
  const blocked = busy || !isComplete(choice);

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" }}>
        <Pressable
          testID="name-share-sheet"
          onPress={() => {}}
          style={{ backgroundColor: theme.card, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, paddingBottom: 28, maxHeight: "85%", gap: 12 }}
        >
          <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("nameSharing.namesFor", { name })}</Text>
          <ScrollView contentContainerStyle={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Chip testID="name-share-everyone" label={t("nameSharing.everyone")} active={choice.everyone} onPress={() => setChoice(EVERYONE)} />
            {(groups.data ?? []).map((group) => (
              <Chip
                key={group.id}
                testID={`name-share-group-${group.id}`}
                label={group.name}
                active={choice.group_ids.includes(group.id)}
                onPress={() => setChoice(toggledGroup(choice, group.id))}
              />
            ))}
          </ScrollView>
          <Text style={{ color: theme.muted, fontSize: 13 }}>{t("nameSharing.onlyNames")}</Text>
          <Pressable
            testID="name-share-save"
            accessibilityRole="button"
            disabled={blocked}
            accessibilityState={{ disabled: blocked }}
            onPress={() => save.mutate()}
            style={{ minHeight: 48, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: theme.brand, opacity: blocked ? 0.5 : 1 }}
          >
            <Text style={{ color: "#fff", fontWeight: "700" }}>{share ? t("common.save") : t("nameSharing.shareWith", { name })}</Text>
          </Pressable>
          {share ? (
            <Pressable
              testID="name-share-stop"
              accessibilityRole="button"
              disabled={busy}
              onPress={() => confirmStop(share.id)}
              style={{ paddingVertical: 10, alignItems: "center" }}
            >
              <Text style={{ color: REJECT_COLOR, fontWeight: "600" }}>{t("nameSharing.stop")}</Text>
            </Pressable>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
