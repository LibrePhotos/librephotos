import { Text } from "@mantine/core";
import React from "react";
import type { ReactNode } from "react";
import { pathPrefixes, type TagNode } from "./tagTree";

type Shown = Readonly<{ path: string; name: string }>;

function TagOptionLabel({ path, name }: Shown) {
  return (
    <Text span size="sm">
      {path && (
        <Text span inherit c="dimmed">
          {path}
        </Text>
      )}
      {name}
    </Text>
  );
}

type OptionInput = Readonly<{ option: Readonly<{ value: string; label?: string }> }>;

export function renderTagOption(tags: readonly TagNode[], by: "id" | "name"): (input: OptionInput) => ReactNode {
  const prefix = pathPrefixes(tags);
  const byValue = new Map(tags.map(tag => [by === "id" ? String(tag.id) : tag.name, tag]));
  return ({ option }) => {
    const tag = byValue.get(option.value);
    return <TagOptionLabel path={tag ? prefix(tag.id) : ""} name={tag?.name ?? option.label ?? option.value} />;
  };
}
