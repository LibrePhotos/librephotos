import { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  endpoints,
  PROCESSING_STAGE_KEYS,
  useApiClient,
  type ProcessingStage,
  type ProcessingStageKey,
} from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { useProcessingStatus } from "./libraryQueries";
import { LibraryCard, ProgressBar, SmallButton } from "./parts";

type KnownStage = ProcessingStage & { key: ProcessingStageKey };

function isKnownStage(stage: ProcessingStage): stage is KnownStage {
  return PROCESSING_STAGE_KEYS.some((key) => key === stage.key);
}

function isStageDone(stage: ProcessingStage): boolean {
  return stage.remaining === 0 && stage.running_job === null;
}

export function ProcessingCard({
  enabled,
  blockedReason,
  onStarted,
}: {
  enabled: boolean;
  blockedReason: string | null;
  onStarted: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const status = useProcessingStatus(enabled);
  const stages = (status.data?.stages ?? []).filter(isKnownStage);
  const done = stages.filter(isStageDone).length;

  if (status.data?.photo_count === 0) return null;

  return (
    <LibraryCard
      title={t("libraryScreen.processingTitle")}
      testID="library-processing"
      right={
        status.data ? (
          <Text style={{ color: theme.muted, fontSize: 12 }}>{t("libraryScreen.stagesDone", { done, total: stages.length })}</Text>
        ) : null
      }
    >
      {status.isLoading ? <ActivityIndicator color={theme.brand} /> : null}
      {status.isError ? <Text style={{ color: theme.muted }}>{t("common.offlineHint")}</Text> : null}
      {status.data ? (
        <Text style={{ color: theme.muted, fontSize: 13 }}>
          {done === stages.length
            ? t("libraryScreen.allDone", { count: status.data.photo_count })
            : t("libraryScreen.processingIntro", { count: status.data.photo_count })}
        </Text>
      ) : null}
      {stages.map((stage) => (
        <StageRow key={stage.key} stage={stage} blockedReason={blockedReason} onStarted={onStarted} />
      ))}
    </LibraryCard>
  );
}

function StageRow({ stage, blockedReason, onStarted }: { stage: KnownStage; blockedReason: string | null; onStarted: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const pushToast = useToastStore((s) => s.push);
  const [starting, setStarting] = useState(false);
  const running = stage.running_job;

  const run = async () => {
    setStarting(true);
    try {
      const result = await endpoints.runProcessingStage(client, stage.key);
      if ("already_running" in result && result.already_running) pushToast({ level: "info", message: t("common.jobAlreadyRunning") });
      onStarted();
    } catch {
      pushToast({ level: "error", message: t("libraryScreen.startError") });
    } finally {
      setStarting(false);
    }
  };

  let status: string;
  if (running) {
    status =
      running.progress_target === 0
        ? t("libraryScreen.stageStarting")
        : t("libraryScreen.stageRunning", { done: running.progress_current, total: running.progress_target });
  } else if (stage.remaining === 0) {
    status = t("libraryScreen.stageDone");
  } else {
    status = t(`libraryScreen.stage.${stage.key}.left`, { count: stage.remaining });
  }
  const failures = !running && stage.last_run && stage.last_run.error_count > 0 ? stage.last_run.error_count : 0;

  return (
    <View testID={`stage-${stage.key}`} style={{ borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 8, gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontWeight: "600" }}>{t(`libraryScreen.stage.${stage.key}.title`)}</Text>
          <Text style={{ color: theme.muted, fontSize: 12 }}>{t(`libraryScreen.stage.${stage.key}.description`)}</Text>
          <Text testID={`stage-${stage.key}-status`} style={{ color: running ? theme.brand : theme.text, fontSize: 12, marginTop: 2 }}>
            {status}
          </Text>
          {failures > 0 ? (
            <Text style={{ color: "#dc2626", fontSize: 12 }}>{t("libraryScreen.stageFailures", { count: failures })}</Text>
          ) : null}
        </View>
        {!running && !isStageDone(stage) ? (
          <SmallButton
            testID={`stage-${stage.key}-run`}
            label={t("libraryScreen.runNow")}
            disabled={blockedReason !== null}
            busy={starting}
            onPress={() => void run()}
          />
        ) : null}
      </View>
      {running && running.progress_target > 0 ? <ProgressBar current={running.progress_current} target={running.progress_target} /> : null}
    </View>
  );
}
