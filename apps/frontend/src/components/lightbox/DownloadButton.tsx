import type { Photo } from "@librephotos/api-client";
import { ActionIcon } from "@mantine/core";
import { IconDownload } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { DisabledReason } from "../common/DisabledReason";
import { downloadPhotoFile } from "./downloadPhotoFile";
import { photoToGiveAway, waitingReason } from "./editedDownloads";
import { TOOLBAR_BUTTON, TOOLBAR_ICON_SIZE } from "./LightboxToolbarButton";

export function DownloadButton({ photo }: Readonly<{ photo: Photo }>) {
  const { t } = useTranslation();
  const shown = photoToGiveAway(photo);
  const label = t("sharing.reach.download");
  return (
    <DisabledReason
      reason={shown.kind !== "ready" && t(waitingReason(photo, shown.kind))}
      label={label}
      position="bottom"
    >
      <ActionIcon
        {...TOOLBAR_BUTTON}
        aria-label={label}
        onClick={() => {
          if (shown.kind === "ready") downloadPhotoFile(shown.file);
        }}
      >
        <IconDownload size={TOOLBAR_ICON_SIZE} />
      </ActionIcon>
    </DisabledReason>
  );
}
