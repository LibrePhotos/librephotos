import { Anchor, Group, Loader, Menu } from "@mantine/core";
import { IconFolderSearch } from "@tabler/icons-react";
import type { ParseKeys } from "i18next";
import React, { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useDesktopAppQuery, useShowInFolderMutation } from "../../api_client/server";
import { notification } from "../../service/notifications";
import { SHOW_IN_FOLDER } from "../../service/notifications/toastIds";
import { ICON_SIZE } from "../../uiConstants";

type Props = Readonly<{ photoId: string }>;

const FILE_MANAGERS: Partial<Record<string, ParseKeys>> = {
  windows: "showinfolder.windows",
  macos: "showinfolder.macos",
  linux: "showinfolder.linux",
};

const LINK_ICON_SIZE = 14;

function useShowInFolder(photoId: string) {
  const { t } = useTranslation();
  const { data } = useDesktopAppQuery({ enabled: true });
  const { mutate, isPending } = useShowInFolderMutation();
  const label = data?.available ? FILE_MANAGERS[data.platform ?? ""] : undefined;
  return { label: label && t(label), isPending, show: () => mutate(photoId) };
}

export function ShowInFolderItem({ photoId }: Props) {
  const { label, show } = useShowInFolder(photoId);
  useEffect(() => notification.hide(SHOW_IN_FOLDER), []);
  if (!label) return null;
  return (
    <Menu.Item leftSection={<IconFolderSearch size={ICON_SIZE.menu} />} onClick={show}>
      {label}
    </Menu.Item>
  );
}

export function ShowInFolderLink({ photoId }: Props) {
  const { label, show, isPending } = useShowInFolder(photoId);
  if (!label) return null;
  return (
    <Anchor component="button" type="button" size="xs" aria-busy={isPending} onClick={show}>
      <Group gap={4} wrap="nowrap">
        {isPending ? <Loader size={LINK_ICON_SIZE} /> : <IconFolderSearch size={LINK_ICON_SIZE} aria-hidden />}
        {label}
      </Group>
    </Anchor>
  );
}
