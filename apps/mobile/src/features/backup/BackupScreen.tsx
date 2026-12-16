import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Linking, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useDb, useReactiveQuery } from "@/db/provider";
import { useAuthStore } from "@/stores/auth";
import { useSyncStore } from "@/stores/sync";
import { useToastStore } from "@/stores/toasts";
import { Card } from "@/components/Card";
import { Icon } from "@/components/Icon";
import { Toggle } from "@/components/Toggle";
import { ScreenHeader } from "@/components/ScreenHeader";
import { problemOf } from "@/features/sync/syncProblems";
import { askForLocationAccess, askForPhotoAccess } from "./photoAccess";
import { useTheme } from "@/theme";
import {
  DEFAULT_BACKUP_CONFIG,
  EMPTY_QUEUE_SUMMARY,
  forgetUploads,
  getBackupConfig,
  listBackupAlbums,
  queueList,
  queueSummary,
  releaseHeldUploads,
  requestMediaDiff,
  retryFailed,
  setAlbumBackupSelection,
  setBackupConfig,
  withdrawUnselectedUploads,
  type AlbumBackupRow,
  type QueueListRow,
} from "@librephotos/local-db";
import type { BackupBlocker, BackupState } from "@/sync/upload/status";
import { stageText, useBackupState } from "./backupStatus";
import { getMediaAccess, getMediaLocation, setMediaLocation } from "@/sync/device/media-store";
import { clearDeferredHashes } from "@/sync/device/hasher";
import { LIBRARY_ALBUM_ID } from "@/sync/device/media-sync";
import { EMPTY_JOB_QUEUE_SNAPSHOT, jobQueueSnapshot } from "@/sync/jobs/status";
import { retryFailedJobs } from "@/sync/jobs/queue";
import { runBackupNow } from "@/sync/run";
import type { MediaAccess } from "@/sync/device/types";

const SELECTION_LABEL = ["selectionNone", "selectionSelected", "selectionExcluded"] as const;
const SELECTION_COLOR = ["#9ca3af", "#22c55e", "#dc2626"];
const SELECTIONS = [0, 1, 2] as const;
type Selection = (typeof SELECTIONS)[number];

export const SELECTION_SETTLE_MS = 5_000;

const STATE_LABEL: Record<string, string> = {
  pending: "statePending",
  checking: "stateChecking",
  uploading: "stateUploading",
  done: "stateDone",
  failed: "stateFailed",
  skipped_exists: "stateSkipped",
};

