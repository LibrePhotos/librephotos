import { useDisclosure } from "@mantine/hooks";
import type React from "react";
import { useState } from "react";
import { isPickable, nameFor, pickerList, type PickerRow, type PickerRules, type PickerTag } from "./tagPickerRules";

export type TagPick = Readonly<{ kind: "tag"; entry: PickerTag }> | Readonly<{ kind: "create"; name: string }>;

export type PickerHandlers = Readonly<{
  typed: string;
  onTypedChange: (typed: string) => void;
  onPick: (pick: TagPick) => void;
  onSubmitEmpty?: () => void;
  onBackspaceEmpty?: () => void;
  onEscape?: () => void;
  splitsPaste?: boolean;
}>;

function nextPickable(rows: readonly PickerRow[], from: number | null, step: 1 | -1): number | null {
  const pickable = rows.flatMap((row, index) => (isPickable(row) ? [index] : []));
  if (pickable.length === 0) return null;
  if (from === null) return step === 1 ? (pickable[0] ?? null) : (pickable[pickable.length - 1] ?? null);
  const at = pickable.indexOf(from);
  return pickable[(at + step + pickable.length) % pickable.length] ?? null;
}

const asPick = (row: PickerRow): TagPick =>
  row.kind === "create" ? { kind: "create", name: row.name } : { kind: "tag", entry: row.entry };

function pastedPicks(entries: readonly PickerTag[], text: string, taken: readonly string[]): TagPick[] {
  const seen = new Set(taken);
  return text.split(",").flatMap(part => {
    const name = nameFor(entries, part);
    if (name === "" || seen.has(name)) return [];
    seen.add(name);
    const entry = entries.find(known => known.tag.name === name);
    return [entry ? { kind: "tag", entry } : { kind: "create", name }];
  });
}

export function useTagPicker(entries: readonly PickerTag[], rules: PickerRules, handlers: PickerHandlers) {
  const { typed, onTypedChange, onPick } = handlers;
  const [open, { set: setOpen }] = useDisclosure(false);
  const [cursor, setCursor] = useState<number | null>(null);
  const list = pickerList(entries, typed, rules);
  const highlight = open ? (cursor ?? list.best) : null;

  const show = (next: boolean) => {
    setOpen(next);
    setCursor(null);
  };
  const type = (text: string) => {
    onTypedChange(text);
    show(true);
  };
  const pickAt = (index: number) => {
    const row = list.rows[index];
    if (!row || !isPickable(row)) return;
    onTypedChange("");
    show(false);
    onPick(asPick(row));
  };

  const commit = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (highlight !== null) {
      event.preventDefault();
      pickAt(highlight);
    } else if (typed.trim() !== "" || event.key === ",") {
      event.preventDefault();
    } else if (event.key === "Enter" && handlers.onSubmitEmpty) {
      event.preventDefault();
      handlers.onSubmitEmpty();
    }
  };

  const escape = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (open || typed !== "") event.stopPropagation();
    if (open) show(false);
    else if (typed !== "") onTypedChange("");
    else handlers.onEscape?.();
  };

  const arrow = (event: React.KeyboardEvent<HTMLInputElement>, step: 1 | -1) => {
    event.preventDefault();
    if (!open) show(true);
    else setCursor(nextPickable(list.rows, highlight, step));
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") arrow(event, 1);
    else if (event.key === "ArrowUp") arrow(event, -1);
    else if (event.key === "Enter" || event.key === ",") commit(event);
    else if (event.key === "Escape") escape(event);
    else if (event.key === "Backspace" && typed === "") handlers.onBackspaceEmpty?.();
  };

  const onPaste = (event: React.ClipboardEvent<HTMLInputElement>) => {
    const text = `${typed}${event.clipboardData.getData("text/plain")}`;
    if (!handlers.splitsPaste || !text.includes(",")) return;
    event.preventDefault();
    onTypedChange("");
    show(false);
    pastedPicks(entries, text, rules.taken).forEach(onPick);
  };

  return {
    list,
    open,
    highlight,
    holdsEscape: open || typed !== "",
    setOpen: show,
    type,
    pickAt,
    onKeyDown,
    onPaste,
  };
}
