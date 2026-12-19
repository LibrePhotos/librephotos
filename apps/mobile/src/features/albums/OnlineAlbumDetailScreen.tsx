import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { sql } from "drizzle-orm";
import { useTranslation } from "react-i18next";
import {
  useThingAlbumQuery,
  usePlaceAlbumQuery,
  useTagAlbumQuery,
} from "@librephotos/api-client";
import { OnlinePhotoGrid } from "@/components/OnlinePhotoGrid";
import { Icon } from "@/components/Icon";
import { useGridSelection } from "@/features/selection/useGridSelection";
import { goBackOr } from "@/lib/navigation";
import { useReactiveQuery } from "@/db/provider";
import { flattenGroupedPhotos } from "@/lib/pigPhoto";
import { ScreenHeader } from "@/components/ScreenHeader";
import { useTheme } from "@/theme";
import { TagMenu } from "./TagMenu";
import { joinSummary } from "./albumSummary";

export type AlbumKind = "thing" | "place" | "tag";

const MIRROR_TABLE: Record<AlbumKind, string> = {
  thing: "thing_album",
  place: "place_album",
  tag: "tag_album",
};

/**
 * A thing/place/tag album's photo grid. The album *lists* are mirrored, but
 * per-album membership is not (doc 02 §1) — so the grid is fetched online via
 * api-client with a clear offline state. The title comes from the mirror
 * (instant, offline-safe); the grid comes from the network.
 */
export function OnlineAlbumDetailScreen({ kind, id }: { kind: AlbumKind; id: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const selection = useGridSelection();
  const [menuOpen, setMenuOpen] = useState(false);

  const thing = useThingAlbumQuery(kind === "thing" ? id : undefined);
  const place = usePlaceAlbumQuery(kind === "place" ? id : undefined);
  const tag = useTagAlbumQuery(kind === "tag" ? id : undefined);
  const query = kind === "thing" ? thing : kind === "place" ? place : tag;

  // Mirror title (offline-safe); fall back to the fetched album's title.
  const { data: mirrorTitle } = useReactiveQuery(
    ["named-album-title", kind, id],
    async (db) =>
      (
        await db.get<{ title: string } | undefined>(
          sql.raw(`SELECT title FROM ${MIRROR_TABLE[kind]} WHERE id = ${Number(id) || 0}`)
        )
      )?.title ?? null,
    null
  );

  const items = useMemo(() => flattenGroupedPhotos(query.data?.grouped_photos), [query.data]);
  // Thing/place albums expose `title`; tag albums expose `name`.
  const fetchedTitle = query.data
    ? ("title" in query.data ? query.data.title : query.data.name)
    : null;
  const title = mirrorTitle ?? fetchedTitle ?? "";
  const days = new Set((query.data?.grouped_photos ?? []).flatMap((group) => (group.date ? [group.date.slice(0, 10)] : []))).size;
  const subtitle = query.data
    ? joinSummary([t("explore.photoCount", { count: items.length }), days > 0 ? t("albumDetail.dayCount", { count: days }) : null])
    : null;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }} edges={["top"]}>
      <ScreenHeader
        title={title}
        subtitle={subtitle}
        fallback="/albums"
        testID="album-detail-title"
        right={
          kind === "tag" ? (
            <Pressable
              testID="tag-menu-button"
              accessibilityRole="button"
              accessibilityLabel={t("tag.menu")}
              onPress={() => setMenuOpen(true)}
              hitSlop={8}
              style={{ width: 40, height: 40, alignItems: "center", justifyContent: "center" }}
            >
              <Icon name="more" size={22} color={theme.text} />
            </Pressable>
          ) : null
        }
      />
      <View style={{ flex: 1 }}>
        <OnlinePhotoGrid
          testID="album-detail-grid"
          items={items}
          isLoading={query.isLoading}
          isError={query.isError}
          offlineMessage={t("albumDetail.offline")}
          emptyMessage={t("albumDetail.empty")}
          selection={selection}
        />
      </View>
      {selection.overlay}
      {menuOpen ? (
        <TagMenu
          tag={{ id: Number(id), name: title }}
          onClose={() => setMenuOpen(false)}
          onDeleted={() => goBackOr(router, "/albums/tags/all")}
        />
      ) : null}
    </SafeAreaView>
  );
}
