import { useState } from "react";
import { ActivityIndicator, Alert, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { endpoints, useApiClient, type CountStats } from "@librephotos/api-client";
import { formatBytes } from "@/lib/format";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { useCountStats } from "./libraryQueries";
import { LibraryCard, SmallButton } from "./parts";

type CountKey = "num_photos" | "num_people" | "num_faces" | "num_albumauto" | "num_albumuser" | "num_places";

const CELLS: readonly { key: CountKey; label: string }[] = [
  { key: "num_photos", label: "libraryScreen.count.photos" },
  { key: "num_people", label: "libraryScreen.count.people" },
  { key: "num_faces", label: "libraryScreen.count.faces" },
  { key: "num_albumauto", label: "libraryScreen.count.events" },
  { key: "num_albumuser", label: "libraryScreen.count.albums" },
  { key: "num_places", label: "libraryScreen.count.places" },
];

export function CountsCard({ enabled, blockedReason, onStarted }: { enabled: boolean; blockedReason: string | null; onStarted: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const counts = useCountStats(enabled);
  const stats = counts.data;

  return (
    <LibraryCard
      title={t("libraryScreen.countsTitle")}
      testID="library-counts"
      right={
        stats?.library_bytes !== undefined ? (
          <Text style={{ color: theme.muted, fontSize: 12 }}>{formatBytes(stats.library_bytes)}</Text>
        ) : null
      }
    >
      {counts.isLoading ? <ActivityIndicator color={theme.brand} /> : null}
      {counts.isError ? <Text style={{ color: theme.muted }}>{t("common.offlineHint")}</Text> : null}
      {stats ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {CELLS.map((cell) => {
            const value = stats[cell.key];
            return value === undefined ? null : (
              <View key={cell.key} testID={`count-${cell.key}`} style={{ width: "33%", paddingVertical: 6 }}>
                <Text style={{ color: theme.text, fontSize: 20, fontWeight: "700" }}>{value}</Text>
                <Text style={{ color: theme.muted, fontSize: 12 }}>{t(cell.label)}</Text>
              </View>
            );
          })}
        </View>
      ) : null}
      {stats && stats.num_missing_photos > 0 ? (
        <MissingPhotos stats={stats} blockedReason={blockedReason} onStarted={onStarted} />
      ) : null}
    </LibraryCard>
  );
}

function MissingPhotos({ stats, blockedReason, onStarted }: { stats: CountStats; blockedReason: string | null; onStarted: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const client = useApiClient();
  const pushToast = useToastStore((s) => s.push);
  const [starting, setStarting] = useState(false);
  const count = stats.num_missing_photos;

  const remove = async () => {
    setStarting(true);
    try {
      const result = await endpoints.deleteMissingPhotos(client);
      pushToast({ level: "info", message: result.already_running ? t("common.jobAlreadyRunning") : t("libraryScreen.started") });
      onStarted();
    } catch {
      pushToast({ level: "error", message: t("libraryScreen.startError") });
    } finally {
      setStarting(false);
    }
  };

  const confirm = () =>
    Alert.alert(t("libraryScreen.missingTitle"), t("libraryScreen.missingConfirm", { count }), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("libraryScreen.missingRemove"), style: "destructive", onPress: () => void remove() },
    ]);

  return (
    <View testID="library-missing" style={{ flexDirection: "row", alignItems: "center", gap: 12, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 8 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: "#dc2626", fontWeight: "600" }}>{t("libraryScreen.missingCount", { count })}</Text>
        <Text style={{ color: theme.muted, fontSize: 12 }}>{t("libraryScreen.missingDescription")}</Text>
      </View>
      <SmallButton testID="library-missing-remove" label={t("libraryScreen.missingRemove")} disabled={blockedReason !== null} busy={starting} onPress={confirm} />
    </View>
  );
}
