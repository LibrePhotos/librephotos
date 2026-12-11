import { useMemo } from "react";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { endpoints, photoGridKeys, useApiClient } from "@librephotos/api-client";
import { useRouter } from "expo-router";
import { EmptyState } from "@/components/EmptyState";
import { OnlinePhotoGrid } from "@/components/OnlinePhotoGrid";
import { ScreenHeader } from "@/components/ScreenHeader";
import { pigPhotoToItem } from "@/lib/pigPhoto";
import { useTheme } from "@/theme";
import type { SharedGroupRoute } from "./SharedWithMeSections";

export function useSharedGroupPhotosQuery({ kind, id }: Pick<SharedGroupRoute, "kind" | "id">) {
  const client = useApiClient();
  return useQuery({
    enabled: id.length > 0,
    queryKey: photoGridKeys.sharedWithMeGroup(kind, id),
    queryFn: () =>
      kind === "people"
        ? endpoints.fetchSharedPersonPhotos(client, Number(id))
        : endpoints.fetchSharedGroupPhotos(client, kind, id),
  });
}

export function SharedGroupScreen(group: SharedGroupRoute) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const query = useSharedGroupPhotosQuery(group);
  const items = useMemo(() => (query.data ?? []).map(pigPhotoToItem), [query.data]);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={group.title || t("sharing.withMe")} fallback="/sharing" testID="shared-group-title" />
      <View style={{ flex: 1 }}>
        {group.id.length === 0 ? (
          <EmptyState
            icon="sharing"
            title={t("common.empty")}
            actionLabel={t("sharing.title")}
            onAction={() => router.replace("/sharing")}
            testID="shared-group-missing"
          />
        ) : (
          <OnlinePhotoGrid
            testID="shared-group-grid"
            items={items}
            isLoading={query.isLoading}
            isError={query.isError}
            onRetry={() => void query.refetch()}
            emptyMessage={t("sharing.emptyWithMe")}
          />
        )}
      </View>
    </SafeAreaView>
  );
}
