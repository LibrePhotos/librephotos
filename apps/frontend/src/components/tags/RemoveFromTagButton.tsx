import { ActionIcon, Button } from "@mantine/core";
import { IconTagOff } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE, TOOLBAR_ACTION_SIZE, TOOLBAR_CONTROL_HEIGHT } from "../../uiConstants";
import { DisabledReason } from "../common/DisabledReason";

type Props = Readonly<{ disabledReason: string | false; onRemove: () => void }>;

export function RemoveFromTagButton({ disabledReason, onRemove }: Props) {
  const { t } = useTranslation();
  return (
    <DisabledReason reason={disabledReason} position="bottom">
      <Button
        variant="default"
        h={TOOLBAR_CONTROL_HEIGHT}
        leftSection={<IconTagOff size={ICON_SIZE.toolbar} stroke={1.75} />}
        onClick={onRemove}
      >
        {t("selectionactions.removefromtag")}
      </Button>
    </DisabledReason>
  );
}

export function RemoveFromTagIcon({ disabledReason, onRemove }: Props) {
  const { t } = useTranslation();
  const label = t("selectionactions.removefromtag");
  return (
    <DisabledReason reason={disabledReason} label={label} position="bottom">
      <ActionIcon
        hiddenFrom="sm"
        variant="subtle"
        color="gray"
        size={TOOLBAR_ACTION_SIZE}
        aria-label={label}
        onClick={onRemove}
      >
        <IconTagOff size={ICON_SIZE.toolbar} stroke={1.75} />
      </ActionIcon>
    </DisabledReason>
  );
}
