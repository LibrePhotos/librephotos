import { useCallback, useMemo } from "react";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScreenHeader } from "@/components/ScreenHeader";
import { MirrorGrid, type GridItem } from "@/components/MirrorGrid";
import { useReactiveQuery } from "@/db/provider";
import { filterPhotos, type PhotoFilter, type PhotoTileRow } from "@librephotos/local-db";
import { useGridSelection, type SelectionDirections } from "@/features/selection/useGridSelection";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { Icon } from "@/components/Icon";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { useTrashActions } from "./useTrashActions";
import { serverAddress } from "@/lib/apiClient";
import { useTheme } from "@/theme";
import { photoRoute } from "@/features/viewer/route";

/** On a flag screen the primary action inverts that flag (unfavorite/unhide/restore). */
function directionsFor(filter: PhotoFilter): SelectionDirections {
  switch (filter) {
    case "favorites":
      return { favorite: false };
    case "hidden":
      return { hidden: false };
    case "deleted":
      return { deleted: false };
    case "archived":
      return { archived: false };
    default:
      return {};
  }
}

export function tileRowToItem(r: PhotoTileRow): GridItem {
  return {
    key: r.id,
    photoId: r.id,
    imageHash: r.image_hash,
    type: r.type,
    dominantColor: r.dominant_color,
    localUri: null,
    isFavorite: r.is_favorite === 1,
    ownerId: r.owner_id,
  };
}

/**
 * A flag-filter photo screen (favorites / hidden / deleted / videos / recent /
 * notimestamp), rendered from SQLite via a live query.
 */
export function FilterScreen({ filter, title }: { filter: PhotoFilter; title: string }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const token = useAccessToken();
  const base = serverAddress();
  const userId = useAuthStore((s) => s.userId);
  const { data: items, loading } = useReactiveQuery(
    ["filter-photos", filter, userId],
    async (db) => (await filterPhotos(db, filter, { ownerId: userId })).map(tileRowToItem),
    [] as GridItem[],
    { tables: ["remote_photo", "user_album", "user_album_photo"] }
  );
  const selection = useGridSelection(directionsFor(filter), undefined, undefined, items);

  const openPhoto = useCallback(
    (item: GridItem) => {
      if (selection.active) {
        selection.toggle(item);
        return;
      }
      // Never a dead tap: a camera-roll asset has no image hash until it is
      // hashed, and the old `if (item.imageHash)` guard silently swallowed the
      // press so the viewer looked unimplemented. The viewer resolves a remote
      // id, an image hash, or a local asset id — and the tile it already has
      // rides along so the viewer can paint before it queries anything.
      router.push(photoRoute(item));
    },
    [router, selection]
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={title}
        fallback="/albums"
        testID="filter-title"
        right={filter === "deleted" && items.length > 0 ? <TrashHeaderActions items={items} /> : undefined}
      />
      <View style={{ flex: 1 }}>
        <MirrorGrid
          items={items}
          serverAddress={base}
          accessToken={token}
          onPressItem={openPhoto}
          onLongPressItem={selection.enter}
          selectionActive={selection.active}
          isSelected={selection.isSelected}
          ListEmptyComponent={
            loading ? null : (
            <View testID="filter-empty" style={{ padding: 32, alignItems: "center" }}>
              <Text style={{ color: theme.muted }}>{t("library.empty")}</Text>
            </View>)
          }
        />
      </View>
      {selection.overlay}
    </SafeAreaView>
  );
}

function TrashHeaderActions({ items }: { items: GridItem[] }) {
  const theme = useTheme();
  const { t } = useTranslation();
  const isOnline = useOnlineStatus();
  const pushToast = useToastStore((s) => s.push);
  const hashes = useMemo(
    () => items.map((item) => item.imageHash).filter((hash): hash is string => hash !== null),
    [items]
  );
  const trash = useTrashActions(hashes);
  const onEmpty = isOnline
    ? () => void trash.emptyTrash()
    : () => pushToast({ level: "error", message: t("offline.needsConnection") });
  return (
    <View style={{ flexDirection: "row", alignItems: "center" }}>
      <Pressable
        testID="trash-restore-all"
        accessibilityRole="button"
        accessibilityLabel={t("library.restoreAll")}
        onPress={trash.restoreAll}
        hitSlop={6}
        style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
      >
        <Icon name="restore" size={22} color={theme.text} />
      </Pressable>
      <Pressable
        testID="trash-empty"
        accessibilityRole="button"
        accessibilityLabel={t("library.emptyTrash")}
        accessibilityState={{ disabled: !isOnline }}
        onPress={onEmpty}
        hitSlop={6}
        style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center", opacity: isOnline ? 1 : 0.45 }}
      >
        <Icon name="deleteForever" size={22} color={theme.text} />
      </Pressable>
    </View>
  );
}
