import { useDisclosure } from "@mantine/hooks";
import React from "react";
import { useTranslation } from "react-i18next";
import { useFetchTagsQuery, useRemoveFromTagMutation } from "../../api_client/tags/hooks";
import { ConfirmModal } from "../modals/ConfirmModal";
import { pickedPhotos, selectAllOf, selectedCount } from "../photolist/photoListSelection";
import type { PhotoRef, Selected } from "../photolist/photoListSelection";

export type RemoveFromTagOptions = Readonly<{
  tagId: number | string | undefined;
  name: string;
  selected: Selected<PhotoRef>;
  onDone: () => void;
}>;

export function useRemoveFromTag({ tagId, name, selected, onDone }: RemoveFromTagOptions) {
  const { t } = useTranslation();
  const remove = useRemoveFromTagMutation();
  const { data: tags } = useFetchTagsQuery();
  const [asking, ask] = useDisclosure(false);
  const id = Number(tagId);
  const count = selectedCount(selected);
  const hasInside = (tags ?? []).some(tag => tag.parent === id);
  const leavesSomeOut = selected.kind === "all" && selected.leftOut > 0;

  const send = () => {
    remove.mutate({
      id,
      name,
      photos: pickedPhotos(selected).map(photo => photo.id),
      selectAll: selectAllOf(selected),
      count,
      hasInside,
    });
    onDone();
  };

  const dialog = (
    <ConfirmModal
      opened={asking}
      onClose={ask.close}
      onConfirm={() => {
        ask.close();
        send();
      }}
      title={t(leavesSomeOut ? "tagalbum.removecountquestion" : "tagalbum.removeallquestion", { count, name })}
      message={t(hasInside ? "tagalbum.removeallinside" : "tagalbum.removeallstay")}
      confirmLabel={t("selectionactions.removefromtag")}
    />
  );

  return { onRemove: selected.kind === "all" ? ask.open : send, dialog };
}
