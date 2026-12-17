import { ActionIcon, Menu, Tooltip } from "@mantine/core";
import { IconDownload, IconPlayerPlay, IconVideo } from "@tabler/icons-react";
import { useNavigate } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { mediaUrl } from "../../../api_client/media/mediaUrl";
import type { MakeMovie } from "./useMakeMovie";

export function MadeMovieMenu({ make, size }: Readonly<{ make: MakeMovie; size: "lg" | 44 }>) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { photo_id: photoId, image_hash: imageHash, state } = make.exported;
  if (state !== "done" || photoId === null || imageHash === null || make.active) return null;
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <Tooltip label={t("movieEditor.export.made")}>
          <ActionIcon variant="subtle" color="gray" size={size} aria-label={t("movieEditor.export.made")}>
            <IconVideo size={20} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item
          leftSection={<IconPlayerPlay size={16} />}
          onClick={() => void navigate({ to: "/photo/$id", params: { id: photoId } })}
        >
          {t("movieEditor.export.openVideo")}
        </Menu.Item>
        <Menu.Item component="a" href={mediaUrl.video(imageHash)} download leftSection={<IconDownload size={16} />}>
          {t("movieEditor.export.download")}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
