import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useUserSelfDetailsQuery, useWorkerAvailabilityQuery } from "@librephotos/api-client";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { useTheme } from "@/theme";
import { CountsCard } from "./CountsCard";
import { JobsCard } from "./JobsCard";
import { LibraryActionsCard } from "./LibraryActionsCard";
import { ProcessingCard } from "./ProcessingCard";
import { ScanCard } from "./ScanCard";
import { useLibraryJobs, useRefreshJobs } from "./libraryQueries";

export function LibraryScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const isOnline = useOnlineStatus();
  const userId = useAuthStore((s) => s.userId);
  const user = useUserSelfDetailsQuery(userId ?? undefined);
  const isAdmin = user.data?.is_superuser === true;
  const [everyone, setEveryone] = useState(false);
  const showEveryone = isAdmin && everyone;
  const mineJobs = useLibraryJobs(true, isOnline);
  const shownJobs = useLibraryJobs(!showEveryone, isOnline);
  const worker = useWorkerAvailabilityQuery({ enabled: isOnline });
  const refresh = useRefreshJobs();

  const workerKnown = isOnline && worker.data !== undefined;
  const workerUp = worker.data?.status === true;
  const busy = workerKnown && worker.data?.queue_can_accept_job === false;
  let blockedReason: string | null = null;
  if (!isOnline) blockedReason = t("libraryScreen.offline");
  else if (busy) blockedReason = t("libraryScreen.busy");

  let scanNote: string | null = null;
  if (user.data && !user.data.scan_directory) {
    scanNote = isAdmin ? t("libraryScreen.noScanDirectoryAdmin") : t("libraryScreen.noScanDirectory");
  }

  let workerColor = theme.muted;
  let workerText = t("libraryScreen.workerUnknown");
  if (workerKnown && !workerUp) {
    workerColor = "#dc2626";
    workerText = t("libraryScreen.workerDown");
  } else if (workerKnown && busy) {
    workerColor = "#eab308";
    workerText = t("libraryScreen.workerBusy");
  } else if (workerKnown) {
    workerColor = "#16a34a";
    workerText = t("libraryScreen.workerUp");
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={t("libraryScreen.title")} fallback="/profile" testID="library" />
      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 32, gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View testID="worker-indicator" style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: workerColor }} />
          <Text testID="worker-status" style={{ color: theme.text }}>
            {workerText}
          </Text>
        </View>
        {blockedReason ? (
          <Text testID="library-blocked" style={{ color: theme.muted, fontSize: 13 }}>
            {blockedReason}
          </Text>
        ) : null}
        <CountsCard enabled={isOnline} blockedReason={blockedReason} onStarted={refresh} />
        <ScanCard jobs={mineJobs.data?.results ?? []} disabled={blockedReason !== null || scanNote !== null} note={scanNote} onStarted={refresh} />
        <ProcessingCard enabled={isOnline} blockedReason={blockedReason} onStarted={refresh} />
        <LibraryActionsCard blockedReason={blockedReason} onStarted={refresh} />
        <JobsCard
          jobs={shownJobs.data?.results ?? []}
          loading={shownJobs.isLoading}
          failed={shownJobs.isError}
          isAdmin={isAdmin}
          everyone={showEveryone}
          onEveryoneChange={setEveryone}
          isOnline={isOnline}
          onChanged={refresh}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
