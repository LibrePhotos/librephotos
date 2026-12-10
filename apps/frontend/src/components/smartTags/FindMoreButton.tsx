import { ActionIcon, Button } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import { IconSparkles } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import { ICON_SIZE, TOOLBAR_ACTION_SIZE, TOOLBAR_CONTROL_HEIGHT } from "../../uiConstants";
import { useCompactToolbar } from "../common/useCompactToolbar";
import { SmartTagDrawer } from "./SmartTagDrawer";

type Props = Readonly<{ tagId: string; tagName: string }>;

export function FindMoreButton({ tagId, tagName }: Props) {
  const { t } = useTranslation();
  const compact = useCompactToolbar();
  const [opened, { open, close }] = useDisclosure(false);
  const label = t("smarttag.findmore");
  const icon = <IconSparkles size={ICON_SIZE.toolbar} />;
  return (
    <>
      {compact ? (
        <ActionIcon variant="subtle" size={TOOLBAR_ACTION_SIZE} aria-label={label} onClick={open}>
          {icon}
        </ActionIcon>
      ) : (
        <Button variant="subtle" h={TOOLBAR_CONTROL_HEIGHT} leftSection={icon} onClick={open}>
          {label}
        </Button>
      )}
      <SmartTagDrawer tagId={tagId} tagName={tagName} opened={opened} onClose={close} />
    </>
  );
}
