import { Group, Text } from "@mantine/core";
import { IconPlus } from "@tabler/icons-react";
import React from "react";
import type { ReactNode } from "react";
import classes from "./TagOption.module.css";
import { createdName, PATH_SEPARATOR, type PickerTag } from "./tagPicker";

type OptionInput = Readonly<{ option: Readonly<{ value: string; label?: string }> }>;

export function renderTagOption(entries: readonly PickerTag[]): (input: OptionInput) => ReactNode {
  const byValue = new Map(entries.map(entry => [entry.value, entry]));
  return ({ option }) => {
    if (createdName(option.value) !== undefined) {
      return (
        <Group gap={6} wrap="nowrap" data-create-option>
          <IconPlus size={14} aria-hidden />
          <Text span size="sm" fw={500}>
            {option.label}
          </Text>
        </Group>
      );
    }
    const entry = byValue.get(option.value);
    const above = entry ? entry.path.slice(0, -1) : [];
    return (
      <Text span size="sm">
        {above.length > 0 && (
          <Text span inherit className={classes.path}>
            {above.map(step => `${step}${PATH_SEPARATOR}`).join("")}
          </Text>
        )}
        {entry?.tag.name ?? option.label ?? option.value}
      </Text>
    );
  };
}
