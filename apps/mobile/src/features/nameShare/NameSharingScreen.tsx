import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints, useApiClient, type NameShare } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { ScreenHeader } from "@/components/ScreenHeader";
import { UserPickerSheet, type ShareTargetUser } from "@/components/UserPickerSheet";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { userDisplayName } from "@/lib/sharing";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { NameShareSheet } from "./NameShareSheet";
import { sharedWhat, useInvalidateNameShares, useNameShares } from "./nameShareQueries";

type Open = { recipient: ShareTargetUser; share: NameShare | undefined };

function useStopNamesFrom() {
  const { t } = useTranslation();
  const client = useApiClient();
  const pushToast = useToastStore((s) => s.push);
  const invalidate = useInvalidateNameShares();
  const stop = useMutation({
    mutationFn: (share: NameShare) => endpoints.deleteNameShare(client, share.id),
    onSuccess: (_, share) => {
      invalidate();
      pushToast({ level: "info", message: t("nameSharing.fromStopped", { name: userDisplayName(share.owner) }) });
    },
    onError: () => pushToast({ level: "error", message: t("nameSharing.failed") }),
  });
  return (share: NameShare) => {
    const name = userDisplayName(share.owner);
    Alert.alert(t("nameSharing.stopFromTitle", { name }), t("nameSharing.stopFromMessage", { name }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("nameSharing.stopFrom"), style: "destructive", onPress: () => stop.mutate(share) },
    ]);
  };
}

export function NameSharingScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const isOnline = useOnlineStatus();
  const { query, given, received } = useNameShares(isOnline);
  const stopFrom = useStopNamesFrom();
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState<Open | null>(null);

  const openFor = (recipient: ShareTargetUser) =>
    setOpen({ recipient, share: given.find((share) => share.recipient.id === recipient.id) });

  const body = !isOnline ? (
    <View testID="name-sharing-offline" style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
      <Text style={{ color: theme.text, fontWeight: "600", marginBottom: 6 }}>{t("common.offline")}</Text>
      <Text style={{ color: theme.muted, textAlign: "center" }}>{t("common.offlineHint")}</Text>
    </View>
  ) : query.isLoading ? (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator color={theme.brand} />
    </View>
  ) : (
    <ScrollView testID="name-sharing" contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={{ backgroundColor: theme.card, borderRadius: 12, padding: 14 }}>
        <Text style={{ color: theme.muted, fontSize: 13, marginBottom: 6 }}>{t("nameSharing.intro")}</Text>
        {given.map((share) => (
          <Pressable
            key={share.id}
            testID={`name-recipient-${share.recipient.id}`}
            accessibilityRole="button"
            onPress={() => openFor({ id: share.recipient.id, label: userDisplayName(share.recipient) })}
            style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomColor: theme.border, borderBottomWidth: 1 }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text }}>{userDisplayName(share.recipient)}</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>{sharedWhat(share, t("nameSharing.everyone"))}</Text>
            </View>
            <Icon name="viewAll" size={18} color={theme.muted} />
          </Pressable>
        ))}
        <Pressable
          testID="name-share-add"
          accessibilityRole="button"
          onPress={() => setPicking(true)}
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            minHeight: 48,
            marginTop: 8,
            borderRadius: 10,
            backgroundColor: `${theme.brand}22`,
          }}
        >
          <Icon name="person" size={18} color={theme.brand} />
          <Text style={{ color: theme.brand, fontWeight: "700" }}>{t("nameSharing.share")}</Text>
        </Pressable>
      </View>

      {received.length > 0 ? (
        <View style={{ backgroundColor: theme.card, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 4 }}>
          {received.map((share, index) => (
            <View
              key={share.id}
              testID={`names-from-${share.owner.id}`}
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingVertical: 10,
                borderBottomColor: theme.border,
                borderBottomWidth: index === received.length - 1 ? 0 : 1,
              }}
            >
              <Text style={{ color: theme.text, flex: 1 }}>{t("nameSharing.namesFrom", { name: userDisplayName(share.owner) })}</Text>
              <Pressable testID={`names-from-stop-${share.owner.id}`} accessibilityRole="button" onPress={() => stopFrom(share)} hitSlop={8}>
                <Text style={{ color: theme.brand, fontWeight: "600" }}>{t("nameSharing.stopFrom")}</Text>
              </Pressable>
            </View>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={t("nameSharing.title")} fallback="/sharing" />
      {body}
      <UserPickerSheet
        visible={picking}
        title={t("nameSharing.share")}
        onPick={(user) => {
          setPicking(false);
          openFor(user);
        }}
        onCancel={() => setPicking(false)}
      />
      {open ? <NameShareSheet recipient={open.recipient} share={open.share} onClose={() => setOpen(null)} /> : null}
    </SafeAreaView>
  );
}