export function BackupScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const db = useDb();
  const userId = useAuthStore((s) => s.userId);
  const running = useSyncStore((s) => s.running);
  const pushToast = useToastStore((s) => s.push);
  const deviceProgress = useSyncStore((s) => s.deviceProgress);

  const { data: config } = useReactiveQuery(["backup-config"], (d) => getBackupConfig(d), DEFAULT_BACKUP_CONFIG, { tables: ["app_meta"] });
  const { data: summary } = useReactiveQuery(["upload-queue-summary"], (d) => queueSummary(d), EMPTY_QUEUE_SUMMARY, { tables: ["upload_queue"] });
  const { data: albums } = useReactiveQuery(["backup-albums"], (d) => listBackupAlbums(d), [] as AlbumBackupRow[]);
  const { data: queue } = useReactiveQuery(["upload-queue-list", 100], (d) => queueList(d, 100), [] as QueueListRow[]);
  const { data: access } = useReactiveQuery<MediaAccess | null>(["media-access"], (d) => getMediaAccess(d), null, { tables: ["app_meta"] });
  const { data: location } = useReactiveQuery<boolean | null>(["media-location"], (d) => getMediaLocation(d), null, { tables: ["app_meta"] });
  const { data: jobs } = useReactiveQuery(["job-queue-snapshot", 20], (d) => jobQueueSnapshot(d), EMPTY_JOB_QUEUE_SNAPSHOT, { tables: ["job_queue"] });
  const state = useBackupState();

  const [busy, setBusy] = useState(false);
  const insets = useSafeAreaInsets();
  const noAccess = state.blocker?.kind === "no_access";
  const summaryTotal = summary.done + summary.skipped_exists + summary.pending + summary.checking + summary.uploading + summary.failed;
  const settle = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    void requestMediaDiff(db).catch(() => undefined);
  }, [db]);

  useEffect(
    () => () => {
      if (settle.current) clearTimeout(settle.current);
    },
    []
  );

  const startBackup = useCallback(async () => {
    await setBackupConfig(db, { enabled: true });
    void backupNow(db, userId, setBusy);
  }, [db, userId]);

  const onToggleEnabled = useCallback(
    async (value: boolean) => {
      if (!value) {
        await setBackupConfig(db, { enabled: false });
        return;
      }
      const everyAlbum =
        albums.some((a) => a.id === LIBRARY_ALBUM_ID && a.backup_selection === 1) &&
        !albums.some((a) => a.backup_selection === 2);
      if (!everyAlbum) return await startBackup();
      Alert.alert(t("backup.startAllTitle"), t("backup.startAllBody"), [
        { text: t("backup.startAllChoose"), style: "cancel" },
        { text: t("backup.startAllConfirm"), onPress: () => void startBackup() },
      ]);
    },
    [db, albums, startBackup, t]
  );

  const onCheckAgain = useCallback(() => {
    Alert.alert(t("backup.checkAgainTitle"), t("backup.checkAgainBody"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("backup.checkAgainConfirm"),
        onPress: () => {
          void forgetUploads(db).then(() => backupNow(db, userId, setBusy));
        },
      },
    ]);
  }, [db, userId, t]);

  const onBackupNow = useCallback(async () => {
    await requestMediaDiff(db);
    await releaseHeldUploads(db);
    await backupNow(db, userId, setBusy);
  }, [db, userId]);

  const onRetry = useCallback(async () => {
    await retryFailed(db);
    await releaseHeldUploads(db);
    // Un-park the iCloud-deferred assets too: "Retry" is also the only way to
    // tell the app that "Optimise iPhone Storage" is off now, or that iOS has
    // pulled the originals back down. Re-checking costs one no-network lookup
    // each, not a download.
    await clearDeferredHashes(db);
    // A stage that gave up is as much a reason for "nothing is uploading" as a
    // failed item, so one Retry has to revive both.
    await retryFailedJobs(db);
    void backupNow(db, userId, setBusy);
  }, [db, userId]);

  const onAllowAccess = useCallback(async () => {
    try {
      if (!(await askForPhotoAccess())) return;
    } catch {
      pushToast({ level: "error", message: t("backup.accessUnavailable") });
      return;
    }
    await requestMediaDiff(db);
    void backupNow(db, userId, setBusy);
  }, [db, userId, pushToast, t]);

  const onAllowLocation = useCallback(async () => {
    if (!(await askForLocationAccess())) return;
    await setMediaLocation(db, true);
    void backupNow(db, userId, setBusy);
  }, [db, userId]);

  const onChooseAlbum = useCallback(
    async (album: AlbumBackupRow, next: Selection) => {
      if (album.backup_selection === next) return;
      await setAlbumBackupSelection(db, album.id, next);
      await withdrawUnselectedUploads(db);
      await releaseHeldUploads(db);
      const pending = settle.current != null;
      if (settle.current) clearTimeout(settle.current);
      settle.current = null;
      if ((next !== 1 && !pending) || !(await getBackupConfig(db)).enabled) return;
      settle.current = setTimeout(() => {
        settle.current = null;
        void backupNow(db, userId, setBusy);
      }, SELECTION_SETTLE_MS);
    },
    [db, userId]
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={t("backup.title")} fallback="/profile" testID="backup-title" />
      <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: insets.bottom + 24, gap: 12 }}>

        <Card testID="backup-status">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            {noAccess ? <Icon testID="backup-no-access-icon" name="alert" size={22} color={theme.warning} /> : null}
            <Text testID="backup-stage" style={{ color: theme.text, fontSize: 17, fontWeight: "700", flex: 1 }}>
              {noAccess ? t("backup.blockerNoAccess") : stageText(t, state.stage)}
            </Text>
          </View>
          <DetailLine
            testID="backup-stage-detail"
            color={theme.muted}
            parts={[
              state.scan.total > 0
                ? t("backup.scanProgress", { done: state.scan.scanned, total: state.scan.total })
                : null,
              state.counts.selected > 0
                ? t("backup.hashProgress", {
                    done: state.counts.hashed,
                    total: state.counts.selected,
                  })
                : null,
              state.queue.total > 0
                ? t("backup.uploadProgress", {
                    done: state.queue.done + state.queue.skipped_exists,
                    total: state.queue.total,
                  })
                : null,
            ]}
          />
          <ServerProcessingLine state={state} t={t} theme={theme} />
          {state.counts.awaitingRemote > 0 ? (
            <Text testID="backup-icloud" style={{ color: theme.muted, fontSize: 13 }}>
              {t("backup.icloudPending", { count: state.counts.awaitingRemote })}
            </Text>
          ) : null}
          {deviceProgress ? (
            <Text testID="backup-scan-live" style={{ color: theme.muted, fontSize: 12 }}>
              {deviceProgress.album} · {deviceProgress.scanned}
            </Text>
          ) : null}
          {state.blocker && !noAccess ? (
            <Pressable
              testID="backup-blocker-row"
              disabled={state.blocker.kind !== "job_failed"}
              onPress={() => {
                if (state.blocker?.kind === "job_failed") Alert.alert(t("backup.title"), state.blocker.message);
              }}
            >
              <Text testID="backup-blocker" style={{ color: theme.warning, fontSize: 13 }}>
                {blockerText(t, state.blocker)}
              </Text>
            </Pressable>
          ) : null}
          {state.blocker?.kind === "no_access" ? (
            <ActionButton testID="backup-allow-access" label={t("backup.allowAccess")} onPress={onAllowAccess} theme={theme} primary />
          ) : null}
          {access === "limited" ? (
            <Pressable testID="backup-limited-note" accessibilityRole="button" onPress={() => void Linking.openSettings()}>
              <Text style={{ color: theme.warning, fontSize: 13 }}>{t("backup.limitedAccess")}</Text>
            </Pressable>
          ) : null}
          {location === false && !noAccess ? (
            <Pressable testID="backup-location-note" accessibilityRole="button" onPress={() => void onAllowLocation()}>
              <Text style={{ color: theme.warning, fontSize: 13 }}>{t("backup.withoutLocation")}</Text>
            </Pressable>
          ) : null}
          {summaryTotal > 0 ? (
            <Text testID="backup-summary" style={{ color: theme.muted, fontSize: 13 }}>
              {t("backup.summary", {
                done: summary.done + summary.skipped_exists,
                pending: summary.pending + summary.checking + summary.uploading,
                failed: summary.failed,
              })}
            </Text>
          ) : null}
        </Card>

        <Card>
          <ToggleRow
            testID="backup-enabled-toggle"
            label={config.enabled ? t("backup.enabled") : t("backup.enable")}
            value={config.enabled}
            onValueChange={onToggleEnabled}
            theme={theme}
          />
          <ToggleRow
            testID="backup-wifi-toggle"
            label={t("backup.wifiOnly")}
            value={config.wifiOnly}
            onValueChange={async (v) => await setBackupConfig(db, { wifiOnly: v })}
            theme={theme}
          />
          <ToggleRow
            testID="backup-charging-toggle"
            label={t("backup.chargingOnly")}
            value={config.chargingOnly}
            onValueChange={async (v) => await setBackupConfig(db, { chargingOnly: v })}
            theme={theme}
          />
        </Card>

        <View style={{ flexDirection: "row", gap: 12 }}>
          {config.enabled && !noAccess ? (
            <ActionButton
              testID="backup-now-button"
              label={t("backup.backUpNow")}
              onPress={onBackupNow}
              disabled={busy || running}
              theme={theme}
              primary
            />
          ) : null}
          {!noAccess && (summary.failed > 0 || jobs.failures.some((f) => f.terminal)) ? (
            <ActionButton
              testID="backup-retry-button"
              label={t("backup.retryFailed")}
              onPress={onRetry}
              disabled={busy || running}
              theme={theme}
            />
          ) : null}
        </View>
        {config.enabled ? (
          <ActionButton
            testID="backup-check-again-button"
            label={t("backup.checkAgain")}
            onPress={onCheckAgain}
            disabled={busy || running}
            theme={theme}
          />
        ) : null}

        {albums.length === 0 ? (
          <Text testID="backup-no-albums" style={{ color: theme.muted, fontSize: 13, paddingHorizontal: 16 }}>
            {noAccess ? t("backup.albumsAfterAccess") : t("backup.noAlbums")}
          </Text>
        ) : (
        <Card title={t("backup.albums")} testID="backup-albums">
          {albums.map((album) => (
              <View
                key={album.id}
                testID={`backup-album-${album.id}`}
                style={{
                  borderTopColor: theme.border,
                  borderTopWidth: 1,
                  paddingVertical: 10,
                  gap: 8,
                }}
              >
                <View style={{ gap: 2 }}>
                  <Text style={{ color: theme.text, fontWeight: "600" }} numberOfLines={1}>
                    {album.id === LIBRARY_ALBUM_ID ? t("backup.allPhotos") : (album.title ?? album.id)}
                  </Text>
                  {/* Each number against its own, fixed denominator. The old
                      "on_server/hashed" fraction had a denominator that grew
                      with hashing, so "0/161" of 2867 photos looked done. */}
                  <Text testID={`backup-album-counts-${album.id}`} style={{ color: theme.muted, fontSize: 11 }}>
                    {t("backup.albumCounts", {
                      total: album.linked,
                      hashed: album.hashed,
                      onServer: album.on_server,
                    })}
                  </Text>
                </View>
                <View
                  testID={`backup-album-selection-${album.id}`}
                  accessibilityRole="radiogroup"
                  style={{ flexDirection: "row", gap: 6 }}
                >
                  {SELECTIONS.map((choice) => (
                    <SelectionChoice
                      key={choice}
                      testID={`backup-album-${album.id}-choice-${choice}`}
                      label={t(`backup.${SELECTION_LABEL[choice]}`)}
                      color={SELECTION_COLOR[choice]}
                      chosen={album.backup_selection === choice}
                      onPress={() => void onChooseAlbum(album, choice)}
                      theme={theme}
                    />
                  ))}
                </View>
              </View>
            ))}
        </Card>
        )}

        {queue.length > 0 ? (
        <Card title={t("backup.queue")} testID="backup-queue">
          {queue.map((row) => (
              <View
                key={row.asset_id}
                testID={`backup-queue-${row.asset_id}`}
                style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}
              >
                <Text style={{ color: theme.text, fontSize: 12, flex: 1 }} numberOfLines={1}>
                  {row.name ?? row.asset_id}
                </Text>
                <Text
                  style={{
                    color: queueStateColor(row, theme),
                    fontSize: 11,
                    marginLeft: 8,
                  }}
                >
                  {queueStateText(t, row)}
                </Text>
              </View>
            ))}
        </Card>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

function DetailLine({ parts, color, testID }: { parts: (string | null)[]; color: string; testID: string }) {
  const text = parts.filter(Boolean).join(" · ");
  if (!text) return null;
  return (
    <Text testID={testID} style={{ color, fontSize: 13 }}>
      {text}
    </Text>
  );
}

/**
 * What the server still has to do after the uploads (#2740). With nothing left
 * on the phone the headline already says so, and this line says when the
 * photos arrive; otherwise it is the count under the other pipelines.
 */
function ServerProcessingLine({
  state,
  t,
  theme,
}: {
  state: BackupState;
  t: Translate;
  theme: ReturnType<typeof useTheme>;
}) {
  const count = state.counts.processingOnServer;
  if (count === 0) return null;
  if (state.stage.kind === "processing") {
    return (
      <Text testID="backup-processing" style={{ color: theme.muted, fontSize: 12 }}>
        {t("backup.statusProcessingDetail", { count })}
      </Text>
    );
  }
  return (
    <Text testID="backup-processing" style={{ color: theme.brand, fontSize: 12 }}>
      {t("backup.processingOnServer", { count })}
    </Text>
  );
}

/** A queue row's state: upload progress, or where the file is now. */
function queueStateText(t: Translate, row: QueueListRow): string {
  if (row.state === "uploading") return `${Math.round(row.progress * 100)}%`;
  if (row.processing === 1) return t("backup.stateProcessing");
  return t(`backup.${STATE_LABEL[row.state] ?? "statePending"}`);
}

function queueStateColor(row: QueueListRow, theme: ReturnType<typeof useTheme>): string {
  if (row.state === "failed") return theme.danger;
  return row.processing === 1 ? theme.brand : theme.muted;
}

/** Why nothing is moving. Never null-rendered while a blocker exists. */
function blockerText(t: Translate, blocker: BackupBlocker): string {
  switch (blocker.kind) {
    case "no_access":
      return t("backup.blockerNoAccess");
    case "disabled":
      return t("backup.blockerDisabled");
    case "no_selection":
      return t("backup.blockerNoSelection");
    case "offline":
      return t("backup.blockerOffline");
    case "wifi_required":
      return t("backup.blockerWifi");
    case "charging_required":
      return t("backup.blockerCharging");
    case "job_failed":
      // The only blocker that can quote the actual error — a whole stage has
      // stopped, and guessing why is exactly what the device run had to do.
      return t("backup.blockerJobFailed", { message: t(`sync.problem.${problemOf(blocker.message)}`) });
    case "failed":
    default:
      return t("backup.blockerFailed", { count: blocker.count });
    case "album_unknown":
      return t("backup.blockerAlbumUnknown", { count: blocker.count });
    case "access_lost":
      return t("backup.blockerAccessLost", { count: blocker.count });
    case "too_large":
      return t("backup.blockerTooLarge", { count: blocker.count });
  }
}

async function backupNow(
  db: Parameters<typeof queueSummary>[0],
  userId: number | null,
  setBusy: (b: boolean) => void
): Promise<void> {
  setBusy(true);
  try {
    await runBackupNow(db, userId);
  } catch (err) {
    // A rejected run must surface, not vanish into an unhandled rejection —
    // "nothing happened and nothing said why" is the bug this screen exists to
    // avoid.
    useSyncStore.getState().setError(err instanceof Error ? err.message : String(err));
  } finally {
    setBusy(false);
  }
}

function ToggleRow({
  label,
  value,
  onValueChange,
  theme,
  testID,
}: {
  label: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  theme: ReturnType<typeof useTheme>;
  testID?: string;
}) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", minHeight: 48 }}>
      <Text style={{ color: theme.text }}>{label}</Text>
      <Toggle testID={testID} value={value} onValueChange={onValueChange} accessibilityLabel={label} />
    </View>
  );
}

function SelectionChoice({
  label,
  color,
  chosen,
  onPress,
  theme,
  testID,
}: {
  label: string;
  color: string;
  chosen: boolean;
  onPress: () => void;
  theme: ReturnType<typeof useTheme>;
  testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: chosen }}
      style={{
        flex: 1,
        alignItems: "center",
        paddingVertical: 6,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: chosen ? color : theme.border,
        backgroundColor: chosen ? color : "transparent",
      }}
    >
      <Text style={{ color: chosen ? "#ffffff" : theme.text, fontSize: 12, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}

function ActionButton({
  label,
  onPress,
  disabled,
  theme,
  primary,
  testID,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  theme: ReturnType<typeof useTheme>;
  primary?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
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
      <Text style={{ color: primary ? "#fff" : theme.brand, fontWeight: "600" }}>{label}</Text>
    </Pressable>
  );
}
