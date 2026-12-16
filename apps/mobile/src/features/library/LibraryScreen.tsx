import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useUserSelfDetailsQuery, useWorkerAvailabilityQuery, type JobDetail } from "@librephotos/api-client";
import { ScreenHeader } from "@/components/ScreenHeader";
import { CARD_RADIUS } from "@/components/Card";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { useAuthStore } from "@/stores/auth";
import { useTheme } from "@/theme";
import { CountsCard } from "./CountsCard";
import { JobsCard } from "./JobsCard";
import { LibraryActionsCard } from "./LibraryActionsCard";
import { ProcessingCard } from "./ProcessingCard";
import { ScanCard } from "./ScanCard";
import { ProgressBar } from "./parts";
import { hasFailed, isWaiting, useLibraryJobs, useRefreshJobs } from "./libraryQueries";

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

  const busy = isOnline && worker.data !== undefined && !worker.data.queue_can_accept_job;
  const workerJob = worker.data?.job_detail ?? null;
  let blockedReason: string | null = null;
  if (!isOnline) blockedReason = t("libraryScreen.offline");
  else if (busy) blockedReason = workerJob !== null && workerJob.started_at === null ? t("libraryScreen.busyQueued") : t("libraryScreen.busy");

  const queuedJobIds = new Set(
    [...(mineJobs.data?.results ?? []), ...(workerJob ? [workerJob] : [])].filter((job) => !job.finished && job.started_at === null).map((job) => job.job_id)
  );

  let scanNote: string | null = null;
  if (user.data && !user.data.scan_directory) {
    scanNote = isAdmin ? t("libraryScreen.noScanDirectoryAdmin") : t("libraryScreen.noScanDirectory");
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={t("libraryScreen.title")} fallback="/profile" testID="library" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32, gap: 12 }}>
        {busy ? <RunningJob job={workerJob} /> : null}
        {blockedReason ? (
          <Text testID="library-blocked" style={{ color: theme.muted, fontSize: 13 }}>
            {blockedReason}
          </Text>
        ) : null}
        <CountsCard isOnline={isOnline} blockedReason={blockedReason} onStarted={refresh} />
        <ScanCard jobs={mineJobs.data?.results ?? []} disabled={blockedReason !== null || scanNote !== null} note={scanNote} folder={user.data?.scan_directory} onStarted={refresh} />
        <ProcessingCard
          isOnline={isOnline}
          blockedReason={blockedReason}
          uploadOnly={user.data !== undefined && !user.data.scan_directory}
          queuedJobIds={queuedJobIds}
          onStarted={refresh}
        />
        <LibraryActionsCard blockedReason={blockedReason} onStarted={refresh} />
        <JobsCard
          jobs={shownJobs.data?.results ?? []}
          loading={isWaiting(shownJobs)}
          failed={hasFailed(shownJobs)}
          isAdmin={isAdmin}
          everyone={showEveryone}
          onEveryoneChange={setEveryone}
          isOnline={isOnline}
          onChanged={refresh}
          onRetry={() => void shownJobs.refetch()}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function RunningJob({ job }: { job: JobDetail | null }) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View testID="worker-job" style={{ backgroundColor: theme.card, borderRadius: CARD_RADIUS, padding: 16, gap: 6 }}>
      {job && job.started_at === null ? (
        <Text testID="worker-status" style={{ color: theme.text, fontWeight: "600" }}>
          {t("libraryScreen.workerQueued", { job: job.job_type_str })}
        </Text>
      ) : null}
      {job && job.started_at !== null ? (
        <>
          <Text testID="worker-status" style={{ color: theme.text, fontWeight: "600" }}>
            {t("libraryScreen.workerRunning", { job: job.job_type_str })}
          </Text>
          <ProgressBar current={job.progress_current} target={job.progress_target} />
          {job.progress_target > 0 ? (
            <Text style={{ color: theme.muted, fontSize: 12 }}>
              {t("libraryScreen.workerProgress", { current: job.progress_current, target: job.progress_target })}
            </Text>
          ) : null}
        </>
      ) : null}
      {job === null ? (
        <Text testID="worker-status" style={{ color: theme.text }}>
          {t("libraryScreen.workerBusy")}
        </Text>
      ) : null}
    </View>
  );
}
