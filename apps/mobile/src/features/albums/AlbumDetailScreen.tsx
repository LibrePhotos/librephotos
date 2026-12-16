import { useCallback, useMemo, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { sql } from "drizzle-orm";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { albumKeys, endpoints, useApiClient, useUserAlbumsQuery } from "@librephotos/api-client";
import { MirrorGrid, type GridItem } from "@/components/MirrorGrid";
import { Icon } from "@/components/Icon";
import { OptionSheet, type SheetOption } from "@/components/OptionSheet";
import { TextPromptModal } from "@/components/TextPromptModal";
import { useDb, useReactiveQuery, type ReactiveQueryKey } from "@/db/provider";
import { autoAlbumById, type AppDatabase, type PhotoTileRow } from "@librephotos/local-db";
import { tileRowToItem } from "@/features/photos/FilterScreen";
import { useGridSelection } from "@/features/selection/useGridSelection";
import { useMutations } from "@/mutations/useMutations";
import { goBackOr } from "@/lib/navigation";
import { formatFullDate } from "@/lib/format";
import { useOnlineStatus } from "@/hooks/use-online-status";
import { runSync } from "@/sync/run";
import { useAuthStore } from "@/stores/auth";
import { useToastStore } from "@/stores/toasts";
import { AlbumCoverPicker, type CoverCandidate } from "./AlbumCoverPicker";
import { AlbumCollectionsSheet } from "./AlbumCollectionsSheet";
import { canManageAlbum, useConfirmDeleteAlbum } from "./useDeleteAlbum";
import { EventMenu } from "./EventMenu";
import { AlbumShareSheet } from "./AlbumShareSheet";
import { useAccessToken } from "@/hooks/use-access-token";
import { serverAddress } from "@/lib/apiClient";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useTheme } from "@/theme";
import { photoRoute } from "@/features/viewer/route";
import { joinSummary, monthSpan } from "./albumSummary";

function explicitEventCover(coverHash: string | null, items: GridItem[]): string | null {
  return coverHash === items[0]?.imageHash ? null : coverHash;
}

