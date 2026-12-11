/**
 * Sync status screen (doc 03 §8) — Settings → Sync status. Shows, live:
 *   - the **work queue**: what is running now, how deep each kind is, and every
 *     failure with its own reason
 *   - the **pipeline**: each stage's progress against a real, fixed total
 *   - per-entity cursor / last-run / progress table (from sync_state)
 *   - local mirror counts (from the mirror tables)
 *   - the structured sync log (ring buffer), with an "export logs" action
 *   - a "Repair sync" button (wipe + reseed)
 *
 * The first two sections are the answer to the question the device run could
 * not answer: *which stage is running, how far along is it, and what is
 * blocking it.* Under the old sequential driver none of that was observable —
 * the pipeline's only state was the JS call stack.
 *
 * Everything is read from SQLite via live queries, so the tables update as the
 * worker settles each job. `run.ts` (which imports app singletons) is loaded
 * lazily on button press, keeping this component's static module graph
 * test-friendly.
 */
import { useCallback, useState } from "react";
import { Alert, Pressable, ScrollView, Share, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import { useDb, useReactiveQuery } from "@/db/provider";
import {
  allSyncState,
  EMPTY_LOCAL_COUNTS,
  localCounts,
  recentSyncLog,
  type LocalCounts,
  type SyncLogRow,
  type SyncStateRow,
} from "@librephotos/local-db";
import { discardParkedOutbox, EMPTY_OUTBOX_SUMMARY, outboxSummary, retryParkedOutbox, type OutboxSummary } from "@/mutations/outbox";
import { useAuthStore } from "@/stores/auth";
import { useSyncStore } from "@/stores/sync";
import { useToastStore } from "@/stores/toasts";
import { askForPhotoAccess } from "@/features/backup/photoAccess";
import { Card, ValueRow } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useTheme } from "@/theme";
import { repair, runSync } from "@/sync/run";
import { retryFailedJobs } from "@/sync/jobs/queue";
import { EMPTY_JOB_QUEUE_SNAPSHOT, jobQueueSnapshot, syncStages, type StageProgress } from "@/sync/jobs/status";
import type { JobKind } from "@/sync/jobs/types";
import { groupFailures, problemFixesInSettings, problemOf } from "./syncProblems";

const ENTITY_LABEL_KEY: Record<string, string> = {
  photo: "sync.updating.photo",
  person: "sync.updating.person",
  user_album: "sync.updating.user_album",
  auto_album: "sync.updating.auto_album",
  thing_album: "sync.updating.thing_album",
  place_album: "sync.updating.place_album",
  tag_album: "sync.updating.tag_album",
  sharing: "sync.updating.sharing",
};

const ENTITY_NAME_KEY: Record<string, string> = {
  photo: "stats.photos",
  person: "stats.people",
  user_album: "stats.albums",
  auto_album: "sync.entityEvents",
  thing_album: "stats.things",
  place_album: "stats.places",
  tag_album: "sync.entityTags",
  sharing: "account.sharing",
};

const ALL_FAILURES = 1000;

/** Human names for the job kinds, so the queue reads as work, not as enum values. */
const JOB_LABEL_KEY: Record<JobKind, string> = {
  outbox_replay: "sync.jobKindOutboxReplay",
  reseed_check: "sync.jobKindReseedCheck",
  remote_delta: "sync.jobKindRemoteDelta",
  device_scan: "sync.jobKindDeviceScan",
  hash_batch: "sync.jobKindHashBatch",
  upload_asset: "sync.jobKindUploadAsset",
  thumb_prefetch: "sync.jobKindThumbPrefetch",
  integrity_check: "sync.jobKindIntegrityCheck",
};

const STAGE_LABEL_KEY: Record<StageProgress["stage"], string> = {
  remote: "sync.stageRemote",
  scan: "sync.stageScan",
  hash: "sync.stageHash",
  upload: "sync.stageUpload",
  thumbs: "sync.stageThumbs",
};

function fmtTime(ms: number | null | undefined): string {
  if (!ms) return "—";
  try {
    return new Date(ms).toLocaleString();
  } catch {
    return String(ms);
  }
}

