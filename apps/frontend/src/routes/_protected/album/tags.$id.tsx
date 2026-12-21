import type { TagAlbum } from "@librephotos/api-client";
import { Box } from "@mantine/core";
import { IconTag as Tag } from "@tabler/icons-react";
import { createFileRoute } from "@tanstack/react-router";
import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetchTagAlbumQuery, useFetchTagsQuery } from "../../../api_client/tags/hooks";
import type { EmptyStateConfig } from "../../../components/photolist/PhotoListView";
import { PhotoListView } from "../../../components/photolist/PhotoListView";
import { validatePhotoSearch } from "../../../components/photolist/photoSearch";
import { FindMoreButton } from "../../../components/smartTags/FindMoreButton";
import { EditableTagTitle } from "../../../components/tags/EditableTagTitle";
import { NestedTags } from "../../../components/tags/NestedTags";
import { TagHeaderMenu } from "../../../components/tags/TagHeaderMenu";
import { TagPath } from "../../../components/tags/TagPath";
import { PAGE_GUTTER_PX } from "../../../uiConstants";

export const Route = createFileRoute("/_protected/album/tags/$id")({
  component: AlbumTagGallery,
  remountDeps: ({ params }) => params.id,
  validateSearch: validatePhotoSearch,
});

function useTagCollection(tagAlbum: TagAlbum | undefined, editing: boolean, setEditing: (on: boolean) => void) {
  const id = tagAlbum?.id;
  const name = tagAlbum?.name;
  const ancestors = tagAlbum?.ancestors;
  return useMemo(() => {
    if (id === undefined || name === undefined) return undefined;
    return {
      path: <TagPath ancestors={ancestors ?? []} name={name} />,
      title: <EditableTagTitle tag={{ id, name }} editing={editing} onEditingChange={setEditing} />,
    };
  }, [id, name, ancestors, editing, setEditing]);
}

function AlbumTagGallery() {
  const { t } = useTranslation();
  const { id: tagID } = Route.useParams();
  const { data: tagAlbum, isLoading: fetchingTagAlbum, isError } = useFetchTagAlbumQuery(tagID || "");
  const { data: tags } = useFetchTagsQuery();
  const [editing, setEditing] = useState(false);
  const notFound = isError && !tagAlbum;
  const collection = useTagCollection(tagAlbum, editing, setEditing);
  const photosetQuery = useMemo(() => ({ tag: Number(tagID), show_all_stack_photos: true }), [tagID]);
  const parent = tagAlbum?.ancestors.at(-1);

  const emptyStateConfig: EmptyStateConfig = useMemo(
    () => ({
      icon: <Tag size={40} />,
      title: t(notFound ? "emptystate.tagnotfound.title" : "emptystate.tag.title"),
      description: t(notFound ? "emptystate.tagnotfound.description" : "emptystate.tag.hint"),
      actionLabel: parent && !notFound ? t("emptystate.tag.backto", { name: parent.name }) : t("emptystate.tag.action"),
      actionLink: parent && !notFound ? `/album/tags/${parent.id}` : "/album/tags",
    }),
    [t, notFound, parent]
  );

  const tag = tagAlbum ? { id: tagAlbum.id, name: tagAlbum.name, parent: tagAlbum.parent } : undefined;

  return (
    <PhotoListView
      title={tagAlbum ? tagAlbum.name : notFound ? t("tags") : t("loading")}
      collection={collection}
      loading={fetchingTagAlbum}
      photoset={tagAlbum ? tagAlbum.grouped_photos : []}
      idx2hash={tagAlbum ? tagAlbum.grouped_photos.flatMap(el => el.items) : []}
      emptyStateConfig={emptyStateConfig}
      albumID={tagID}
      photosetQuery={photosetQuery}
      selectable
      headerActions={tagAlbum && <FindMoreButton tagId={tagID} tagName={tagAlbum.name} />}
      headerMenu={tag && <TagHeaderMenu tag={tag} tags={tags ?? []} onRename={() => setEditing(true)} />}
      banner={
        tagAlbum && (
          <Box px={PAGE_GUTTER_PX} pb="sm">
            <NestedTags parentId={tagAlbum.id} tags={tagAlbum.children} />
          </Box>
        )
      }
    />
  );
}
