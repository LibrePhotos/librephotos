import { useState } from "react";
import { Linking, Pressable, ScrollView, Text, View } from "react-native";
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
import { CARD_RADIUS } from "@/components/Card";
import { tellServerLoggedOut } from "@/features/auth/session";
import { useAuthStore } from "@/stores/auth";
import { groupFailures } from "@/features/sync/syncProblems";
import { useSettingsStore } from "@/stores/settings";
import { useReactiveQuery } from "@/db/provider";
import { pendingOutboxCount } from "@/mutations/outbox";
import { useTheme, type ThemeColors } from "@/theme";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { releasesForMenu, WHATS_NEW_RELEASES } from "@/features/whatsnew/releases";
import { useRunningTag } from "@/features/whatsnew/WhatsNewPrompt";
import { WhatsNewSheet } from "@/features/whatsnew/WhatsNewSheet";
import { libraryHref } from "@/features/photos/libraryViews";
import { OptionSheet } from "@/components/OptionSheet";
import { EMPTY_JOB_QUEUE_SNAPSHOT, jobQueueSnapshot } from "@/sync/jobs/status";

const DOCUMENTATION_LINK = "https://docs.librephotos.com";
const SUPPORT_LINK = "https://github.com/sponsors/derneuere";
const ALL_FAILURES = 1000;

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
  const { data: queue } = useReactiveQuery(["job-queue-snapshot", ALL_FAILURES], (db) => jobQueueSnapshot(db, ALL_FAILURES), EMPTY_JOB_QUEUE_SNAPSHOT, {
    tables: ["job_queue"],
  });
  const problemCount = groupFailures(queue.failures).length;
  const backup = useBackupState();
  const ring = backupRing(backup);
  const isAdmin = user.data?.is_superuser === true;

  const client = useApiClient();
  const [loggingOut, setLoggingOut] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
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

        <Pressable
          testID="account-backup-link"
          onPress={() => router.push("/profile/backup")}
          style={{ backgroundColor: theme.card, borderRadius: CARD_RADIUS, padding: 16, flexDirection: "row", alignItems: "center", gap: 12 }}
        >
          <Icon name="backup" size={24} color={ring.tone === "error" ? theme.danger : theme.brand} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.text, fontWeight: "700", fontSize: 16 }}>{t("account.backup")}</Text>
            <Text testID="account-backup-status" style={{ color: theme.muted, fontSize: 13, marginTop: 2 }}>
              {backupLine}
            </Text>
          </View>
          <Icon name="viewAll" size={18} color={theme.muted} />
        </Pressable>

        <StatsCard />

        <StorageRow enabled={isOnline} />

        <RewindEntry />

        <View style={{ backgroundColor: theme.card, borderRadius: CARD_RADIUS, overflow: "hidden" }}>
          <Row testID="profile-settings-link" icon="settings" label={t("account.settings")} href="/profile/settings" theme={theme} />
          <Row testID="profile-sharing-link" icon="sharing" label={t("account.sharing")} href="/sharing" theme={theme} />
          <Row testID="profile-faces-link" icon="faces" label={t("account.faces")} href="/profile/faces" theme={theme} />
          <Row testID="profile-library-link" icon="library" label={t("account.library")} href="/profile/library" theme={theme} />
          <Row testID="profile-trash-link" icon="trash" label={t("library.trash")} href={libraryHref("deleted")} theme={theme} />
          {problemCount > 0 || pending > 0 ? (
            <Row
              testID="sync-status-link"
              icon="sync"
              label={t("account.sync")}
              href="/profile/sync"
              badge={problemCount > 0 ? problemCount : pending}
              badgeColor={problemCount > 0 ? theme.danger : theme.brand}
              theme={theme}
            />
          ) : null}
          <Row
            testID="profile-whats-new-link"
            icon="sparkle"
            label={t("account.whatsNew")}
            onPress={() => setWhatsNewOpen(true)}
            theme={theme}
          />
          <Row testID="profile-about-link" icon="info" label={t("account.about")} onPress={() => setAboutOpen(true)} theme={theme} last />
        </View>

        <Pressable
          testID="logout-button"
          disabled={loggingOut}
          onPress={logOutHere}
          style={{ backgroundColor: theme.card, borderRadius: CARD_RADIUS, paddingVertical: 14, flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 8 }}
        >
          <Icon name="logout" size={18} color={theme.danger} />
          <Text style={{ color: theme.danger, fontWeight: "600" }}>{t("account.logout")}</Text>
        </Pressable>
      </ScrollView>
      <WhatsNewSheet
        visible={whatsNewOpen}
        releases={releasesForMenu(WHATS_NEW_RELEASES, runningTag, isAdmin)}
        onClose={() => setWhatsNewOpen(false)}
      />
      <OptionSheet
        visible={aboutOpen}
        title={runningTag ? t("account.aboutVersion", { version: runningTag }) : t("account.about")}
        testID="about-sheet"
        onClose={() => setAboutOpen(false)}
        options={[
          { key: "docs", icon: "file", label: t("account.documentation"), onPress: () => void Linking.openURL(DOCUMENTATION_LINK) },
          { key: "support", icon: "heart", label: t("account.supportUs"), onPress: () => void Linking.openURL(SUPPORT_LINK) },
        ]}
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
  badgeColor,
  theme,
  testID,
  last = false,
}: {
  label: string;
  icon: IconName;
  href?: Href;
  onPress?: () => void;
  badge?: number;
  badgeColor?: string;
  theme: ThemeColors;
  testID: string;
  last?: boolean;
}) {
  const router = useRouter();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={() => {
        if (onPress) onPress();
        else if (href) router.push(href);
      }}
      android_ripple={{ color: theme.border }}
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
        <View testID={`${testID}-badge`} style={{ backgroundColor: badgeColor ?? theme.brand, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>{badge}</Text>
        </View>
      ) : null}
      <Icon name="viewAll" size={18} color={theme.muted} />
    </Pressable>
  );
}