export function SyncStatusScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const db = useDb();
  const userId = useAuthStore((s) => s.userId);

  const { data: states } = useReactiveQuery(["sync-state"], (d) => allSyncState(d), [] as SyncStateRow[], { tables: ["sync_state"] });
  const { data: logs } = useReactiveQuery(["sync-log", 100], (d) => recentSyncLog(d, 100), [] as SyncLogRow[], { tables: ["sync_log"] });
  const { data: counts } = useReactiveQuery(["local-counts"], (d) => localCounts(d), EMPTY_LOCAL_COUNTS);
  const { data: outbox } = useReactiveQuery(["outbox-summary"], (d) => outboxSummary(d), EMPTY_OUTBOX_SUMMARY, { tables: ["outbox"] });
  const { data: queue } = useReactiveQuery(["job-queue-snapshot", ALL_FAILURES], (d) => jobQueueSnapshot(d, ALL_FAILURES), EMPTY_JOB_QUEUE_SNAPSHOT, { tables: ["job_queue"] });
  const { data: stages } = useReactiveQuery(["sync-stages"], (d) => syncStages(d), [] as StageProgress[]);

  const running = useSyncStore((s) => s.running);
  const progress = useSyncStore((s) => s.progress);
  const lastError = useSyncStore((s) => s.lastError);
  const pushToast = useToastStore((s) => s.push);

  const [busy, setBusy] = useState(false);
  const [showDetails, setShowDetails] = useState(false);
  const insets = useSafeAreaInsets();
  const problems = groupFailures(queue.failures);

  const showDetail = useCallback(
    (title: string, detail: string) =>
      Alert.alert(title, detail, [
        { text: t("common.close"), style: "cancel" },
        { text: t("sync.copyDetails"), onPress: () => void Clipboard.setStringAsync(detail) },
      ]),
    [t]
  );

  const onRetryJobs = useCallback(async () => {
    await retryFailedJobs(db);
    setBusy(true);
    try {
      await runSync(db, { userId, reason: "manual" });
    } finally {
      setBusy(false);
    }
  }, [db, userId]);

  const onAllowAccess = useCallback(async () => {
    try {
      if (await askForPhotoAccess()) await onRetryJobs();
    } catch {
      pushToast({ level: "error", message: t("backup.accessUnavailable") });
    }
  }, [onRetryJobs, pushToast, t]);

  const onRetryOutbox = useCallback(async () => {
    await retryParkedOutbox(db);
    setBusy(true);
    try {
      await runSync(db, { userId, reason: "manual" });
    } finally {
      setBusy(false);
    }
  }, [db, userId]);

  const onDiscardOutbox = useCallback(async () => {
    await discardParkedOutbox(db);
    setBusy(true);
    try {
      await runSync(db, { userId, reason: "manual" });
    } finally {
      setBusy(false);
    }
  }, [db, userId]);

  const onRepair = useCallback(async () => {
    setBusy(true);
    try {
      await repair(db, userId);
    } finally {
      setBusy(false);
    }
  }, [db, userId]);

  const onSyncNow = useCallback(async () => {
    setBusy(true);
    try {
      await runSync(db, { userId, reason: "manual" });
    } finally {
      setBusy(false);
    }
  }, [db, userId]);

  const onExport = useCallback(async () => {
    const lines = logs.map(
      (l) =>
        `${fmtTime(l.ts)}\t${l.level}\t${l.op ?? ""}\t${l.entity ?? ""}\t` +
        `applied=${l.applied ?? ""}\tdeleted=${l.deleted ?? ""}\t${l.message ?? ""}`
    );
    const header = "LibrePhotos mobile — sync log export";
    await Share.share({ message: [header, ...lines].join("\n") });
  }, [logs]);

  const byEntity = new Map(states.map((s) => [s.entity, s]));
  const orderedEntities = Object.keys(ENTITY_LABEL_KEY);
  const problemCount = problems.reduce((sum, group) => sum + group.count, 0);
  const accessOnly = problems.length > 0 && problems.every((group) => problemFixesInSettings(group.problem));
  const topProblem = problems.length > 0 ? problems.reduce((top, group) => (group.count > top.count ? group : top)) : undefined;
  const showProgress = running && progress != null && progress.total > 0;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={t("sync.title")} fallback="/profile" testID="sync-status-title" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 12 }}>

        <Card testID="sync-live">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Icon
              name={running ? "sync" : problemCount > 0 ? "alert" : "checkCircle"}
              size={20}
              color={running ? theme.brand : problemCount > 0 ? theme.warning : theme.brand}
            />
            <Text testID="sync-headline" style={{ color: theme.text, fontSize: 16, fontWeight: "600", flex: 1 }}>
              {running
                ? t("sync.running")
                : accessOnly
                  ? t("sync.pausedNoAccess")
                  : topProblem
                    ? t(`sync.problem.${topProblem.problem}`)
                    : t("sync.idle")}
            </Text>
          </View>
          {showProgress ? (
            <>
              <View style={{ height: 4, backgroundColor: theme.border, borderRadius: 2, overflow: "hidden" }}>
                <View
                  testID="sync-progress-bar"
                  style={{
                    height: 4,
                    width: `${Math.min(100, Math.max(2, Math.round((progress.current / progress.total) * 100)))}%`,
                    backgroundColor: theme.brand,
                  }}
                />
              </View>
              <Text style={{ color: theme.muted, fontSize: 13 }}>
                {`${ENTITY_LABEL_KEY[progress.entity] ? t(ENTITY_LABEL_KEY[progress.entity]) : progress.entity} · ${t("sync.stageProgress", { done: progress.current, total: progress.total })}`}
              </Text>
            </>
          ) : null}
          {lastError && !running ? (
            <Pressable testID="sync-error" accessibilityRole="button" onPress={() => showDetail(t("sync.title"), lastError)}>
              <Text style={{ color: theme.danger, fontSize: 13 }}>{t(`sync.problem.${problemOf(lastError)}`)}</Text>
            </Pressable>
          ) : null}
          {problemCount === 0 ? (
            <ActionButton testID="sync-now-button" label={t("sync.syncNow")} onPress={onSyncNow} disabled={busy || running} theme={theme} />
          ) : null}
        </Card>

        {problems.length > 0 ? (
          <Card title={t("sync.queueFailures")} right={<Text testID="sync-problem-count" style={{ color: theme.danger, fontWeight: "700" }}>{problemCount}</Text>} testID="sync-queue-failures">
            {problems.map((group) => (
              <Pressable
                key={group.key}
                testID={`sync-problem-${group.jobKind}-${group.problem}`}
                accessibilityRole="button"
                onPress={() => showDetail(t(JOB_LABEL_KEY[group.jobKind] ?? group.jobKind), group.detail)}
                style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48 }}
              >
                <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: group.terminal ? theme.danger : theme.warning }} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: theme.text }} numberOfLines={1}>
                    {t(`sync.problem.${group.problem}`)}
                  </Text>
                  <Text style={{ color: theme.muted, fontSize: 13 }} numberOfLines={1}>
                    {group.terminal ? t(JOB_LABEL_KEY[group.jobKind] ?? group.jobKind) : `${t(JOB_LABEL_KEY[group.jobKind] ?? group.jobKind)} · ${t("sync.queueWaiting")}`}
                  </Text>
                </View>
                {group.count > 1 ? <Text style={{ color: theme.muted }}>{`×${group.count}`}</Text> : null}
                <Icon name="info" size={18} color={theme.muted} />
              </Pressable>
            ))}
            <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
              {problems.some((group) => problemFixesInSettings(group.problem)) ? (
                <ActionButton testID="sync-open-settings" label={t("sync.allowAccess")} onPress={() => void onAllowAccess()} theme={theme} primary />
              ) : null}
              {accessOnly ? null : (
                <ActionButton
                  testID="sync-queue-retry-button"
                  label={t("sync.queueRetry")}
                  onPress={onRetryJobs}
                  disabled={busy || running}
                  theme={theme}
                />
              )}
            </View>
          </Card>
        ) : null}

        {outbox.total > 0 ? <OutboxCard outbox={outbox} busy={busy || running} onRetry={onRetryOutbox} onDiscard={onDiscardOutbox} /> : null}

        <Pressable
          testID="sync-details-toggle"
          accessibilityRole="button"
          accessibilityState={{ expanded: showDetails }}
          onPress={() => setShowDetails((v) => !v)}
          style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44 }}
        >
          <Text style={{ color: theme.brand, fontWeight: "600" }}>{showDetails ? t("sync.hideDetails") : t("sync.showDetails")}</Text>
          <Icon name={showDetails ? "collapse" : "expand"} size={16} color={theme.brand} />
        </Pressable>

        {showDetails ? (
          <>
            {outbox.total === 0 ? <OutboxCard outbox={outbox} busy={busy || running} onRetry={onRetryOutbox} onDiscard={onDiscardOutbox} /> : null}

            <Card title={t("sync.queue")} testID="sync-queue">
              <Text testID="sync-queue-depth" style={{ color: theme.muted, fontSize: 13 }}>
                {queue.totals.pending + queue.totals.running === 0
                  ? t("sync.queueIdle")
                  : t("sync.queueDepth", {
                      pending: queue.totals.pending,
                      running: queue.totals.running,
                    })}
              </Text>
              {queue.inFlight.map((job) => (
                <Text key={job.id} testID={`sync-queue-inflight-${job.kind}`} style={{ color: theme.text }}>
                  {t("sync.queueRunning", { kind: t(JOB_LABEL_KEY[job.kind] ?? job.kind) })}
                </Text>
              ))}
              {queue.depth
                .filter((d) => d.pending + d.running > 0)
                .map((d) => (
                  <ValueRow
                    key={d.kind}
                    testID={`sync-queue-kind-${d.kind}`}
                    label={t(JOB_LABEL_KEY[d.kind] ?? d.kind)}
                    value={String(d.pending + d.running)}
                  />
                ))}
            </Card>

            {stages.length > 0 ? (
              <Card title={t("sync.stages")} testID="sync-stages">
                {stages.map((stage) => (
                  <View key={stage.stage} testID={`sync-stage-${stage.stage}`} style={{ gap: 4, paddingVertical: 4 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text style={{ color: theme.text, fontWeight: stage.active ? "700" : "400" }}>{t(STAGE_LABEL_KEY[stage.stage])}</Text>
                      <Text testID={`sync-stage-progress-${stage.stage}`} style={{ color: theme.muted }}>
                        {(stage.total === 0
                          ? t("sync.stageNothing")
                          : t("sync.stageProgress", { done: stage.done, total: stage.total })) +
                          (stage.stuck > 0 ? ` · ${t("sync.stageStuck", { count: stage.stuck })}` : "")}
                      </Text>
                    </View>
                    {stage.total > 0 ? (
                      <View style={{ height: 4, backgroundColor: theme.border, borderRadius: 2, overflow: "hidden" }}>
                        <View
                          testID={`sync-stage-bar-${stage.stage}`}
                          style={{
                            height: 4,
                            width: `${Math.min(100, Math.round((stage.done / stage.total) * 100))}%`,
                            backgroundColor: theme.brand,
                          }}
                        />
                      </View>
                    ) : null}
                  </View>
                ))}
              </Card>
            ) : null}

            <Card title={t("sync.entities")} testID="sync-entities">
              {orderedEntities.map((entity) => {
                const s = byEntity.get(entity);
                const countKey = COUNT_FOR_ENTITY[entity];
                const count = countKey ? counts[countKey] : undefined;
                return (
                  <View key={entity} testID={`sync-entity-${entity}`} style={{ paddingVertical: 4, gap: 2 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                      <Text style={{ color: theme.text }}>{t(ENTITY_NAME_KEY[entity])}</Text>
                      <Text style={{ color: theme.muted }}>{count != null ? String(count) : (s?.status ?? "—")}</Text>
                    </View>
                    <Text style={{ color: theme.muted, fontSize: 12 }}>
                      {t("sync.lastRun")}: {fmtTime(s?.last_full_sync)}
                      {s && s.progress_total > 0 && s.status === "running" ? ` · ${s.progress_current}/${s.progress_total}` : ""}
                    </Text>
                  </View>
                );
              })}
            </Card>

            <View style={{ flexDirection: "row", gap: 12 }}>
              {problemCount > 0 ? (
                <ActionButton testID="sync-now-button" label={t("sync.syncNow")} onPress={onSyncNow} disabled={busy || running} theme={theme} />
              ) : null}
              <ActionButton testID="sync-export-button" label={t("sync.exportLogs")} onPress={onExport} disabled={logs.length === 0} theme={theme} />
            </View>
            <ActionButton
              testID="sync-repair-button"
              label={t("sync.repair")}
              onPress={onRepair}
              disabled={busy || running}
              theme={theme}
              danger
            />

            <Card title={t("sync.log")} testID="sync-log">
              {logs.length === 0 ? (
                <Text testID="sync-log-empty" style={{ color: theme.muted, fontSize: 13 }}>
                  {t("sync.logEmpty")}
                </Text>
              ) : (
                logs.map((l) => (
                  <Text
                    key={l.id}
                    testID={`sync-log-${l.id}`}
                    numberOfLines={2}
                    style={{ color: l.level === "error" ? theme.danger : theme.muted, fontSize: 12 }}
                  >
                    {fmtTime(l.ts)} · {l.op ?? ""}
                    {l.entity ? `/${l.entity}` : ""} · {l.message ?? ""}
                    {l.applied != null ? ` (+${l.applied}${l.deleted ? `/-${l.deleted}` : ""})` : ""}
                  </Text>
                ))
              )}
            </Card>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function OutboxCard({
  outbox,
  busy,
  onRetry,
  onDiscard,
}: {
  outbox: OutboxSummary;
  busy: boolean;
  onRetry: () => void;
  onDiscard: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <Card
      title={t("sync.outbox")}
      testID="sync-outbox"
      right={
        outbox.total > 0 ? (
          <View testID="outbox-badge" style={{ backgroundColor: theme.brand, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 }}>
            <Text style={{ color: "#fff", fontSize: 12, fontWeight: "700" }}>{outbox.total}</Text>
          </View>
        ) : null
      }
    >
      <Text testID="outbox-summary" style={{ color: theme.muted, fontSize: 13 }}>
        {outbox.total === 0
          ? t("sync.allSynced")
          : t("sync.pendingCount", { count: outbox.total }) +
            (outbox.failed > 0 ? ` · ${t("backup.stateFailed")}: ${outbox.failed}` : "")}
      </Text>
      {outbox.parked > 0 ? (
        <View testID="outbox-parked" style={{ gap: 6 }}>
          <Text style={{ color: theme.danger, fontSize: 13 }}>{t("sync.outboxParked", { count: outbox.parked })}</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <ActionButton testID="outbox-parked-retry" label={t("common.retry")} onPress={onRetry} disabled={busy} theme={theme} />
            <ActionButton testID="outbox-parked-discard" label={t("sync.outboxDiscard")} onPress={onDiscard} disabled={busy} theme={theme} danger />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

const COUNT_FOR_ENTITY: Record<string, keyof LocalCounts | undefined> = {
  photo: "photos",
  person: "persons",
  user_album: "user_albums",
  auto_album: "auto_albums",
  thing_album: "thing_albums",
  place_album: "place_albums",
  tag_album: "tags",
  sharing: undefined,
};

function ActionButton({
  label,
  onPress,
  disabled,
  theme,
  danger,
  primary,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  theme: ReturnType<typeof useTheme>;
  danger?: boolean;
  primary?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      style={{
        flex: 1,
        opacity: disabled ? 0.5 : 1,
        backgroundColor: primary ? theme.brand : theme.background,
        borderColor: primary ? theme.brand : theme.border,
        borderWidth: 1,
        borderRadius: 10,
        paddingVertical: 12,
        alignItems: "center",
      }}
    >
      <Text style={{ color: primary ? "#fff" : danger ? theme.danger : theme.brand, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
