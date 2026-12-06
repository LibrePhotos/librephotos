import type { Photo } from "@librephotos/api-client";
import { Menu } from "@mantine/core";
import { IconDownload } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import { downloadPhotoFile } from "./downloadPhotoFile";
import { EditedDownloadItems } from "./EditedDownloadItems";
import { editedDownloads, originalFile } from "./editedDownloads";

export function DownloadItems({ photo }: Readonly<{ photo: Photo }>) {
  const { t } = useTranslation();
  if (editedDownloads(photo)) return <EditedDownloadItems photo={photo} />;
  return (
    <Menu.Item
      leftSection={<IconDownload size={ICON_SIZE.menu} />}
      onClick={() => downloadPhotoFile(originalFile(photo))}
    >
      {t("lightbox.download.photo")}
    </Menu.Item>
  );
}
