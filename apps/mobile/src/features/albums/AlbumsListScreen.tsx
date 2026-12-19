import { useMemo, useState, type ReactElement, type ReactNode } from "react";
import { Pressable, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { FlashList } from "@shopify/flash-list";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useRouter, type Href } from "expo-router";
import { mediaHeaders, squareThumbnailUrl } from "@librephotos/api-client";
import { useReactiveQuery, type ReactiveQueryKey } from "@/db/provider";
import type { AppDatabase } from "@librephotos/local-db";
import { TextPromptModal } from "@/components/TextPromptModal";
import { Icon, type IconName } from "@/components/Icon";
import { TILE_FOCUS } from "@/components/PhotoTile";
import { OptionSheet } from "@/components/OptionSheet";
import { useMutations } from "@/mutations/useMutations";
import { useAccessToken } from "@/hooks/use-access-token";
import { serverAddress } from "@/lib/apiClient";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useTheme } from "@/theme";

export type AlbumBadge = "locked" | "public" | "shared" | "sharedWithMe";

export type AlbumCard = {
  id: number;
  title: string;
  coverHash: string | null;
  photoCount: number;
  /** User albums: who owns it (null for one made offline), for what long-press may offer. */
  ownerId?: number | null;
  shared?: boolean;
  sharedWithMe?: boolean;
};

export type AlbumListSort = {
  value: string;
  isDefault: boolean;
  options: { key: string; label: string; onSelect: () => void }[];
};

const BADGE_ICONS: Record<AlbumBadge, IconName> = {
  locked: "lock",
  public: "public",
  shared: "people",
  sharedWithMe: "person",
};

const BADGE_LABELS: Record<AlbumBadge, string> = {
  locked: "albumDetail.badgeLocked",
  public: "albumDetail.badgePublic",
  shared: "albumDetail.badgeShared",
  sharedWithMe: "albumDetail.badgeSharedWithMe",
};

/** A grid of album cover cards (My Albums, Events), rendered from the mirror. */
export function AlbumsListScreen({
  title,
  query,
  hrefFor,
  creatable = false,
  empty,
  queryKey,
  headerActions,
  sort,
  badgesFor,
  onLongPressItem,
  listHeader,
  fallbackCovers,
  testID = "albums-list",
}: {
  title: string;
  query: (db: AppDatabase) => Promise<AlbumCard[]>;
  queryKey: ReactiveQueryKey;
  hrefFor: (id: number) => Href;
  /** My Albums: show a "New album" affordance (empty album, offline-capable). */
  creatable?: boolean;
  empty?: { title: string; hint: string };
  /** Extra header buttons, before "New album" (My Albums: the sort menu). */
  headerActions?: ReactNode;
  sort?: AlbumListSort;
  badgesFor?: (album: AlbumCard) => AlbumBadge[];
  /** My Albums: long-press a card to delete the album. */
  onLongPressItem?: (album: AlbumCard) => void;
  listHeader?: ReactElement;
  fallbackCovers?: ReadonlyMap<number, string>;
  testID?: string;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const token = useAccessToken();
  const base = serverAddress();
  const mutations = useMutations();
  const { width } = useWindowDimensions();
  const size = useMemo(() => Math.floor((width - 48) / 2), [width]);
  const headers = useMemo(() => mediaHeaders(token), [token]);
  const { data: albums, loading } = useReactiveQuery(queryKey, query, [] as AlbumCard[]);
  const [creating, setCreating] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const selectedSort = sort?.options.find((option) => option.key === sort.value);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={title}
        fallback="/albums"
        right={
          headerActions || sort || creatable ? (
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              {headerActions}
              {sort ? (
                <Pressable
                  testID="albums-sort-button"
                  accessibilityRole="button"
                  accessibilityLabel={`${t("albumSort.button")}: ${selectedSort?.label ?? ""}`}
                  onPress={() => setSortOpen(true)}
                  hitSlop={8}
                  style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
                >
                  <Icon name="sort" size={22} color={sort.isDefault ? theme.text : theme.brand} />
                </Pressable>
              ) : null}
              {creatable ? (
                <Pressable testID="album-create-button" onPress={() => setCreating(true)} hitSlop={8} style={{ paddingHorizontal: 8 }}>
                  <Text style={{ color: theme.brand, fontWeight: "700" }}>+ {t("mutations.newAlbum")}</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null
        }
      />
      <FlashList
        testID={testID}
        data={albums}
        numColumns={2}
        keyExtractor={(a) => String(a.id)}
        contentContainerStyle={{ padding: 12 }}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
            loading ? null : (
          <View testID="albums-empty" style={{ padding: 32, alignItems: "center" }}>
            <Text style={{ color: theme.muted }}>{empty?.title ?? t("explore.noAlbums")}</Text>
            {empty ? (
              <Text style={{ color: theme.muted, fontSize: 12, marginTop: 6, textAlign: "center" }}>{empty.hint}</Text>
            ) : null}
          </View>)
          }
        renderItem={({ item }) => {
          const badges = badgesFor?.(item) ?? [];
          const coverHash = item.coverHash ?? fallbackCovers?.get(item.id) ?? null;
          return (
          <Pressable
            testID={`album-${item.id}`}
            onPress={() => router.push(hrefFor(item.id))}
            onLongPress={onLongPressItem ? () => onLongPressItem(item) : undefined}
            style={{ width: size, margin: 4 }}
          >
            <Image
              testID={`album-cover-${item.id}`}
              style={{ width: size, height: size, borderRadius: 10, backgroundColor: theme.card }}
              source={coverHash ? { uri: squareThumbnailUrl(base, coverHash), headers } : undefined}
              contentFit="cover"
              contentPosition={TILE_FOCUS}
              cachePolicy="disk"
            />
            {badges.length > 0 ? (
              <View
                testID={`album-badges-${item.id}`}
                style={{ position: "absolute", top: 6, right: 6, flexDirection: "row", gap: 4 }}
              >
                {badges.map((badge) => (
                  <View
                    key={badge}
                    testID={`album-badge-${badge}-${item.id}`}
                    accessible
                    accessibilityLabel={t(BADGE_LABELS[badge])}
                    style={{ backgroundColor: "rgba(0,0,0,0.55)", borderRadius: 10, padding: 3 }}
                  >
                    <Icon name={BADGE_ICONS[badge]} size={14} color="#fff" />
                  </View>
                ))}
              </View>
            ) : null}
            <Text numberOfLines={1} style={{ color: theme.text, fontWeight: "600", marginTop: 6 }}>
              {item.title}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 12 }}>
              {t("explore.photoCount", { count: item.photoCount })}
            </Text>
          </Pressable>
          );
        }}
      />
      {sort ? (
        <OptionSheet
          visible={sortOpen}
          title={t("albumSort.title")}
          testID="albums-sort-sheet"
          onClose={() => setSortOpen(false)}
          options={sort.options.map((option) => ({
            key: option.key,
            label: option.label,
            selected: option.key === sort.value,
            onPress: () => {
              setSortOpen(false);
              option.onSelect();
            },
          }))}
        />
      ) : null}
      {creatable ? (
        <TextPromptModal
          visible={creating}
          title={t("mutations.newAlbum")}
          placeholder={t("mutations.albumName")}
          submitLabel={t("mutations.create")}
          testID="albums-create-prompt"
          onSubmit={(value) => {
            setCreating(false);
            if (value) void mutations.createAlbum(value, []);
          }}
          onCancel={() => setCreating(false)}
        />
      ) : null}
    </SafeAreaView>
  );
}
