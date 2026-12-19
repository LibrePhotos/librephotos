import type { Photo } from "@librephotos/api-client";
import { canEdit } from "@librephotos/photo-editor/engine/canEdit";
import { ActionIcon } from "@mantine/core";
import { IconCut, IconPhotoEdit } from "@tabler/icons-react";
import React, { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { DisabledReason } from "../common/DisabledReason";
import { photoEditor } from "../editor/LazyPhotoEditor";
import { trimEditor } from "../videoeditor/trim/LazyTrimEditor";
import { useLightboxCommands } from "./lightboxCommands";
import { TOOLBAR_BUTTON, TOOLBAR_ICON_SIZE } from "./LightboxToolbarButton";
import { useEditorJustClosed, usePhotoEditorLauncher } from "./photoEditorLauncher";

type Props = Readonly<{
  /** The viewer's own photo with its details loaded. */
  photo: Photo;
  type: string;
}>;

/**
 * Edit (E): opens the photo editor on the viewer's own still photo, drawn switched on for a photo
 * that has an edit. A browser that cannot run the
 * editor (no WebGL2 with float targets) keeps the button, which says why it does nothing.
 */
export function LightboxEditButton({ photo, type }: Props) {
  const { t } = useTranslation();
  const open = usePhotoEditorLauncher();
  const commands = useLightboxCommands();
  const editorClosed = useEditorJustClosed();
  const supported = useMemo(canEdit, []);
  const video = type === "video" || photo.video;
  const editable = open !== null;
  const usable = editable && (video || supported);

  useEffect(() => {
    if (!usable || open === null) return;
    return commands.on("edit", open);
  }, [usable, open, commands]);

  if (!editable) return null;
  const edited = video
    ? photo.trim !== null && photo.trim !== undefined
    : photo.edit !== null && photo.edit !== undefined && photo.edit.rendition !== "none";
  const label = video ? t(edited ? "trim.openTrimmed" : "trim.open") : t(edited ? "editor.openEdited" : "editor.open");
  const prefetch = video ? trimEditor.prefetch : photoEditor.prefetch;
  return (
    <DisabledReason reason={!video && !supported && t("editor.unsupported.short")} label={label} position="bottom">
      <ActionIcon
        {...TOOLBAR_BUTTON}
        aria-label={label}
        mod={{ active: edited }}
        // Back from the editor: the viewer's focus trap puts the focus here.
        data-autofocus={editorClosed || undefined}
        onClick={open}
        // The editor is its own chunk: fetched once the pointer or the focus says it may be wanted.
        onPointerEnter={prefetch}
        onFocus={prefetch}
      >
        {video ? <IconCut size={TOOLBAR_ICON_SIZE} /> : <IconPhotoEdit size={TOOLBAR_ICON_SIZE} />}
      </ActionIcon>
    </DisabledReason>
  );
}
