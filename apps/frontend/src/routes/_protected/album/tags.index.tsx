import type { TagList } from "@librephotos/api-client";
import { Menu } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconArrowMerge as ArrowMerge,
  IconEdit as Edit,
  IconTag as Tag,
  IconTrash as Trash,
} from "@tabler/icons-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useDeleteTagMutation,
  useFetchTagsQuery,
  useMergeTagsMutation,
  useRenameTagMutation,
} from "../../../api_client/tags/hooks";
import { TAG_SORT } from "../../../components/album/albumSortConfigs";
import { AlbumSortMenu } from "../../../components/album/AlbumSortMenu";
import { cardTitle } from "../../../components/album/cardTitle";
import { TagDeleteModal } from "../../../components/album/TagDeleteModal";
import { TagMergeModal } from "../../../components/album/TagMergeModal";
import { TagRenameModal } from "../../../components/album/TagRenameModal";
import { useAlbumSort } from "../../../components/album/useAlbumSort";
import { CollectionCard } from "../../../components/common/CollectionCard";
import { ErrorState } from "../../../components/common/ErrorState";
import { useListFailure } from "../../../components/common/useListFailure";
import { PageHeader } from "../../../components/PageHeader";
import { LibraryEmptyState } from "../../../components/preparation/LibraryEmptyState";
import { TileGrid } from "../../../components/virtual/TileGrid";
import { useAlbumListGridConfig } from "../../../hooks/useAlbumListGridConfig";

type TagListEntry = TagList[number];

// One empty list while loading, so the sorted list is not recomputed on every render
const NO_TAGS: TagList = [];

export const Route = createFileRoute("/_protected/album/tags/")({
  component: AlbumTag,
});

function AlbumTag() {
  const { t } = useTranslation();
  const tagsQuery = useFetchTagsQuery();
  const { data, isFetching } = tagsQuery;
  const tags = data ?? NO_TAGS;
  const listFailure = useListFailure(tagsQuery);
  const sizing = useAlbumListGridConfig();
  const hasTags = tags.length > 0;
  const tagSort = useAlbumSort(TAG_SORT, tags);

  const renameTag = useRenameTagMutation();
  const deleteTag = useDeleteTagMutation();
  const mergeTags = useMergeTagsMutation();

  const [selectedTag, setSelectedTag] = useState<{ id: number; name: string } | null>(null);
  const [isRenameOpen, { open: openRename, close: closeRename }] = useDisclosure(false);
  const [isMergeOpen, { open: openMerge, close: closeMerge }] = useDisclosure(false);
  const [isDeleteOpen, { open: openDelete, close: closeDelete }] = useDisclosure(false);

  function startRename(tag: { id: number; name: string }) {
    setSelectedTag(tag);
    openRename();
  }

  function startMerge(tag: { id: number; name: string }) {
    setSelectedTag(tag);
    openMerge();
  }

  function startDelete(tag: { id: number; name: string }) {
    setSelectedTag(tag);
    openDelete();
  }

  function renderCover(tag: TagListEntry, size: number) {
    return (
      <CollectionCard
        size={size}
        title={cardTitle(tag.name)}
        meta={t("numberofphotos", { count: tag.photo_count, number: tag.photo_count })}
        covers={tag.cover_photos.slice(0, 1)}
        placeholder={<Tag />}
        renderLink={props => <Link {...props} to="/album/tags/$id" params={{ id: String(tag.id) }} />}
        menuLabel={t("moreactions")}
        menuItems={
          <>
            <Menu.Item leftSection={<Edit size={14} />} onClick={() => startRename(tag)}>
              {t("rename")}
            </Menu.Item>
            <Menu.Item leftSection={<ArrowMerge size={14} />} onClick={() => startMerge(tag)}>
              {t("tagalbum.merge")}
            </Menu.Item>
            <Menu.Item leftSection={<Trash size={14} />} onClick={() => startDelete(tag)}>
              {t("delete")}
            </Menu.Item>
          </>
        }
      />
    );
  }

  return (
    <div>
      <PageHeader
        title={t("tags")}
        loading={isFetching}
        subtitle={t("tagalbum.showingtags", { count: tags.length, number: tags.length })}
        actions={hasTags ? <AlbumSortMenu {...tagSort.menu} /> : null}
      />
      {listFailure ? (
        <ErrorState failure={listFailure} />
      ) : !isFetching && !hasTags ? (
        <LibraryEmptyState
          icon={<Tag size={40} />}
          title={t("emptystate.tags.title")}
          description={t("emptystate.tags.description")}
          actionLabel={t("emptystate.goToLibrary")}
          actionLink="/library"
        />
      ) : (
        <TileGrid
          scrollRestorationId="album-tags"
          items={tagSort.sorted}
          orderKey={tagSort.orderKey}
          getKey={tag => tag.id}
          sizing={sizing}
          renderItem={renderCover}
        />
      )}

      <TagRenameModal
        opened={isRenameOpen}
        onClose={closeRename}
        tagName={selectedTag?.name}
        existingNames={tags.map(tag => tag.name)}
        onSubmit={newName => {
          if (selectedTag) {
            renameTag.mutate({ id: selectedTag.id, name: selectedTag.name, newName });
          }
        }}
      />

      <TagMergeModal
        opened={isMergeOpen}
        onClose={closeMerge}
        target={selectedTag}
        tags={tags}
        onSubmit={source => {
          if (selectedTag) {
            mergeTags.mutate({
              id: selectedTag.id,
              name: selectedTag.name,
              sourceId: source.id,
              sourceName: source.name,
            });
          }
        }}
      />

      <TagDeleteModal
        opened={isDeleteOpen}
        onClose={closeDelete}
        onConfirm={() => {
          if (selectedTag) {
            deleteTag.mutate({ id: selectedTag.id, name: selectedTag.name });
          }
        }}
      />
    </div>
  );
}
