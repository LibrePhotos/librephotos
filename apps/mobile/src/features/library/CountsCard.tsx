import { useState } from "react";
import { ActivityIndicator, Alert, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { endpoints, useApiClient, type CountStats } from "@librephotos/api-client";
import { useToastStore } from "@/stores/toasts";
import { useTheme } from "@/theme";
import { hasFailed, isWaiting, useArchivedPhotoCount, useCountStats } from "./libraryQueries";
import { LibraryCard, LoadFailed, SmallButton } from "./parts";

type Tile = { key: string; label: string; value: number; detail?: string };

function tiles(stats: CountStats, archived: number, t: (key: string) => string): Tile[] {
  const list: Tile[] = [
    {
      key: "photos",
      label: t("libraryScreen.count.photos"),
      value: Math.max(0, stats.num_photos - archived),
      detail: `/ ${stats.num_albumdate} ${t("libraryScreen.count.days")}`,
    },
    {
      key: "people",
      label: t("libraryScreen.count.people"),
      value: stats.num_people,
      detail: `/ ${stats.num_faces} ${t("libraryScreen.count.faces")}`,
    },
    { key: "events", label: t("libraryScreen.count.events"), value: stats.num_albumauto },
  ];
  if (stats.num_places !== undefined) list.push({ key: "places", label: t("libraryScreen.count.places"), value: stats.num_places });
  return list;
}

export function CountsCard({ isOnline, blockedReason, onStarted }: { isOnline: boolean; blockedReason: string | null; onStarted: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const counts = useCountStats(isOnline);
  const archived = useArchivedPhotoCount(isOnline);
  const stats = counts.data;

  return (
    <LibraryCard title={t("libraryScreen.countsTitle")} testID="library-counts">
      {isWaiting(counts) ? <ActivityIndicator testID="library-counts-loading" color={theme.brand} /> : null}
      {hasFailed(counts) ? (
        <LoadFailed
          testID="library-counts-failed"
          isOnline={isOnline}
          onRetry={() => {
            void counts.refetch();
            void archived.refetch();
          }}
        />
      ) : null}
      {stats ? (
        <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
          {tiles(stats, archived.data ?? 0, t).map((tile) => (
            <View key={tile.key} testID={`count-${tile.key}`} style={{ width: "50%", paddingVertical: 6 }}>
              <Text style={{ color: theme.muted, fontSize: 12 }}>{tile.label}</Text>
              <Text style={{ color: theme.text }}>
                <Text testID={`count-${tile.key}-value`} style={{ fontSize: 20, fontWeight: "700" }}>
                  {tile.value}
                </Text>
                {tile.detail ? <Text style={{ color: theme.muted, fontSize: 12 }}>{` ${tile.detail}`}</Text> : null}
              </Text>
            </View>
          ))}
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
