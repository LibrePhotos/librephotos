import { TextInput } from "@mantine/core";
import { useRef, useState } from "react";
import { formatPosition } from "../timeline/format";
import classes from "./Inspector.module.css";

export function parseTime(text: string): number | null {
  const parts = text.trim().split(":");
  if (parts.length > 3 || parts.some(part => part.trim() === "" || !/^\d+(\.\d+)?$/.test(part.trim()))) return null;
  return parts.reduce((total, part) => total * 60 + Number(part), 0);
}

export type TimeFieldProps = Readonly<{ label: string; value: number; onSet: (value: number) => void }>;

export function TimeField({ label, value, onSet }: TimeFieldProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const escaped = useRef(false);
  const shown = formatPosition(value);
  const finish = () => {
    if (draft !== null && !escaped.current) {
      const parsed = parseTime(draft);
      if (parsed !== null && Math.abs(parsed - value) > 1e-3) onSet(parsed);
    }
    escaped.current = false;
    setDraft(null);
  };
  return (
    <TextInput
      size="xs"
      className={classes.timeField}
      leftSection={<span className={classes.fieldKey}>{label}</span>}
      leftSectionWidth={36}
      aria-label={label}
      inputMode="decimal"
      value={draft ?? shown}
      onFocus={event => {
        setDraft(shown);
        event.currentTarget.select();
      }}
      onChange={event => setDraft(event.currentTarget.value)}
      onBlur={finish}
      onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Enter") event.currentTarget.blur();
        if (event.key === "Escape") {
          escaped.current = true;
          event.currentTarget.blur();
        }
      }}
    />
  );
}
