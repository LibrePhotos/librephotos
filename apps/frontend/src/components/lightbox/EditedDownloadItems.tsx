import type { Photo } from "@librephotos/api-client";
import { Menu } from "@mantine/core";
import { IconDownload, IconPhoto, IconVideo } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import { DisabledReason } from "../common/DisabledReason";
import { downloadPhotoFile } from "./downloadPhotoFile";
import { editedDownloads, waitingReason } from "./editedDownloads";

export function EditedDownloadItems({ photo }: Readonly<{ photo: Photo }>) {
  const { t } = useTranslation();
  const downloads = editedDownloads(photo);
  if (!downloads) return null;
  const { edited, original } = downloads;
  const editedReason = edited.kind !== "ready" && t(waitingReason(photo, edited.kind));
  const editedItem = (
    <Menu.Item
      leftSection={<IconDownload size={ICON_SIZE.menu} />}
      onClick={() => {
        if (edited.kind === "ready") downloadPhotoFile(edited.file);
      }}
    >
      {photo.video ? t("lightbox.download.trimmed") : t("lightbox.download.edited")}
    </Menu.Item>
  );
  return (
    <>
      {editedReason ? (
        <DisabledReason reason={editedReason} position="left">
          {editedItem}
        </DisabledReason>
      ) : (
        editedItem
      )}
      <Menu.Item
        leftSection={photo.video ? <IconVideo size={ICON_SIZE.menu} /> : <IconPhoto size={ICON_SIZE.menu} />}
        onClick={() => downloadPhotoFile(original)}
      >
        {t("lightbox.download.original")}
      </Menu.Item>
    </>
  );
}
