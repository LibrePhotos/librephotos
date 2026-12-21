import { TagsInput, type TagsInputProps } from "@mantine/core";
import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { renderTagOption } from "./TagOption";
import {
  createdName,
  createValue,
  exactTag,
  pickerTags,
  TAG_SUGGESTION_LIMIT,
  tagPickerFilter,
  type PickerTag,
} from "./tagPicker";
import type { TagNode } from "./tagTree";

type Props = Readonly<
  Omit<
    TagsInputProps,
    | "data"
    | "value"
    | "onChange"
    | "searchValue"
    | "onSearchChange"
    | "filter"
    | "renderOption"
    | "limit"
    | "splitChars"
  > & {
    ref?: React.Ref<HTMLInputElement>;
    tags: readonly TagNode[];
    excluded?: readonly string[];
    value: readonly string[];
    onChange: (names: string[]) => void;
    typed: string;
    onTypedChange: (typed: string) => void;
  }
>;

const lower = (name: string) => name.trim().toLowerCase();

function selectedOption(input: HTMLInputElement): HTMLElement | null {
  const list = input.getAttribute("aria-controls");
  if (!list) return null;
  return document.getElementById(list)?.querySelector<HTMLElement>("[data-combobox-selected]") ?? null;
}

function namesOf(entries: readonly PickerTag[], values: readonly string[]): string[] {
  const names = values.map(value => {
    const name = (createdName(value) ?? value).trim();
    return exactTag(entries, name)?.tag.name ?? name;
  });
  const seen = new Set<string>();
  return names.filter(name => {
    if (name === "" || seen.has(lower(name))) return false;
    seen.add(lower(name));
    return true;
  });
}

type Offer = Readonly<{ value: string; label: string }>;

function offersFor(entries: readonly PickerTag[], taken: ReadonlySet<string>, query: string, createLabel: string) {
  const alreadyThere = taken.has(lower(query));
  const offered: Offer[] = alreadyThere
    ? []
    : entries.filter(entry => !taken.has(lower(entry.tag.name))).map(({ value, label }) => ({ value, label }));
  const creates = query !== "" && !exactTag(entries, query) && !alreadyThere;
  return creates ? [...offered, { value: createValue(query), label: createLabel }] : offered;
}

function firstPick(entries: readonly PickerTag[], offers: readonly Offer[], query: string): string | undefined {
  const first = tagPickerFilter(entries)({ options: [...offers], search: query, limit: TAG_SUGGESTION_LIMIT })[0];
  return first && "value" in first ? first.value : undefined;
}

export function typedPick(tags: readonly TagNode[], taken: readonly string[], typed: string): string | undefined {
  const entries = pickerTags(tags, "name");
  const query = typed.trim();
  if (query === "") return undefined;
  const pick = firstPick(entries, offersFor(entries, new Set(taken.map(lower)), query, ""), query);
  return pick === undefined ? undefined : namesOf(entries, [pick])[0];
}

export function TagPickerInput({
  tags,
  excluded = [],
  value,
  onChange,
  typed,
  onTypedChange,
  onKeyDown,
  comboboxProps,
  ...rest
}: Props) {
  const { t } = useTranslation();
  const entries = useMemo(() => pickerTags(tags, "name"), [tags]);
  const filter = useMemo(() => tagPickerFilter(entries), [entries]);
  const query = typed.trim();
  const data = offersFor(
    entries,
    new Set([...excluded, ...value].map(lower)),
    query,
    t("tagpicker.create", { name: query })
  );
  const commit = (values: readonly string[]) => onChange(namesOf(entries, values));

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || query === "" || (event.key !== "Enter" && event.key !== ",")) return;
    const selected = selectedOption(event.currentTarget);
    if (selected) {
      if (event.key === ",") {
        event.preventDefault();
        selected.click();
      }
      return;
    }
    event.preventDefault();
    const pick = firstPick(entries, data, query);
    onTypedChange("");
    if (pick !== undefined) commit([...value, pick]);
  };

  return (
    <TagsInput
      {...rest}
      acceptValueOnBlur={false}
      value={[...value]}
      onChange={commit}
      searchValue={typed}
      onSearchChange={onTypedChange}
      data={data}
      filter={filter}
      limit={TAG_SUGGESTION_LIMIT}
      renderOption={renderTagOption(entries)}
      selectFirstOptionOnChange
      splitChars={[","]}
      onKeyDown={handleKeyDown}
      comboboxProps={comboboxProps}
    />
  );
}
