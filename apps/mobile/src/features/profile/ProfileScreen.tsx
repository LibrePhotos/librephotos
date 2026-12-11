import { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useRouter, type Href } from "expo-router";
import { useApiClient, useUserSelfDetailsQuery } from "@librephotos/api-client";
import { StatsCard } from "./StatsCard";
import { StorageRow } from "./StorageRow";
import { RewindEntry } from "@/features/rewind/RewindEntry";
import { AccountButton } from "@/features/account/AccountButton";
import { backupRing } from "@/features/account/backupRing";
import { stageText, useBackupState } from "@/features/backup/backupStatus";
import { Icon, type IconName } from "@/components/Icon";
import { ScreenHeader } from "@/components/ScreenHeader";
import { tellServerLoggedOut } from "@/features/auth/session";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { useReactiveQuery } from "@/db/provider";
import { pendingOutboxCount } from "@/mutations/outbox";
import { useTheme, type ThemeColors } from "@/theme";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { releasesForMenu, WHATS_NEW_RELEASES } from "@/features/whatsnew/releases";
import { useRunningTag } from "@/features/whatsnew/WhatsNewPrompt";
import { WhatsNewSheet } from "@/features/whatsnew/WhatsNewSheet";
import { libraryHref } from "@/features/photos/libraryViews";
import type { ThemePreference } from "@/stores/settings";

const THEME_CHOICES: readonly { value: ThemePreference; icon: IconName; labelKey: string }[] = [
  { value: "light", icon: "sunny", labelKey: "settings.themeLight" },
  { value: "dark", icon: "moon", labelKey: "settings.themeDark" },
  { value: "system", icon: "themeAuto", labelKey: "settings.themeSystem" },
];

