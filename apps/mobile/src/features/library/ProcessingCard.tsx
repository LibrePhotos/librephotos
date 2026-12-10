import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  endpoints,
  PROCESSING_STAGE_KEYS,
  useApiClient,
  type JobAlreadyRunning,
  type JobStartedResponse,
  type ProcessingStage,
  type ProcessingStageKey,
} from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { hasFailed, isWaiting, useProcessingStatus } from "./libraryQueries";
import { LibraryCard, LoadFailed, ProgressBar, SmallButton } from "./parts";

type KnownStage = ProcessingStage & { key: ProcessingStageKey };

const FAILED = "#dc2626";

function isKnownStage(stage: ProcessingStage): stage is KnownStage {
  return PROCESSING_STAGE_KEYS.some((key) => key === stage.key);
}

export function isStageDone(stage: ProcessingStage): boolean {
  return stage.remaining === 0 && stage.running_job === null;
}

function useStart(onStarted: () => void): [boolean, (start: () => Promise<JobStartedResponse | JobAlreadyRunning>) => Promise<void>] {
  const { t } = useTranslation();
  const pushToast = useToastStore((s) => s.push);
  const [starting, setStarting] = useState(false);
  const run = async (start: () => Promise<JobStartedResponse | JobAlreadyRunning>) => {
    setStarting(true);
    try {
      const result = await start();
      if ("already_running" in result && result.already_running) pushToast({ level: "info", message: t("common.jobAlreadyRunning") });
      onStarted();
    } catch {
      pushToast({ level: "error", message: t("libraryScreen.startError") });
    } finally {
      setStarting(false);
    }
  };
  return [starting, run];
}

export function ProcessingCard({
  isOnline,
  blockedReason,
  uploadOnly,
  queuedJobIds,
  onStarted,
}: {
  isOnline: boolean;
  blockedReason: string | null;
  uploadOnly: boolean;
  queuedJobIds: ReadonlySet<string>;
  onStarted: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const status = useProcessingStatus(isOnline);
  const [expanded, setExpanded] = useState(false);
  const stages = (status.data?.stages ?? []).filter(isKnownStage);
  const done = stages.filter(isStageDone).length;
  const allDone = done === stages.length;

  if (status.data?.photo_count === 0) return null;

  return (
    <LibraryCard
      title={t("libraryScreen.processingTitle")}
      testID="library-processing"
      right={
        status.data ? (
          <Text testID="processing-stages-done" style={{ color: theme.muted, fontSize: 12 }}>
            {t("libraryScreen.stagesDone", { done, total: stages.length })}
          </Text>
        ) : null
      }
    >
      {isWaiting(status) ? <ActivityIndicator color={theme.brand} /> : null}
      {hasFailed(status) ? <LoadFailed testID="library-processing-failed" isOnline={isOnline} onRetry={() => void status.refetch()} /> : null}
      {status.data && allDone && !expanded ? (
        <AllDoneLine stages={stages} onShow={() => setExpanded(true)} />
      ) : null}
      {status.data && (!allDone || expanded) ? (
        <>
          <Text style={{ color: theme.muted, fontSize: 13 }}>{t("libraryScreen.processingIntro")}</Text>
          {stages.map((stage) => (
            <StageRow key={stage.key} stage={stage} queued={stage.running_job !== null && queuedJobIds.has(stage.running_job.job_id)} blockedReason={blockedReason} uploadOnly={uploadOnly} onStarted={onStarted} />
          ))}
          {allDone ? <SmallButton testID="processing-hide-details" label={t("libraryScreen.hideDetails")} onPress={() => setExpanded(false)} disabled={false} /> : null}
        </>
      ) : null}
    </LibraryCard>
  );
}

function AllDoneLine({ stages, onShow }: { stages: readonly KnownStage[]; onShow: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const unmatched = stages.reduce((total, stage) => total + stage.unmatched, 0);
  return (
    <View testID="processing-all-done" style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Icon name="check" size={20} color="#16a34a" />
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontWeight: "600" }}>{t("libraryScreen.allDone")}</Text>
        <Text style={{ color: theme.muted, fontSize: 12 }}>{t("libraryScreen.allDoneDescription")}</Text>
        {unmatched > 0 ? <Text style={{ color: theme.muted, fontSize: 12 }}>{t("libraryScreen.unmatched", { count: unmatched })}</Text> : null}
      </View>
      <SmallButton testID="processing-show-details" label={t("libraryScreen.showDetails")} onPress={onShow} disabled={false} />
    </View>
  );
}

