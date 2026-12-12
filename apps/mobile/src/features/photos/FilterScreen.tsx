import { useCallback, useMemo, useState } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { ScreenHeader } from "@/components/ScreenHeader";
import { MirrorGrid, type GridItem } from "@/components/MirrorGrid";
import { useReactiveQuery } from "@/db/provider";
import { bucketDayFromMs, filterPhotos, type PhotoFilter, type PhotoTileRow } from "@librephotos/local-db";
import { TimelineList, UNDATED_DAY, type TimelineItem } from "@/components/TimelineList";
import { EmptyState } from "@/components/EmptyState";
import { Skeleton } from "@/components/Skeleton";
import { useGridSelection, type SelectionDirections } from "@/features/selection/useGridSelection";
import { useAccessToken } from "@/hooks/use-access-token";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { Icon, type IconName } from "@/components/Icon";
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
    durationMs: r.video_length_ms,
  };
}

const GROUPED: readonly PhotoFilter[] = ["favorites", "videos", "recent"];
const SORTABLE: readonly PhotoFilter[] = ["videos", "recent"];
const EMPTY_ICONS: Record<PhotoFilter, IconName> = {
  favorites: "star",
  videos: "video",
  recent: "recent",
  deleted: "trash",
  archived: "archive",
  screenshots: "screenshot",
  documents: "document",
  hidden: "hide",
  notimestamp: "calendar",
  nolocation: "noLocation",
  noalbum: "noAlbum",
};
const SKELETON_TILES = Array.from({ length: 12 }, (_, i) => i);

export function tileRowToTimelineItem(r: PhotoTileRow, filter: PhotoFilter): TimelineItem {
  const day = filter === "recent" ? bucketDayFromMs(r.added_on) : r.timestamp == null ? UNDATED_DAY : r.bucket_day;
  return { ...tileRowToItem(r), day };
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
  const [oldestFirst, setOldestFirst] = useState(false);
  const tile = Math.floor((useWindowDimensions().width - 4) / 3);
  const { data: rows, loading } = useReactiveQuery(
    ["filter-photos", filter, userId],
    async (db) => (await filterPhotos(db, filter, { ownerId: userId })).map((r) => tileRowToTimelineItem(r, filter)),
    [] as TimelineItem[],
    { tables: ["remote_photo", "user_album", "user_album_photo"] }
  );
  const items = useMemo(() => (oldestFirst ? [...rows].reverse() : rows), [rows, oldestFirst]);
  const selection = useGridSelection(directionsFor(filter), undefined, undefined, items);
  const grouped = GROUPED.includes(filter);
  const sortable = SORTABLE.includes(filter) && items.length > 1;

  const openPhoto = useCallback(
    (item: GridItem) => {
      if (selection.active) {
        selection.toggle(item);
        return;
      }
      router.push(photoRoute(item));
    },
    [router, selection]
  );

  const subtitle =
    items.length === 0 ? null : filter === "videos" ? t("library.videoCount", { count: items.length }) : t("library.count", { count: items.length });
  const offerLibrary = filter === "screenshots" || filter === "documents";
  const empty = loading ? (
    <View testID="filter-loading" style={{ flexDirection: "row", flexWrap: "wrap", gap: 2 }}>
      {SKELETON_TILES.map((i) => (
        <Skeleton key={i} width={tile} height={tile} radius={0} />
      ))}
    </View>
  ) : (
    <EmptyState
      testID="filter-empty"
      icon={EMPTY_ICONS[filter]}
      title={t(`library.emptyTitle.${filter}`)}
      actionLabel={offerLibrary ? t("library.openLibrary") : undefined}
      onAction={offerLibrary ? () => router.push("/profile/library") : undefined}
    />
  );
  const right =
    filter === "deleted" && items.length > 0 ? (
      <TrashHeaderActions items={items} />
    ) : sortable ? (
      <Pressable
        testID="filter-sort"
        accessibilityRole="button"
        accessibilityLabel={oldestFirst ? t("library.sortOldest") : t("library.sortNewest")}
        onPress={() => setOldestFirst((v) => !v)}
        hitSlop={6}
        style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
      >
        <Icon name="sort" size={22} color={theme.text} />
      </Pressable>
    ) : undefined;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader title={title} subtitle={subtitle} fallback="/albums" testID="filter-title" right={right} />
      <View style={{ flex: 1 }}>
        {grouped && items.length > 0 ? (
          <TimelineList
            testID="filter-timeline"
            items={items}
            serverAddress={base}
            accessToken={token}
            onPressItem={openPhoto}
            onLongPressItem={selection.enter}
            onToggleDay={(dayItems) => selection.toggleGroup(dayItems)}
            selectionActive={selection.active}
            isSelected={selection.isSelected}
            addedDates={filter === "recent"}
          />
        ) : (
          <MirrorGrid
            items={items}
            serverAddress={base}
            accessToken={token}
            onPressItem={openPhoto}
            onLongPressItem={selection.enter}
            selectionActive={selection.active}
            isSelected={selection.isSelected}
            ListEmptyComponent={empty}
          />
        )}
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
