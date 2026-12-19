import { useState } from "react";
import { YourPlacesRow } from "@/features/places/YourPlacesRow";
import { useTranslation } from "react-i18next";
import { firstCoverHash, placeAlbumsList, tagAlbumsList, thingAlbumsList, type AppDatabase, type NamedAlbumRow } from "@librephotos/local-db";
import { DEFAULT_NAMED_ALBUM_SORT, NAMED_ALBUM_SORTS, PLACE_SORTS, type NamedAlbumSort } from "@/lib/albumSort";
import { AlbumsListScreen } from "./AlbumsListScreen";
import type { AlbumKind } from "./OnlineAlbumDetailScreen";
import { TagMenu, type TagRef } from "./TagMenu";
import { useTagCovers } from "./tagCovers";

const LISTS: Record<AlbumKind, { title: string; list: (db: AppDatabase, sort: NamedAlbumSort) => Promise<NamedAlbumRow[]>; path: "things" | "places" | "tags" }> = {
  thing: { title: "explore.things", list: thingAlbumsList, path: "things" },
  place: { title: "explore.places", list: placeAlbumsList, path: "places" },
  tag: { title: "explore.tags", list: tagAlbumsList, path: "tags" },
};

export function NamedAlbumsListScreen({ kind }: { kind: AlbumKind }) {
  const { t } = useTranslation();
  const [sort, setSort] = useState<NamedAlbumSort>(DEFAULT_NAMED_ALBUM_SORT);
  const [menuTag, setMenuTag] = useState<TagRef | null>(null);
  const { title, list, path } = LISTS[kind];
  const sorts = kind === "place" ? PLACE_SORTS : NAMED_ALBUM_SORTS;
  const tagCovers = useTagCovers();

  return (
    <>
      <AlbumsListScreen
        title={t(title)}
        queryKey={[`${kind}-albums`, sort]}
        query={async (db) =>
          (await list(db, sort)).map((a) => ({
            id: a.id,
            title: a.title,
            coverHash: firstCoverHash(a.cover_hashes),
            photoCount: a.photo_count,
          }))
        }
        hrefFor={(albumId) => `/albums/${path}/${albumId}`}
        testID={`${path}-list`}
        sort={{
          value: sort,
          isDefault: sort === DEFAULT_NAMED_ALBUM_SORT,
          options: sorts.map((key) => ({ key, label: t(`albumSort.${key}`), onSelect: () => setSort(key) })),
        }}
        listHeader={kind === "place" ? <YourPlacesRow /> : undefined}
        fallbackCovers={kind === "tag" ? tagCovers : undefined}
        onLongPressItem={kind === "tag" ? (album) => setMenuTag({ id: album.id, name: album.title }) : undefined}
      />
      {menuTag ? <TagMenu key={menuTag.id} tag={menuTag} onClose={() => setMenuTag(null)} /> : null}
    </>
  );
}
