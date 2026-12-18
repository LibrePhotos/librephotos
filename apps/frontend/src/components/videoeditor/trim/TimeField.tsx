import { TextInput } from "@mantine/core";
import React, { useState } from "react";
import { formatPosition } from "../timeline/format";
import { parseTimecode } from "./trimTime";

type Props = Readonly<{
  label: string;
  value: number;
  accepts: (time: number) => boolean;
  onChange: (time: number) => void;
}>;

export function TimeField({ label, value, accepts, onChange }: Props) {
  const [text, setText] = useState<string | null>(null);
  const [refused, setRefused] = useState(false);
  const commit = () => {
    if (text === null) return;
    const time = parseTimecode(text);
    setText(null);
    if (time === null || !accepts(time)) {
      setRefused(true);
      return;
    }
    onChange(time);
  };
  return (
    <TextInput
      size="sm"
      aria-label={label}
      aria-invalid={refused || undefined}
      error={refused}
      leftSection={<span>{label}</span>}
      leftSectionWidth={44}
      value={text ?? formatPosition(value)}
      inputMode="decimal"
      styles={{ input: { fontVariantNumeric: "tabular-nums" } }}
      onFocus={event => event.currentTarget.select()}
      onChange={event => {
        setRefused(false);
        setText(event.currentTarget.value);
      }}
      onBlur={commit}
      onKeyDown={event => {
        if (event.key === "Enter") commit();
        if (event.key === "Escape") {
          setText(null);
          setRefused(false);
          event.currentTarget.blur();
        }
      }}
    />
  );
}
