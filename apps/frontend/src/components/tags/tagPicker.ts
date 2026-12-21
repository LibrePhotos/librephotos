import type { ComboboxItem, ComboboxParsedItem, OptionsFilter } from "@mantine/core";
import { ancestorsOf, type TagNode } from "./tagTree";

export const TAG_SUGGESTION_LIMIT = 10;

const CREATE = "\u0001create:";

export const PATH_SEPARATOR = " › ";

export type PickerTag = Readonly<{ value: string; tag: TagNode; path: readonly string[]; label: string }>;

const sameName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

function comparePaths(a: PickerTag, b: PickerTag): number {
  const steps = Math.min(a.path.length, b.path.length);
  for (let step = 0; step < steps; step += 1) {
    const order = sameName(a.path[step] ?? "", b.path[step] ?? "");
    if (order !== 0) return order;
  }
  return a.path.length - b.path.length;
}

export function pickerTags(tags: readonly TagNode[], by: "id" | "name"): PickerTag[] {
  return tags
    .map(tag => {
      const path = [...ancestorsOf(tags, tag.id).map(step => step.name), tag.name];
      return { value: by === "id" ? String(tag.id) : tag.name, tag, path, label: path.join(PATH_SEPARATOR) };
    })
    .sort(comparePaths);
}

export const createValue = (name: string) => `${CREATE}${name}`;

export const createdName = (value: string): string | undefined =>
  value.startsWith(CREATE) ? value.slice(CREATE.length) : undefined;

export function exactTag(entries: readonly PickerTag[], typed: string): PickerTag | undefined {
  const name = typed.trim();
  return name === "" ? undefined : entries.find(entry => sameName(entry.tag.name, name) === 0);
}

function rankOf(name: string, label: string, query: string): number {
  const lowerName = name.toLowerCase();
  if (lowerName === query) return 0;
  if (lowerName.startsWith(query)) return 1;
  if (lowerName.includes(query)) return 2;
  return label.toLowerCase().includes(query) ? 3 : -1;
}

const isItem = (option: ComboboxParsedItem): option is ComboboxItem => !("group" in option);

export function tagPickerFilter(entries: readonly PickerTag[]): OptionsFilter {
  const byValue = new Map(entries.map(entry => [entry.value, entry]));
  return ({ options, search, limit }) => {
    const items = options.filter(isItem);
    const create = items.filter(item => createdName(item.value) !== undefined);
    const query = search.trim().toLowerCase();
    const ranked = items
      .filter(item => createdName(item.value) === undefined)
      .map(item => {
        const entry = byValue.get(item.value);
        return { item, rank: query === "" ? 0 : rankOf(entry?.tag.name ?? item.label, item.label, query) };
      })
      .filter(({ rank }) => rank >= 0)
      .sort((a, b) => a.rank - b.rank)
      .map(({ item }) => item);
    return [...ranked.slice(0, limit), ...create];
  };
}
