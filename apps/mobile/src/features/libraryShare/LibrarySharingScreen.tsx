import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { ApiError, endpoints, useApiClient, type LibraryShare } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { ScreenHeader } from "@/components/ScreenHeader";
import { UserPickerSheet } from "@/components/UserPickerSheet";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { formatFullDate } from "@/lib/format";
import { userDisplayName } from "@/lib/sharing";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { LIBRARY_SWITCHES, LibraryShareSheet } from "./LibraryShareSheet";
import { useInvalidateLibraryShares, useLibraryShares } from "./libraryShareQueries";

function sharedSwitches(share: LibraryShare, t: TFunction): string {
  const on = LIBRARY_SWITCHES.filter(({ field }) => share[field]).map(({ label }) => t(label));
  return on.length > 0 ? on.join(" · ") : t("librarySharing.basicsOnly");
}

export function useLeaveLibrary() {
  const { t } = useTranslation();
  const client = useApiClient();
  const pushToast = useToastStore((s) => s.push);
  const invalidate = useInvalidateLibraryShares();
  const leave = useMutation({
    mutationFn: (share: LibraryShare) => endpoints.deleteLibraryShare(client, share.id),
    onSuccess: (_, share) => {
      invalidate();
      pushToast({ level: "info", message: t("librarySharing.left", { name: userDisplayName(share.owner) }) });
    },
    onError: () => pushToast({ level: "error", message: t("librarySharing.failed") }),
  });
  return (share: LibraryShare, onLeft?: () => void) => {
    const name = userDisplayName(share.owner);
    Alert.alert(t("librarySharing.leaveTitle", { name }), t("librarySharing.leaveMessage", { name }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("librarySharing.leave"),
        style: "destructive",
        onPress: () => leave.mutate(share, { onSuccess: () => onLeft?.() }),
      },
    ]);
  };
}

export function LibrarySharingScreen() {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const client = useApiClient();
  const isOnline = useOnlineStatus();
  const pushToast = useToastStore((s) => s.push);
  const { query, given, received } = useLibraryShares(isOnline);
  const invalidate = useInvalidateLibraryShares();
  const confirmLeave = useLeaveLibrary();
  const [picking, setPicking] = useState(false);
  const [openShareId, setOpenShareId] = useState<number | null>(null);
  const openShare = given.find((share) => share.id === openShareId);

  const create = useMutation({
    mutationFn: (recipientId: number) => endpoints.createLibraryShare(client, recipientId),
    onSuccess: (share) => {
      invalidate();
      setOpenShareId(share.id);
    },
    onError: (error) =>
      pushToast({
        level: "error",
        message: t(error instanceof ApiError && error.status === 409 ? "librarySharing.alreadyShared" : "librarySharing.failed"),
      }),
  });

  const since = (share: LibraryShare) => formatFullDate(share.created_at, { locale: i18n.language, withTime: false });

  const body = !isOnline ? (
    <View testID="library-sharing-offline" style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
      <Text style={{ color: theme.text, fontWeight: "600", marginBottom: 6 }}>{t("common.offline")}</Text>
      <Text style={{ color: theme.muted, textAlign: "center" }}>{t("common.offlineHint")}</Text>
    </View>
  ) : query.isLoading ? (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      <ActivityIndicator color={theme.brand} />
    </View>
  ) : (
    <ScrollView testID="library-sharing" contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={{ backgroundColor: theme.card, borderRadius: 12, padding: 14 }}>
        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>{t("librarySharing.yourLibrary")}</Text>
        <Text style={{ color: theme.muted, fontSize: 13, marginBottom: 6 }}>{t("librarySharing.yourLibraryIntro")}</Text>
        {given.map((share) => (
          <Pressable
            key={share.id}
            testID={`library-recipient-${share.recipient.id}`}
            accessibilityRole="button"
            onPress={() => setOpenShareId(share.id)}
            style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomColor: theme.border, borderBottomWidth: 1 }}
          >
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text }}>{userDisplayName(share.recipient)}</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>{t("librarySharing.since", { date: since(share) })}</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>{sharedSwitches(share, t)}</Text>
            </View>
            <Icon name="viewAll" size={18} color={theme.muted} />
          </Pressable>
        ))}
        <Pressable
          testID="library-share-add"
          accessibilityRole="button"
          disabled={create.isPending}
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
            opacity: create.isPending ? 0.5 : 1,
          }}
        >
          <Icon name="person" size={18} color={theme.brand} />
          <Text style={{ color: theme.brand, fontWeight: "700" }}>{t("librarySharing.shareMyLibrary")}</Text>
        </Pressable>
      </View>

      <View style={{ backgroundColor: theme.card, borderRadius: 12, padding: 14 }}>
        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15, marginBottom: 6 }}>
          {t("librarySharing.librariesWithYou")}
        </Text>
        {received.length === 0 ? (
          <Text testID="libraries-with-you-empty" style={{ color: theme.muted, paddingVertical: 6 }}>
            {t("librarySharing.noneWithYou")}
          </Text>
        ) : (
          received.map((share) => (
            <View
              key={share.id}
              style={{ flexDirection: "row", alignItems: "center", paddingVertical: 10, borderBottomColor: theme.border, borderBottomWidth: 1 }}
            >
              <Pressable
                testID={`library-owner-${share.owner.id}`}
                accessibilityRole="button"
                onPress={() =>
                  router.push({ pathname: "/sharing/library/[userId]", params: { userId: String(share.owner.id) } })
                }
                style={{ flex: 1 }}
              >
                <Text style={{ color: theme.text }}>{t("librarySharing.libraryOf", { name: userDisplayName(share.owner) })}</Text>
                <Text style={{ color: theme.muted, fontSize: 12 }}>
                  {t("librarySharing.librarySummary", { count: share.photo_count, date: since(share) })}
                </Text>
              </Pressable>
              <Pressable
                testID={`library-leave-${share.owner.id}`}
                accessibilityRole="button"
                accessibilityLabel={t("librarySharing.leave")}
                onPress={() => confirmLeave(share)}
                hitSlop={8}
                style={{ padding: 6 }}
              >
                <Icon name="leave" size={20} color={theme.muted} />
              </Pressable>
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={t("librarySharing.title")} fallback="/sharing" />
      {body}
      <UserPickerSheet
        visible={picking}
        title={t("librarySharing.shareMyLibrary")}
        onPick={(user) => {
          setPicking(false);
          const existing = given.find((share) => share.recipient.id === user.id);
          if (existing) setOpenShareId(existing.id);
          else create.mutate(user.id);
        }}
        onCancel={() => setPicking(false)}
      />
      {openShare ? <LibraryShareSheet share={openShare} onClose={() => setOpenShareId(null)} /> : null}
    </SafeAreaView>
  );
}
