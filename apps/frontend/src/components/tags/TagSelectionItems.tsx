import { Box, Menu } from "@mantine/core";
import { IconTagOff } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import { DisabledReason } from "../common/DisabledReason";
import { useRemoveFromTag, type RemoveFromTagOptions } from "./useRemoveFromTag";

type Props = RemoveFromTagOptions & Readonly<{ disabledReason: string | false }>;

export function TagSelectionItems({ disabledReason, ...options }: Props) {
  const { t } = useTranslation();
  const onRemove = useRemoveFromTag(options);
  return (
    <Box hiddenFrom="sm">
      <Menu.Divider />
      <Menu.Label>{t("tagalbum.actions")}</Menu.Label>
      <DisabledReason reason={disabledReason} position="left">
        <Menu.Item leftSection={<IconTagOff size={ICON_SIZE.menu} />} onClick={onRemove}>
          {t("selectionactions.removefromtag")}
        </Menu.Item>
      </DisabledReason>
    </Box>
  );
}
