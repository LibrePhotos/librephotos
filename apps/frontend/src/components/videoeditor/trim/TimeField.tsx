import { TextInput } from "@mantine/core";
import React, { useState } from "react";
import { formatPosition } from "../timeline/format";
import { parseTimecode } from "./trimTime";

type Props = Readonly<{ label: string; value: number; onChange: (time: number) => void }>;

export function TimeField({ label, value, onChange }: Props) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text === null) return;
    const time = parseTimecode(text);
    setText(null);
    if (time !== null) onChange(time);
  };
  return (
    <TextInput
      size="sm"
      aria-label={label}
      leftSection={<span>{label}</span>}
      leftSectionWidth={44}
      value={text ?? formatPosition(value)}
      inputMode="decimal"
      styles={{ input: { fontVariantNumeric: "tabular-nums" } }}
      onFocus={event => event.currentTarget.select()}
      onChange={event => setText(event.currentTarget.value)}
      onBlur={commit}
      onKeyDown={event => {
        if (event.key === "Enter") commit();
        if (event.key === "Escape") {
          setText(null);
          event.currentTarget.blur();
        }
      }}
    />
  );
}