/** One album's photos (user or auto), rendered from mirrored membership. */
export function AlbumDetailScreen({
  title,
  query,
  queryKey,
  album,
}: {
  title: string;
  query: (db: AppDatabase) => Promise<PhotoTileRow[]>;
  queryKey: ReactiveQueryKey;
  /** When present + kind==='user', unlocks rename, cover, delete + remove-from-album. */
  album?: { id: number; kind: "user" | "auto" };
}) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const client = useApiClient();
  const db = useDb();
  const queryClient = useQueryClient();
  const isOnline = useOnlineStatus();
  const token = useAccessToken();
  const base = serverAddress();
  const mutations = useMutations();
  const userAlbumId = album?.kind === "user" ? album.id : undefined;
  const eventId = album?.kind === "auto" ? album.id : undefined;

  const { data: rows, loading } = useReactiveQuery(queryKey, query, [] as PhotoTileRow[]);
  const items = useMemo(() => rows.map(tileRowToItem), [rows]);
  // Live album row (so a rename or a new cover reflects immediately).
  const { data: albumRow } = useReactiveQuery(
    ["user-album-row", userAlbumId ?? null],
    async (db) =>
      userAlbumId !== undefined
        ? ((await db.get<{ title: string; owner_id: number | null; cover_hash: string | null } | undefined>(
            sql`SELECT title, owner_id, cover_hash FROM user_album WHERE id = ${userAlbumId}`
          )) ?? null)
        : null,
    null,
    { tables: ["user_album"] }
  );
  const { data: eventRow } = useReactiveQuery(
    ["auto-album-row", eventId ?? null],
    async (d) => (eventId !== undefined ? await autoAlbumById(d, eventId) : null),
    null,
    { tables: ["auto_album"] }
  );
  const liveTitle = albumRow?.title ?? eventRow?.title ?? title;
  const eventDate = eventRow?.timestamp != null ? formatFullDate(eventRow.timestamp, { locale: i18n.language, withTime: false }) : "";
  const userId = useAuthStore((s) => s.userId);
  // Someone else's album (shared with you) is theirs to change.
  const manageable = albumRow != null && canManageAlbum(albumRow.owner_id, userId);
  const sharedWithMe = albumRow != null && !manageable;
  const confirmDelete = useConfirmDeleteAlbum();
  const pushToast = useToastStore((s) => s.push);
  const onlineAlbums = useUserAlbumsQuery();
  const onlineAlbum = onlineAlbums.data?.find((a) => a.id === userAlbumId);
  const locked = onlineAlbum?.locked;
  const collectionIds = onlineAlbum?.collection_ids;
  const sharedCount = onlineAlbum?.shared_to.length ?? 0;
  const photoCount = loading && rows.length === 0 ? "" : t("explore.photoCount", { count: rows.length });
  const subtitle =
    eventId !== undefined
      ? joinSummary([eventDate, photoCount])
      : joinSummary([
          photoCount,
          monthSpan(rows.map((r) => r.timestamp), i18n.language),
          sharedCount > 0 ? t("albumDetail.sharedWith", { count: sharedCount }) : null,
        ]);
  const [filing, setFiling] = useState(false);

  const selection = useGridSelection(
    {},
    userAlbumId !== undefined && manageable && locked !== true ? { albumId: userAlbumId, title: liveTitle } : undefined
  );
  const [renaming, setRenaming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pickingCover, setPickingCover] = useState(false);
  const [sharing, setSharing] = useState(false);

  const toggleLock = useMutation({
    mutationFn: (change: { albumId: number; locked: boolean }) =>
      endpoints.setUserAlbumLocked(client, change.albumId, change.locked),
    onSuccess: (_, change) => {
      pushToast({ level: "info", message: t(change.locked ? "albumDetail.locked" : "albumDetail.unlocked") });
      void queryClient.invalidateQueries({ queryKey: albumKeys.userAlbums() });
    },
    onError: () => pushToast({ level: "error", message: t("albumDetail.lockFailed") }),
  });

  const leave = useMutation({
    mutationFn: (albumId: number) => endpoints.leaveSharedAlbum(client, albumId),
    onSuccess: () => {
      pushToast({ level: "info", message: t("albumDetail.left") });
      void queryClient.invalidateQueries({ queryKey: albumKeys.sharedWithMe() });
      if (userId != null) void runSync(db, { userId, reason: "manual" });
      goBackOr(router, "/albums/user/all");
    },
    onError: () => pushToast({ level: "error", message: t("albumDetail.leaveFailed") }),
  });

  const confirmLeave = (albumId: number) =>
    Alert.alert(t("albumDetail.leaveTitle", { title: liveTitle }), t("albumDetail.leaveMessage"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("albumDetail.leaveConfirm"), style: "destructive", onPress: () => leave.mutate(albumId) },
    ]);

  const coverCandidates: CoverCandidate[] = items.flatMap((item) =>
    item.photoId && item.imageHash ? [{ photoId: item.photoId, imageHash: item.imageHash }] : []
  );
  const pickCover = (photo: CoverCandidate | null) => {
    setPickingCover(false);
    if (userAlbumId === undefined) return;
    void mutations.setAlbumCover(userAlbumId, photo?.photoId ?? null, photo?.imageHash ?? null);
    pushToast({ level: "info", message: t("albumDetail.coverSet") });
  };

  const offlineHint = isOnline ? undefined : t("offline.needsConnection");
  const leaveMenu = (albumId: number): SheetOption[] => [
    {
      key: "leave",
      icon: "leave",
      label: t("albumDetail.leaveAlbum"),
      destructive: true,
      disabled: !isOnline || leave.isPending,
      hint: offlineHint,
      onPress: () => {
        setMenuOpen(false);
        confirmLeave(albumId);
      },
    },
  ];
  const menu: SheetOption[] =
    userAlbumId === undefined
      ? []
      : sharedWithMe
        ? leaveMenu(userAlbumId)
        : [
          {
            key: "rename",
            icon: "edit",
            label: t("mutations.renameAlbum"),
            disabled: !manageable,
            onPress: () => {
              setMenuOpen(false);
              setRenaming(true);
            },
          },
          {
            key: "cover",
            icon: "photo",
            label: t("albumDetail.setCover"),
            disabled: !manageable || coverCandidates.length === 0,
            onPress: () => {
              setMenuOpen(false);
              setPickingCover(true);
            },
          },
          {
            key: "share",
            icon: "sharing",
            label: t("albumShare.menu"),
            disabled: !manageable || !isOnline,
            hint: offlineHint,
            onPress: () => {
              setMenuOpen(false);
              setSharing(true);
            },
          },
          {
            key: "lock",
            icon: locked ? "unlock" : "lock",
            label: t(locked ? "albumDetail.unlockAlbum" : "albumDetail.lockAlbum"),
            disabled: !manageable || !isOnline || locked === undefined || toggleLock.isPending,
            hint: offlineHint,
            onPress: () => {
              setMenuOpen(false);
              toggleLock.mutate({ albumId: userAlbumId, locked: !locked });
            },
          },
          {
            key: "collections",
            icon: "folders",
            label: t("albumCollections.menuItem"),
            disabled: !manageable || !isOnline || collectionIds === undefined,
            hint: offlineHint,
            onPress: () => {
              setMenuOpen(false);
              setFiling(true);
            },
          },
          {
            key: "delete",
            icon: "trash",
            label: t("albumDetail.deleteAlbum"),
            destructive: true,
            disabled: !manageable,
            onPress: () => {
              setMenuOpen(false);
              confirmDelete({ id: userAlbumId, title: liveTitle }, () => goBackOr(router, "/albums"));
            },
          },
        ];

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
      router.push(photoRoute(item, userAlbumId !== undefined && userAlbumId > 0 ? { albumId: userAlbumId } : undefined));
    },
    [router, selection, userAlbumId]
  );

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={liveTitle}
        subtitle={subtitle}
        fallback="/albums"
        testID="album-detail-title"
        right={
          album !== undefined ? (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {manageable && isOnline ? (
                <Pressable
                  testID="album-share-button"
                  accessibilityRole="button"
                  accessibilityLabel={t("albumShare.menu")}
                  onPress={() => setSharing(true)}
                  hitSlop={8}
                  style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon name="share" size={22} color={theme.text} />
                </Pressable>
              ) : null}
              <Pressable
                testID="album-menu-button"
                accessibilityRole="button"
                accessibilityLabel={t("albumDetail.menu")}
                onPress={() => setMenuOpen(true)}
                hitSlop={8}
                style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="more" size={22} color={theme.text} />
              </Pressable>
            </View>
          ) : null
        }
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
            <View testID="album-empty" style={{ padding: 32, alignItems: "center" }}>
              <Text style={{ color: theme.muted }}>{t("albumDetail.empty")}</Text>
            </View>)
          }
        />
      </View>
      {selection.overlay}
      {userAlbumId !== undefined ? (
        <TextPromptModal
          visible={renaming}
          title={t("mutations.renameAlbum")}
          initialValue={liveTitle}
          submitLabel={t("mutations.rename")}
          testID="album-rename-prompt"
          onSubmit={(value) => {
            setRenaming(false);
            if (value && value !== liveTitle) void mutations.renameAlbum(userAlbumId, value);
          }}
          onCancel={() => setRenaming(false)}
        />
      ) : null}
      {eventId !== undefined && menuOpen ? (
        <EventMenu
          event={{ id: eventId, title: liveTitle, coverHash: explicitEventCover(eventRow?.cover_hash ?? null, items) }}
          photos={coverCandidates}
          onClose={() => setMenuOpen(false)}
          onDeleted={() => goBackOr(router, "/albums/events/all")}
        />
      ) : null}
      {userAlbumId !== undefined ? (
        <>
          <OptionSheet
            visible={menuOpen}
            title={liveTitle}
            options={menu}
            onClose={() => setMenuOpen(false)}
            testID="album-menu"
          />
          {sharing ? (
            <AlbumShareSheet albumId={userAlbumId} title={liveTitle} visible onClose={() => setSharing(false)} />
          ) : null}
          <AlbumCoverPicker
            visible={pickingCover}
            photos={coverCandidates}
            currentCoverHash={albumRow?.cover_hash ?? null}
            onPick={pickCover}
            onClose={() => setPickingCover(false)}
          />
          {filing && collectionIds !== undefined ? (
            <AlbumCollectionsSheet
              albumId={userAlbumId}
              title={liveTitle}
              collectionIds={collectionIds}
              onClose={() => setFiling(false)}
            />
          ) : null}
        </>
      ) : null}
    </SafeAreaView>
  );
}
