import { ApiError } from "@librephotos/api-client";
import React from "react";
import { useTranslation } from "react-i18next";
import { useFetchTagsQuery, useRenameTagMutation } from "../../api_client/tags/hooks";
import { TitleNameField, TitleRenameButton, useTitleFocusReturn } from "../common/EditableTitle";

type Tag = Readonly<{ id: number; name: string }>;

function TagTitleField({ tag, onDone }: Readonly<{ tag: Tag; onDone: (byKey: boolean) => void }>) {
  const { t } = useTranslation();
  const { data: tags } = useFetchTagsQuery();
  const rename = useRenameTagMutation({ reportsErrors: true, announces: false });
  const existing = (tags ?? []).filter(other => other.id !== tag.id).map(other => other.name);
  return (
    <TitleNameField
      title={tag.name}
      label={t("tagalbum.renametag")}
      existing={existing}
      taken={name => t("tagalbum.tagalreadyexists", { name })}
      pending={rename.isPending}
      onRename={(newName, done, refused) =>
        rename.mutate(
          { id: tag.id, name: tag.name, newName },
          {
            onSuccess: done,
            onError: error => refused((error instanceof ApiError && error.serverMessage) || t("toasts.requestfailed")),
          }
        )
      }
      onDone={onDone}
    />
  );
}

type Props = Readonly<{ tag: Tag; editing: boolean; onEditingChange: (editing: boolean) => void }>;

export function EditableTagTitle({ tag, editing, onEditingChange }: Props) {
  const { button, done } = useTitleFocusReturn(onEditingChange);
  if (editing) return <TagTitleField tag={tag} onDone={done} />;
  return <TitleRenameButton ref={button} title={tag.name} onEdit={() => onEditingChange(true)} />;
}
