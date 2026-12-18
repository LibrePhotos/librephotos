import { Button, Stack, Text } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import { useTranslation } from "react-i18next";
import { useLibraryDrop } from "../timeline/useLibraryDrop";
import classes from "./Workspace.module.css";

export function EmptyMovie({ onAdd }: Readonly<{ onAdd: () => void }>) {
  const { t } = useTranslation();
  const drop = useLibraryDrop(null);
  return (
    <Stack
      className={classes.empty}
      align="center"
      justify="center"
      gap="sm"
      data-drop={drop.slot !== null || undefined}
      onDragOver={drop.onDragOver}
      onDragLeave={drop.onDragLeave}
      onDrop={drop.onDrop}
    >
      <Text c="dimmed" size="sm">
        {t("movieEditor.emptyMovie")}
      </Text>
      <Button size="md" radius="xl" leftSection={<IconPlus size={18} />} onClick={onAdd}>
        {t("movieEditor.addClips")}
      </Button>
    </Stack>
  );
}
