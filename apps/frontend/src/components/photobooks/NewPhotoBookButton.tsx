import { ActionIcon, Button, Tooltip } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE, TOOLBAR_ACTION_SIZE, TOOLBAR_CONTROL_HEIGHT } from "../../uiConstants";

type Props = Readonly<{ onClick: () => void }>;

export function NewPhotoBookButton({ onClick }: Props) {
  const { t } = useTranslation();
  const label = t("photoBooks.new");
  return (
    <>
      <Button
        visibleFrom="sm"
        variant="light"
        h={TOOLBAR_CONTROL_HEIGHT}
        leftSection={<IconPlus size={ICON_SIZE.toolbar} />}
        onClick={onClick}
      >
        {label}
      </Button>
      <Tooltip label={label} hiddenFrom="sm">
        <ActionIcon hiddenFrom="sm" variant="light" size={TOOLBAR_ACTION_SIZE} aria-label={label} onClick={onClick}>
          <IconPlus size={ICON_SIZE.toolbar} />
        </ActionIcon>
      </Tooltip>
    </>
  );
}
