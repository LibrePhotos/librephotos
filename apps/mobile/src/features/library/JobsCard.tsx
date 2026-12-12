import { useState } from "react";
import { ActivityIndicator, Alert, Pressable, Text, View } from "react-native";
import { Toggle } from "@/components/Toggle";
import { useTranslation } from "react-i18next";
import { endpoints, useApiClient, type Job } from "@librephotos/api-client";
import { Icon } from "@/components/Icon";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { jobOutcome, type JobOutcome } from "./libraryQueries";
import { LibraryCard, LoadFailed, ProgressBar } from "./parts";

const OUTCOME_COLOR: Record<JobOutcome, string> = {
  queued: "#eab308",
  running: "#2563eb",
  failed: "#dc2626",
  cancelled: "#6b7280",
  completed: "#16a34a",
};

export function JobsCard({
  jobs,
  loading,
  failed,
  isAdmin,
  everyone,
  onEveryoneChange,
  isOnline,
  onChanged,
  onRetry,
}: {
  jobs: readonly Job[];
  loading: boolean;
  failed: boolean;
  isAdmin: boolean;
  everyone: boolean;
  onEveryoneChange: (value: boolean) => void;
  isOnline: boolean;
  onChanged: () => void;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const pushToast = useToastStore((s) => s.push);
  const [open, setOpen] = useState<Job | null>(null);

  const cancel = async (job: Job) => {
    try {
      await endpoints.cancelJob(client, job.id);
      pushToast({ level: "info", message: t("libraryScreen.jobCancelled") });
    } catch {
      pushToast({ level: "error", message: t("libraryScreen.jobCancelError") });
    }
    onChanged();
  };

  const remove = async (job: Job) => {
    try {
      await endpoints.deleteJob(client, job.id);
      pushToast({ level: "info", message: t("libraryScreen.jobRemoved") });
    } catch {
      pushToast({ level: "error", message: t("libraryScreen.jobRemoveError") });
    }
    onChanged();
  };

  const options = (job: Job): SheetOption[] => {
    const list: SheetOption[] = [];
    if (!job.finished) {
      list.push({
        key: "cancel",
        label: t("libraryScreen.cancelJob"),
        icon: "close",
        testID: "job-option-cancel",
        disabled: !isOnline,
        onPress: () => {
          setOpen(null);
          Alert.alert(t("libraryScreen.cancelJobTitle"), t("libraryScreen.cancelJobMessage", { job: job.job_type_str }), [
            { text: t("common.back"), style: "cancel" },
            { text: t("libraryScreen.cancelJob"), style: "destructive", onPress: () => void cancel(job) },
          ]);
        },
      });
    }
    list.push({
      key: "remove",
      label: t("libraryScreen.removeJob"),
      icon: "trash",
      destructive: true,
      testID: "job-option-remove",
      disabled: !isOnline || job.is_scan_baseline === true,
      hint: job.is_scan_baseline === true ? t("libraryScreen.scanBaseline") : undefined,
      onPress: () => {
        setOpen(null);
        Alert.alert(
          t("libraryScreen.removeJobTitle"),
          job.finished ? t("libraryScreen.removeJobMessage") : t("libraryScreen.removeJobUnfinished"),
          [
            { text: t("common.cancel"), style: "cancel" },
            { text: t("libraryScreen.removeJob"), style: "destructive", onPress: () => void remove(job) },
          ]
        );
      },
    });
    return list;
  };

  return (
    <LibraryCard
      title={t("libraryScreen.jobsTitle")}
      testID="library-jobs"
      right={
        isAdmin ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Text style={{ color: theme.muted, fontSize: 12 }}>{t("libraryScreen.everyonesJobs")}</Text>
            <Toggle testID="jobs-everyone" value={everyone} onValueChange={onEveryoneChange} />
          </View>
        ) : null
      }
    >
      {loading ? <ActivityIndicator color={theme.brand} /> : null}
      {failed ? <LoadFailed testID="library-jobs-failed" isOnline={isOnline} onRetry={onRetry} /> : null}
      {!loading && !failed && jobs.length === 0 ? (
        <Text testID="library-jobs-empty" style={{ color: theme.muted }}>
          {t("libraryScreen.noJobs")}
        </Text>
      ) : null}
      {jobs.map((job) => (
        <JobRow key={job.id} job={job} showUser={everyone} onMore={() => setOpen(job)} />
      ))}
      <OptionSheet
        visible={open !== null}
        title={open?.job_type_str ?? ""}
        options={open ? options(open) : []}
        onClose={() => setOpen(null)}
        closeLabel={t("common.close")}
        testID="job-options"
      />
    </LibraryCard>
  );
}

function JobRow({ job, showUser, onMore }: { job: Job; showUser: boolean; onMore: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const outcome = jobOutcome(job);
  const target = job.progress_target ?? 0;
  const current = job.progress_current ?? 0;
  return (
    <View testID={`job-${job.id}`} style={{ borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 8, gap: 4 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ color: theme.text, fontWeight: "600" }} numberOfLines={1}>
            {job.job_type_str}
          </Text>
          <Text style={{ color: theme.muted, fontSize: 12 }} numberOfLines={1}>
            {[new Date(job.started_at ?? job.queued_at).toLocaleString(), showUser ? job.started_by.username : null].filter(Boolean).join(" · ")}
          </Text>
        </View>
        <Text testID={`job-${job.id}-status`} style={{ color: OUTCOME_COLOR[outcome], fontWeight: "700", fontSize: 12 }}>
          {t(`libraryScreen.outcome.${outcome}`)}
        </Text>
        <Pressable
          testID={`job-${job.id}-more`}
          accessibilityRole="button"
          accessibilityLabel={t("libraryScreen.jobActions")}
          onPress={onMore}
          hitSlop={8}
          style={{ padding: 4 }}
        >
          <Icon name="more" size={18} color={theme.muted} />
        </Pressable>
      </View>
      {!job.finished && target > 0 ? (
        <>
          <Text style={{ color: theme.muted, fontSize: 12 }}>{t("libraryScreen.progress", { current, target })}</Text>
          <ProgressBar current={current} target={target} />
        </>
      ) : null}
    </View>
  );
}
