import { Menu } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconArrowMerge, IconCornerDownRight, IconEdit, IconTrash } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import React, { useRef } from "react";
import { useTranslation } from "react-i18next";
import { useDeleteTagMutation, useMergeTagsMutation, useMoveTagMutation } from "../../api_client/tags/hooks";
import { ICON_SIZE } from "../../uiConstants";
import { TagDeleteModal } from "../album/TagDeleteModal";
import { HeaderActionsMenu } from "../photolist/HeaderActionsMenu";
import { TagTargetModal } from "./TagTargetModal";
import type { TagNode } from "./tagTree";

type Props = Readonly<{
  tag: TagNode;
  tags: readonly TagNode[];
  onRename: () => void;
}>;

export function TagHeaderMenu({ tag, tags, onRename }: Props) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const trigger = useRef<HTMLButtonElement>(null);
  const [moveOpened, move] = useDisclosure(false);
  const [mergeOpened, merge] = useDisclosure(false);
  const [deleteOpened, remove] = useDisclosure(false);
  const moveTag = useMoveTagMutation();
  const mergeTags = useMergeTagsMutation();
  const deleteTag = useDeleteTagMutation();

  const openTag = (id: number | null) =>
    void navigate(id === null ? { to: "/album/tags" } : { to: "/album/tags/$id", params: { id: String(id) } });
  const closeAndFocus = (close: () => void) => () => {
    close();
    trigger.current?.focus();
  };

  return (
    <>
      <HeaderActionsMenu label={t("tagalbum.actions")} triggerRef={trigger}>
        <Menu.Item leftSection={<IconEdit size={ICON_SIZE.menu} />} onClick={onRename}>
          {t("rename")}
        </Menu.Item>
        <Menu.Item leftSection={<IconCornerDownRight size={ICON_SIZE.menu} />} onClick={move.open}>
          {t("tagalbum.moveto")}
        </Menu.Item>
        <Menu.Item leftSection={<IconArrowMerge size={ICON_SIZE.menu} />} onClick={merge.open}>
          {t("tagalbum.mergeinto")}
        </Menu.Item>
        <Menu.Divider />
        <Menu.Item color="red" leftSection={<IconTrash size={ICON_SIZE.menu} />} onClick={remove.open}>
          {t("tagalbum.deletetag")}
        </Menu.Item>
      </HeaderActionsMenu>
      <TagTargetModal
        opened={moveOpened}
        onClose={closeAndFocus(move.close)}
        mode="move"
        tag={tag}
        tags={tags}
        onSubmit={target =>
          moveTag.mutate({ id: tag.id, name: tag.name, parent: target?.id ?? null, parentName: target?.name ?? null })
        }
      />
      <TagTargetModal
        opened={mergeOpened}
        onClose={closeAndFocus(merge.close)}
        mode="merge"
        tag={tag}
        tags={tags}
        onSubmit={target => {
          if (!target) return;
          mergeTags.mutate(
            { id: target.id, name: target.name, sourceId: tag.id, sourceName: tag.name },
            { onSuccess: () => openTag(target.id) }
          );
        }}
      />
      <TagDeleteModal
        opened={deleteOpened}
        onClose={closeAndFocus(remove.close)}
        name={tag.name}
        hasInside={tags.some(other => other.parent === tag.id)}
        onConfirm={() => deleteTag.mutate({ id: tag.id, name: tag.name }, { onSuccess: () => openTag(tag.parent) })}
      />
    </>
  );
}
