import { useState } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { endpoints, useApiClient, type Job } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { jobOutcome, type JobOutcome } from "./libraryQueries";
import { LibraryCard, ProgressBar, SmallButton } from "./parts";

type ScanKind = "scan" | "full";

const OUTCOME_KEY: Record<JobOutcome, string> = {
  queued: "libraryScreen.scanQueued",
  running: "libraryScreen.scanRunning",
  completed: "libraryScreen.scanDone",
  failed: "libraryScreen.scanFailed",
  cancelled: "libraryScreen.scanCancelled",
};

export function ScanCard({
  jobs,
  disabled,
  note,
  folder,
  onStarted,
}: {
  jobs: readonly Job[];
  disabled: boolean;
  note: string | null;
  folder?: string | null;
  onStarted: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const pushToast = useToastStore((s) => s.push);
  const [followed, setFollowed] = useState<string | null>(null);
  const [starting, setStarting] = useState<ScanKind | null>(null);
  const job = followed ? jobs.find((j) => j.job_id === followed) : undefined;
  const outcome = job ? jobOutcome(job) : null;
  const target = job?.progress_target ?? 0;
  const current = job?.progress_current ?? 0;

  const start = async (kind: ScanKind) => {
    setStarting(kind);
    try {
      const result = await (kind === "scan" ? endpoints.scanPhotos(client) : endpoints.fullScanPhotos(client));
      if (result.job_id) setFollowed(result.job_id);
      if (result.already_running) pushToast({ level: "info", message: t("common.jobAlreadyRunning") });
      onStarted();
    } catch {
      pushToast({ level: "error", message: t("libraryScreen.startError") });
    } finally {
      setStarting(null);
    }
  };

  return (
    <LibraryCard title={t("libraryScreen.scanTitle")} testID="library-scan">
      {folder ? (
        <Text testID="library-scan-folder" selectable numberOfLines={2} style={{ color: theme.muted, fontSize: 13 }}>
          {folder}
        </Text>
      ) : null}
      {note ? (
        <Text testID="library-scan-blocked" style={{ color: theme.warning, fontSize: 12 }}>
          {note}
        </Text>
      ) : null}
      <View style={{ flexDirection: "row", gap: 10, marginTop: 4 }}>
        <SmallButton
          testID="library-scan-button"
          label={t("libraryScreen.scan")}
          filled
          disabled={disabled}
          busy={starting === "scan"}
          onPress={() => void start("scan")}
        />
        <SmallButton
          testID="library-full-scan-button"
          label={t("libraryScreen.fullScan")}
          disabled={disabled}
          busy={starting === "full"}
          onPress={() => void start("full")}
        />
      </View>
      {followed ? (
        <View testID="library-scan-progress" style={{ gap: 6, marginTop: 4 }}>
          <Text testID="library-scan-status" style={{ color: outcome === "failed" ? theme.danger : theme.text, fontSize: 13 }}>
            {outcome ? t(OUTCOME_KEY[outcome], { current, target }) : t("libraryScreen.scanStarting")}
          </Text>
          {outcome === "running" && target > 0 ? <ProgressBar current={current} target={target} testID="library-scan-bar" /> : null}
        </View>
      ) : null}
    </LibraryCard>
  );
}
