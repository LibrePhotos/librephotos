import { useMemo, useState } from "react";
import { Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import { useUserAlbumsQuery } from "@librephotos/api-client";
import { userAlbums, type AppDatabase } from "@librephotos/local-db";
import { Icon } from "@/components/Icon";
import { useReactiveQuery } from "@/db/provider";
import { useTheme } from "@/theme";
import { DEFAULT_USER_ALBUM_SORT, USER_ALBUM_SORTS, type UserAlbumSort } from "@/lib/albumSort";
import { useAuthStore } from "@/stores/auth";
import { useSettingsStore } from "@/stores/settings";
import { AlbumsListScreen, type AlbumBadge, type AlbumCard } from "./AlbumsListScreen";
import { canManageAlbum, useConfirmDeleteAlbum } from "./useDeleteAlbum";
import {
  collectionCounts,
  collectionIdsByAlbum,
  effectiveCollectionFilter,
  inCollection,
  useAlbumCollectionsQuery,
  type CollectionFilter,
} from "./albumCollections";
import { CollectionChips } from "./CollectionChips";
import { ManageCollectionsSheet } from "./ManageCollectionsSheet";

/** The menu's words for each order (`albumSort.<key>`). */
const SORT_LABEL_KEYS: Record<UserAlbumSort, string> = {
  name: "albumSort.name",
  created_desc: "albumSort.created_desc",
  created_asc: "albumSort.created_asc",
  count_desc: "albumSort.count_desc",
  updated_desc: "albumSort.updated_desc",
};

/**
 * My Albums ("View all"): the album grid with a sort menu in the header (the
 * choice persists on the device) and long-press to delete one of your albums.
 */
export function MyAlbumsScreen() {
  const { t } = useTranslation();
  const sort = useSettingsStore((s) => s.albumSort);
  const setSort = useSettingsStore((s) => s.setAlbumSort);
  const userId = useAuthStore((s) => s.userId);
  const theme = useTheme();
  const confirmDelete = useConfirmDeleteAlbum();
  const online = useUserAlbumsQuery();
  const collectionsQuery = useAlbumCollectionsQuery();
  const [chosen, setChosen] = useState<CollectionFilter>(undefined);
  const [managing, setManaging] = useState(false);
  const filter = effectiveCollectionFilter(chosen, collectionsQuery.data);
  const idsByAlbum = useMemo(() => collectionIdsByAlbum(online.data), [online.data]);
  const loadCards = async (db: AppDatabase): Promise<AlbumCard[]> =>
    (await userAlbums(db, sort)).map((a) => ({
      id: a.id,
      title: a.title,
      coverHash: a.cover_hash,
      photoCount: a.photo_count,
      ownerId: a.owner_id,
      shared: a.shared === 1,
      sharedWithMe: !canManageAlbum(a.owner_id, userId),
    }));
  const { data: allCards } = useReactiveQuery(["user-albums", sort, userId], loadCards, [] as AlbumCard[]);
  const counts = useMemo(() => collectionCounts(allCards.map((card) => card.id), idsByAlbum), [allCards, idsByAlbum]);

  const badgesFor = useMemo(() => {
    const flags = new Map((online.data ?? []).map((album) => [album.id, album]));
    return (card: AlbumCard): AlbumBadge[] => {
      const album = flags.get(card.id);
      const badges: AlbumBadge[] = [];
      if (album?.locked) badges.push("locked");
      if (album?.public) badges.push("public");
      if (card.sharedWithMe) badges.push("sharedWithMe");
      else if (card.shared) badges.push("shared");
      return badges;
    };
  }, [online.data]);

  return (
    <>
      <AlbumsListScreen
        title={t("explore.myAlbums")}
        query={async (db) => (await loadCards(db)).filter((card) => inCollection(idsByAlbum.get(card.id), filter))}
        queryKey={filter === undefined ? ["user-albums", sort, userId] : ["user-albums", sort, userId, filter, online.dataUpdatedAt]}
        hrefFor={(albumId) => `/albums/user/${albumId}`}
        creatable
        empty={
          filter === undefined
            ? undefined
            : { title: t("albumCollections.emptyTitle"), hint: t("albumCollections.emptyHint") }
        }
        headerActions={
          <Pressable
            testID="albums-collections-button"
            accessibilityRole="button"
            accessibilityLabel={t("albumCollections.manage")}
            onPress={() => setManaging(true)}
            hitSlop={8}
            style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
          >
            <Icon name="folders" size={22} color={filter === undefined ? theme.text : theme.brand} />
          </Pressable>
        }
        listHeader={
          <CollectionChips
            collections={collectionsQuery.data ?? []}
            counts={counts}
            value={filter}
            onChange={setChosen}
          />
        }
        sort={{
          value: sort,
          isDefault: sort === DEFAULT_USER_ALBUM_SORT,
          options: USER_ALBUM_SORTS.map((key) => ({ key, label: t(SORT_LABEL_KEYS[key]), onSelect: () => setSort(key) })),
        }}
        badgesFor={badgesFor}
        onLongPressItem={(album) => {
          if (canManageAlbum(album.ownerId ?? null, userId)) confirmDelete(album);
        }}
      />
      {managing ? <ManageCollectionsSheet counts={counts.byCollection} onClose={() => setManaging(false)} /> : null}
    </>
  );
}
