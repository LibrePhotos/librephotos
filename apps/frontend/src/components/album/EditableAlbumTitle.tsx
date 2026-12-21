import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { useFetchUserAlbumsQuery, useRenameUserAlbumMutation } from "../../api_client/albums/hooks";
import { TitleNameField, TitleRenameButton, useTitleFocusReturn } from "../common/EditableTitle";

type Props = Readonly<{ albumId: string; title: string }>;

function TitleField({ albumId, title, onDone }: Props & Readonly<{ onDone: () => void }>) {
  const { t } = useTranslation();
  // The other titles, for the duplicate check; usually cached from My Albums.
  const { data: albums } = useFetchUserAlbumsQuery();
  const rename = useRenameUserAlbumMutation();
  const existing = (albums ?? []).filter(album => String(album.id) !== albumId).map(album => album.title);
  return (
    <TitleNameField
      title={title}
      label={t("useralbum.renamealbum")}
      existing={existing}
      taken={name => t("useralbum.albumalreadyexists", { name })}
      pending={rename.isPending}
      onRename={(newTitle, done, refused) =>
        rename.mutate({ id: albumId, title, newTitle }, { onSuccess: done, onError: () => refused() })
      }
      onDone={onDone}
    />
  );
}

/**
 * A user album's title for its owner: click it to rename it in place (Immich, Apple), Enter or
 * leaving the field saves, Escape cancels. The ⋯ menu's Rename dialog stays for the keyboard path
 * people know from My Albums.
 */
export function EditableAlbumTitle({ albumId, title }: Props) {
  const [editing, setEditing] = useState(false);
  const button = useTitleFocusReturn(editing);
  if (editing) return <TitleField albumId={albumId} title={title} onDone={() => setEditing(false)} />;
  return <TitleRenameButton ref={button} title={title} onEdit={() => setEditing(true)} />;
}
