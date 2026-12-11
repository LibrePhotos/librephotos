import { ActivityIndicator, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { EmptyState } from "@/components/EmptyState";
import { MirrorGrid, type GridItem } from "@/components/MirrorGrid";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { serverAddress } from "@/lib/apiClient";
import { useTheme } from "@/theme";
import { photoRoute } from "@/features/viewer/route";

/**
 * A photo grid backed by an online (api-client) query. Renders clear
 * loading / error / offline / empty states around the shared MirrorGrid.
 * Tapping a tile opens the full-screen viewer by hash. Used by the
 * thing/place/tag album detail screens and search results (doc 05 §Albums,
 * membership is not mirrored so these grids are online-only).
 */
export function OnlinePhotoGrid({
  items,
  isLoading,
  isError,
  offlineMessage,
  emptyMessage,
  onRetry,
  testID = "online-grid",
  ListHeaderComponent,
  onEndReached,
  selection,
}: {
  items: GridItem[];
  isLoading: boolean;
  isError: boolean;
  offlineMessage?: string;
  emptyMessage?: string | null;
  onRetry?: () => void;
  testID?: string;
  ListHeaderComponent?: React.ComponentType | React.ReactElement | null;
  /** Load the next chunk (an infinite query) as the end comes into view. */
  onEndReached?: () => void;
  /** Multi-select (useGridSelection): long-press enters it, a tap then toggles. */
  selection?: {
    active: boolean;
    isSelected: (key: string) => boolean;
    enter: (item: GridItem) => void;
    toggle: (item: GridItem) => void;
  };
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const token = useAccessToken();
  const base = serverAddress();
  const isOnline = useOnlineStatus();

  const openPhoto = (item: GridItem) => {
    if (selection?.active) {
      selection.toggle(item);
      return;
    }
    // Never a dead tap: a camera-roll asset has no image hash until it is
      // hashed, and the old `if (item.imageHash)` guard silently swallowed the
      // press so the viewer looked unimplemented. The viewer resolves a remote
      // id, an image hash, or a local asset id — and the tile it already has
      // rides along so the viewer can paint before it queries anything.
      router.push(photoRoute(item));
  };

  if (!isOnline && items.length === 0) {
    return (
      <View testID={`${testID}-offline`} style={{ flex: 1 }}>
        <EmptyState icon="offline" title={t("common.offline")} body={offlineMessage ?? t("common.offlineHint")} testID={`${testID}-offline-state`} />
      </View>
    );
  }

  if (isLoading && items.length === 0) {
    return (
      <View testID={`${testID}-loading`} style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: 32 }}>
        <ActivityIndicator color={theme.brand} />
      </View>
    );
  }

  if (isError && items.length === 0) {
    return (
      <View testID={`${testID}-error`} style={{ flex: 1 }}>
        <EmptyState
          icon="alert"
          title={t("common.loadFailedShort")}
          actionLabel={onRetry ? t("common.tryAgain") : undefined}
          onAction={onRetry}
          testID={`${testID}-error-state`}
        />
      </View>
    );
  }

  return (
    <MirrorGrid
      testID={testID}
      items={items}
      serverAddress={base}
      accessToken={token}
      onPressItem={openPhoto}
      onLongPressItem={selection?.enter}
      selectionActive={selection?.active ?? false}
      isSelected={selection?.isSelected}
      onEndReached={onEndReached}
      ListHeaderComponent={ListHeaderComponent}
      ListEmptyComponent={
        emptyMessage === null ? null : (
          <View testID={`${testID}-empty`} style={{ padding: 32, alignItems: "center" }}>
            <Text style={{ color: theme.muted }}>{emptyMessage ?? t("common.empty")}</Text>
          </View>
        )
      }
    />
  );
}