function ThemeSwitch() {
  const { t } = useTranslation();
  const theme = useTheme();
  const selected = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);
  return (
    <View testID="account-theme" style={{ flexDirection: "row", backgroundColor: theme.card, borderRadius: 14, padding: 4 }}>
      {THEME_CHOICES.map((choice) => {
        const active = choice.value === selected;
        return (
          <Pressable
            key={choice.value}
            testID={`account-theme-${choice.value}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: active }}
            onPress={() => setTheme(choice.value)}
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              gap: 6,
              paddingVertical: 8,
              borderRadius: 10,
              backgroundColor: active ? theme.background : "transparent",
            }}
          >
            <Icon name={choice.icon} size={16} color={active ? theme.text : theme.muted} />
            <Text style={{ color: active ? theme.text : theme.muted, fontWeight: "600", fontSize: 13 }}>{t(choice.labelKey)}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/**
 * The account screen, opened from the avatar on the main screens. It took over
 * the old Backup and Profile tabs: who you are, how backup is doing, and the
 * way to settings, sharing, faces, the server and sync status.
 */
export function shortHost(url: string): string {
  const match = /^(https?):\/\/([^/]+)/i.exec(url.trim());
  if (!match) return url;
  const [, scheme, host] = match;
  const defaultPort = scheme.toLowerCase() === "https" ? ":443" : ":80";
  return host.endsWith(defaultPort) ? host.slice(0, -defaultPort.length) : host;
}

export function ProfileScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const userId = useAuthStore((s) => s.userId);
  const logOut = useAuthStore((s) => s.logOut);
  const serverUrl = useSettingsStore((s) => s.serverUrl);
  const user = useUserSelfDetailsQuery(userId ?? undefined);
  const { data: pending } = useReactiveQuery(["outbox-pending"], (db) => pendingOutboxCount(db), 0, { tables: ["outbox"] });
  const backup = useBackupState();
  const ring = backupRing(backup);
  const isAdmin = user.data?.is_superuser === true;

  const client = useApiClient();
  const [loggingOut, setLoggingOut] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const isOnline = useOnlineStatus();
  const runningTag = useRunningTag(isOnline);
  const logOutHere = () => {
    setLoggingOut(true);
    void logOut((refresh) => tellServerLoggedOut(client, refresh));
  };

  const name = user.data
    ? `${user.data.first_name} ${user.data.last_name}`.trim() || user.data.username
    : "…";
  const backupLine = ring.tone === "off" ? t("account.backupOff") : stageText(t, backup.stage);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={t("account.title")} fallback="/photos" closeIcon testID="account-title" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: insets.bottom + 24, gap: 12 }}>
        <Pressable
          testID="profile-edit-link"
          accessibilityRole="button"
          accessibilityLabel={t("account.editProfile")}
          onPress={() => router.push("/profile/edit")}
          style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 4 }}
        >
          <View pointerEvents="none">
            <AccountButton />
          </View>
          <View style={{ flex: 1 }}>
            <Text testID="profile-username" style={{ color: theme.text, fontSize: 18, fontWeight: "700" }}>
              {name}
            </Text>
            <Text testID="profile-server" numberOfLines={1} style={{ color: theme.muted, fontSize: 13 }}>
              {[user.data ? `@${user.data.username}` : null, serverUrl ? shortHost(serverUrl) : null, runningTag]
                .filter(Boolean)
                .join(" · ")}
            </Text>
          </View>
          <Icon name="edit" size={18} color={theme.muted} />
        </Pressable>

        <ThemeSwitch />

        <Pressable
          testID="account-backup-link"
          onPress={() => router.push("/profile/backup")}
          style={{ backgroundColor: theme.card, borderRadius: 14, padding: 16, flexDirection: "row", alignItems: "center", gap: 12 }}
        >
          <Icon name="backup" size={24} color={ring.tone === "error" ? "#dc2626" : theme.brand} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("account.backup")}</Text>
            <Text testID="account-backup-status" style={{ color: theme.muted, fontSize: 13, marginTop: 2 }}>
              {backupLine}
            </Text>
          </View>
          <Icon name="viewAll" size={18} color={theme.muted} />
        </Pressable>

        <StorageRow enabled={isOnline} />

        <RewindEntry />

        <StatsCard />

        <View style={{ backgroundColor: theme.card, borderRadius: 14, overflow: "hidden" }}>
          <Row testID="profile-settings-link" icon="settings" label={t("account.settings")} href="/profile/settings" theme={theme} />
          <Row testID="profile-sharing-link" icon="sharing" label={t("account.sharing")} href="/sharing" theme={theme} />
          <Row testID="profile-faces-link" icon="faces" label={t("account.faces")} href="/profile/faces" theme={theme} />
          <Row testID="profile-library-link" icon="library" label={t("account.library")} href="/profile/library" theme={theme} />
          <Row testID="profile-trash-link" icon="trash" label={t("library.trash")} href={libraryHref("deleted")} theme={theme} />
          <Row
            testID="sync-status-link"
            icon="sync"
            label={t("account.syncStatus")}
            href="/profile/sync"
            badge={pending > 0 ? pending : undefined}
            theme={theme}
          />
          <Row
            testID="profile-whats-new-link"
            icon="sparkle"
            label={t("account.whatsNew")}
            onPress={() => setWhatsNewOpen(true)}
            theme={theme}
            last
          />
        </View>

        <Pressable
          testID="logout-button"
          disabled={loggingOut}
          onPress={logOutHere}
          style={{ backgroundColor: theme.card, borderRadius: 14, paddingVertical: 14, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8 }}
        >
          <Icon name="logout" size={18} color="#dc2626" />
          <Text style={{ color: "#dc2626", fontWeight: "600" }}>{t("account.logout")}</Text>
        </Pressable>
      </ScrollView>
      <WhatsNewSheet
        visible={whatsNewOpen}
        releases={releasesForMenu(WHATS_NEW_RELEASES, runningTag, isAdmin)}
        onClose={() => setWhatsNewOpen(false)}
      />
    </SafeAreaView>
  );
}

function Row({
  label,
  icon,
  href,
  onPress,
  badge,
  theme,
  testID,
  last = false,
}: {
  label: string;
  icon: IconName;
  href?: Href;
  onPress?: () => void;
  badge?: number;
  theme: ThemeColors;
  testID: string;
  last?: boolean;
}) {
  const router = useRouter();
  return (
    <Pressable
      testID={testID}
      onPress={() => {
        if (onPress) onPress();
        else if (href) router.push(href);
      }}
      style={{
        paddingVertical: 14,
        paddingHorizontal: 16,
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: theme.border,
      }}
    >
      <Icon name={icon} size={20} color={theme.text} />
      <Text style={{ color: theme.text, fontWeight: "600", flex: 1 }}>{label}</Text>
      {badge != null ? (
        <View style={{ backgroundColor: theme.brand, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>{badge}</Text>
        </View>
      ) : null}
      <Icon name="viewAll" size={18} color={theme.muted} />
    </Pressable>
  );
}
