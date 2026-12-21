import { Box, Menu } from "@mantine/core";
import { IconTagOff } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE } from "../../uiConstants";
import { DisabledReason } from "../common/DisabledReason";

type Props = Readonly<{ disabledReason: string | false; onRemove: () => void }>;

export function TagSelectionItems({ disabledReason, onRemove }: Props) {
  const { t } = useTranslation();
  return (
    <Box hiddenFrom="sm">
      <DisabledReason reason={disabledReason} position="left">
        <Menu.Item leftSection={<IconTagOff size={ICON_SIZE.menu} />} onClick={onRemove}>
          {t("selectionactions.removefromtag")}
        </Menu.Item>
      </DisabledReason>
      <Menu.Divider />
    </Box>
  );
}
