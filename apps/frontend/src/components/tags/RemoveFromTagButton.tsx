import { Button } from "@mantine/core";
import { IconTagOff } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE, TOOLBAR_CONTROL_HEIGHT } from "../../uiConstants";
import { DisabledReason } from "../common/DisabledReason";
import { useRemoveFromTag, type RemoveFromTagOptions } from "./useRemoveFromTag";

type Props = RemoveFromTagOptions & Readonly<{ disabledReason: string | false }>;

export function RemoveFromTagButton({ disabledReason, ...options }: Props) {
  const { t } = useTranslation();
  const remove = useRemoveFromTag(options);
  return (
    <DisabledReason reason={disabledReason} position="bottom">
      <Button
        variant="default"
        h={TOOLBAR_CONTROL_HEIGHT}
        leftSection={<IconTagOff size={ICON_SIZE.toolbar} stroke={1.75} />}
        onClick={remove}
      >
        {t("selectionactions.removefromtag")}
      </Button>
    </DisabledReason>
  );
}
