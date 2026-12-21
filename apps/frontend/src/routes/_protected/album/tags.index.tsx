import type { TagList } from "@librephotos/api-client";
import { Menu } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import {
  IconArrowMerge as ArrowMerge,
  IconCornerDownRight as CornerDownRight,
  IconEdit as Edit,
  IconTag as Tag,
  IconTrash as Trash,
} from "@tabler/icons-react";
import { createFileRoute, Link } from "@tanstack/react-router";
import React, { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useDeleteTagMutation,
  useFetchTagsQuery,
  useMergeTagsMutation,
  useMoveTagMutation,
  useRenameTagMutation,
} from "../../../api_client/tags/hooks";
import { TAG_SORT } from "../../../components/album/albumSortConfigs";
import { AlbumSortMenu } from "../../../components/album/AlbumSortMenu";
import { cardTitle } from "../../../components/album/cardTitle";
import { TagDeleteModal } from "../../../components/album/TagDeleteModal";
import { TagRenameModal } from "../../../components/album/TagRenameModal";
import { useAlbumSort } from "../../../components/album/useAlbumSort";
import { CollectionCard } from "../../../components/common/CollectionCard";
import { ErrorState } from "../../../components/common/ErrorState";
import { useListFailure } from "../../../components/common/useListFailure";
import { PageHeader } from "../../../components/PageHeader";
import { LibraryEmptyState } from "../../../components/preparation/LibraryEmptyState";
import { NewTag } from "../../../components/tags/NestedTags";
import { tagMeta } from "../../../components/tags/tagMeta";
import { TagTargetModal } from "../../../components/tags/TagTargetModal";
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
  const topLevel = useMemo(() => tags.filter(tag => tag.parent === null), [tags]);
  const listFailure = useListFailure(tagsQuery);
  const sizing = useAlbumListGridConfig();
  const hasTags = topLevel.length > 0;
  const tagSort = useAlbumSort(TAG_SORT, topLevel);

  const renameTag = useRenameTagMutation();
  const deleteTag = useDeleteTagMutation();
  const mergeTags = useMergeTagsMutation();
  const moveTag = useMoveTagMutation();

  const [selectedTag, setSelectedTag] = useState<TagListEntry | null>(null);
  const [isRenameOpen, { open: openRename, close: closeRename }] = useDisclosure(false);
  const [isMoveOpen, { open: openMove, close: closeMove }] = useDisclosure(false);
  const [isMergeOpen, { open: openMerge, close: closeMerge }] = useDisclosure(false);
  const [isDeleteOpen, { open: openDelete, close: closeDelete }] = useDisclosure(false);

  const start = (open: () => void) => (tag: TagListEntry) => {
    setSelectedTag(tag);
    open();
  };
  const startRename = start(openRename);
  const startMove = start(openMove);
  const startMerge = start(openMerge);
  const startDelete = start(openDelete);

  function renderCover(tag: TagListEntry, size: number) {
    return (
      <CollectionCard
        size={size}
        title={cardTitle(tag.name)}
        meta={tagMeta(t, tag)}
        covers={tag.cover_photos.slice(0, 1)}
        placeholder={<Tag />}
        renderLink={props => <Link {...props} to="/album/tags/$id" params={{ id: String(tag.id) }} />}
        menuLabel={t("moreactions")}
        menuItems={
          <>
            <Menu.Item leftSection={<Edit size={14} />} onClick={() => startRename(tag)}>
              {t("rename")}
            </Menu.Item>
            <Menu.Item leftSection={<CornerDownRight size={14} />} onClick={() => startMove(tag)}>
              {t("tagalbum.moveto")}
            </Menu.Item>
            <Menu.Item leftSection={<ArrowMerge size={14} />} onClick={() => startMerge(tag)}>
              {t("tagalbum.mergeinto")}
            </Menu.Item>
            <Menu.Item color="red" leftSection={<Trash size={14} />} onClick={() => startDelete(tag)}>
              {t("tagalbum.deletetag")}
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
        subtitle={t("tagalbum.showingtags", { count: topLevel.length, number: topLevel.length })}
        actions={
          <>
            <NewTag parentId={null} variant="header" />
            {hasTags && <AlbumSortMenu {...tagSort.menu} />}
          </>
        }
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

      <TagTargetModal
        opened={isMoveOpen}
        onClose={closeMove}
        mode="move"
        tag={selectedTag}
        tags={tags}
        onSubmit={target => {
          if (selectedTag) {
            moveTag.mutate({
              id: selectedTag.id,
              name: selectedTag.name,
              parent: target?.id ?? null,
              parentName: target?.name ?? null,
            });
          }
        }}
      />

      <TagTargetModal
        opened={isMergeOpen}
        onClose={closeMerge}
        mode="merge"
        tag={selectedTag}
        tags={tags}
        onSubmit={target => {
          if (selectedTag && target) {
            mergeTags.mutate({
              id: target.id,
              name: target.name,
              sourceId: selectedTag.id,
              sourceName: selectedTag.name,
            });
          }
        }}
      />

      <TagDeleteModal
        opened={isDeleteOpen}
        onClose={closeDelete}
        name={selectedTag?.name ?? ""}
        hasInside={(selectedTag?.child_count ?? 0) > 0}
        onConfirm={() => {
          if (selectedTag) {
            deleteTag.mutate({ id: selectedTag.id, name: selectedTag.name });
          }
        }}
      />
    </div>
  );
}
