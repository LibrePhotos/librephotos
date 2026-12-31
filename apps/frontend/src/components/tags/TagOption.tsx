import { Group, Text } from "@mantine/core";
import { IconCheck, IconPlus } from "@tabler/icons-react";
import React from "react";
import { useTranslation } from "react-i18next";
import classes from "./TagOption.module.css";
import { PATH_SEPARATOR, type PickerRow } from "./tagPickerRules";

export function TagOption({ row }: Readonly<{ row: PickerRow }>) {
  const { t } = useTranslation();
  if (row.kind === "create") {
    return (
      <Group gap={6} wrap="nowrap" data-create-option>
        <IconPlus size={14} aria-hidden />
        <Text span size="sm" fw={500}>
          {t("tagpicker.create", { name: row.name })}
        </Text>
      </Group>
    );
  }
  const above = row.entry.path.slice(0, -1);
  return (
    <Group gap={6} wrap="nowrap" justify="space-between">
      <Text span size="sm">
        {above.length > 0 && (
          <Text span inherit className={classes.path}>
            {above.map(step => `${step}${PATH_SEPARATOR}`).join("")}
          </Text>
        )}
        {row.entry.tag.name}
      </Text>
      {row.taken && <IconCheck size={14} className={classes.check} role="img" aria-label={t("tagpicker.added")} />}
    </Group>
  );
}