function stageStatus(stage: KnownStage, queued: boolean, t: (key: string, options?: Record<string, unknown>) => string): string {
  const running = stage.running_job;
  if (running && queued) return t("libraryScreen.stageQueued");
  if (running) {
    return running.progress_target === 0
      ? t("libraryScreen.stageStarting")
      : t("libraryScreen.stageRunning", { done: running.progress_current, total: running.progress_target });
  }
  if (stage.remaining === 0) return t("libraryScreen.stageDone");
  return t(`libraryScreen.stage.${stage.key}.left`, { count: stage.remaining });
}

function lastRunFailure(stage: KnownStage, t: (key: string, options?: Record<string, unknown>) => string): string | null {
  const run = stage.last_run;
  if (run === null || stage.running_job !== null) return null;
  if (run.error_count > 0) return t("libraryScreen.stageFailures", { count: run.error_count });
  return run.failed ? t("libraryScreen.lastRunFailed") : null;
}

function StageRow({
  stage,
  queued,
  blockedReason,
  uploadOnly,
  onStarted,
}: {
  stage: KnownStage;
  queued: boolean;
  blockedReason: string | null;
  uploadOnly: boolean;
  onStarted: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const [starting, run] = useStart(onStarted);
  const [retrying, retry] = useStart(onStarted);
  const running = stage.running_job;
  const failure = lastRunFailure(stage, t);
  const showUploadNote = uploadOnly && stage.key === "face_detection" && stage.remaining > 0;

  return (
    <View testID={`stage-${stage.key}`} style={{ borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 8, gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontWeight: "600" }}>{t(`libraryScreen.stage.${stage.key}.title`)}</Text>
          <Text style={{ color: theme.muted, fontSize: 12 }}>
            {showUploadNote ? t("libraryScreen.uploadFaceNote") : t(`libraryScreen.stage.${stage.key}.description`)}
          </Text>
          <Text
            testID={`stage-${stage.key}-status`}
            style={{ color: running ? theme.brand : stage.remaining === 0 ? theme.muted : theme.text, fontSize: 12, marginTop: 2, fontWeight: running || stage.remaining === 0 ? "400" : "600" }}
          >
            {stageStatus(stage, queued, t)}
          </Text>
          {stage.unmatched > 0 && !running ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <Text testID={`stage-${stage.key}-unmatched`} style={{ color: theme.muted, fontSize: 12 }}>
                {t("libraryScreen.unmatched", { count: stage.unmatched })}
              </Text>
              <Pressable
                testID={`stage-${stage.key}-retry`}
                accessibilityRole="button"
                disabled={blockedReason !== null || retrying}
                onPress={() => void retry(() => endpoints.retryUnmatchedFaces(client))}
                hitSlop={8}
              >
                <Text style={{ color: theme.brand, fontSize: 12, fontWeight: "600", opacity: blockedReason !== null ? 0.5 : 1 }}>
                  {t("libraryScreen.tryAgain")}
                </Text>
              </Pressable>
            </View>
          ) : null}
          {failure ? (
            <Text testID={`stage-${stage.key}-failed`} style={{ color: FAILED, fontSize: 12 }}>
              {failure}
            </Text>
          ) : null}
        </View>
        {!running && !isStageDone(stage) ? (
          <SmallButton
            testID={`stage-${stage.key}-run`}
            label={t("libraryScreen.runNow")}
            disabled={blockedReason !== null}
            busy={starting}
            onPress={() => void run(() => endpoints.runProcessingStage(client, stage.key))}
          />
        ) : null}
      </View>
      {running && running.progress_target > 0 ? <ProgressBar current={running.progress_current} target={running.progress_target} /> : null}
    </View>
  );
}
