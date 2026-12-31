import { ancestorsOf, type TagNode } from "./tagTree";

const TAG_SUGGESTION_LIMIT = 10;

export const PATH_SEPARATOR = " › ";

export type PickerTag = Readonly<{ value: string; tag: TagNode; path: readonly string[]; label: string }>;

export type PickerRow =
  Readonly<{ kind: "tag"; entry: PickerTag; taken: boolean }> | Readonly<{ kind: "create"; name: string }>;

export type PickerList = Readonly<{ rows: readonly PickerRow[]; more: number; best: number | null }>;

export type PickerRules = Readonly<{ taken: readonly string[]; creates: boolean; limit?: number }>;

const sortOrder = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });

export const sameName = (a: string, b: string) =>
  a.trim().localeCompare(b.trim(), undefined, { sensitivity: "accent" }) === 0;

function comparePaths(a: PickerTag, b: PickerTag): number {
  const steps = Math.min(a.path.length, b.path.length);
  for (let step = 0; step < steps; step += 1) {
    const order = sortOrder(a.path[step] ?? "", b.path[step] ?? "");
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

const EQUAL = 1;

function rankOf(entry: PickerTag, query: string): number {
  const name = entry.tag.name.trim();
  if (name === query) return 0;
  if (sameName(name, query)) return EQUAL;
  const lowerName = name.toLowerCase();
  const lowerQuery = query.toLowerCase();
  if (lowerName.startsWith(lowerQuery)) return 2;
  if (lowerName.includes(lowerQuery)) return 3;
  return entry.label.toLowerCase().includes(lowerQuery) ? 4 : -1;
}

type Ranked = Readonly<{ entry: PickerTag; rank: number }>;

function ranked(entries: readonly PickerTag[], query: string): Ranked[] {
  if (query === "") return entries.map(entry => ({ entry, rank: 0 }));
  return entries
    .map(entry => ({ entry, rank: rankOf(entry, query) }))
    .filter(({ rank }) => rank >= 0)
    .sort((a, b) => a.rank - b.rank);
}

export const isPickable = (row: PickerRow) => row.kind === "create" || !row.taken;

function bestRow(query: string, shown: readonly Ranked[], rows: readonly PickerRow[]): number | null {
  if (query === "") return null;
  const first = rows[0];
  if (shown[0] && shown[0].rank <= EQUAL) return first && isPickable(first) ? 0 : null;
  const open = rows.findIndex(row => row.kind === "tag" && !row.taken);
  if (open !== -1) return open;
  return shown.length === 0 && rows.length > 0 ? 0 : null;
}

export function pickerList(entries: readonly PickerTag[], typed: string, rules: PickerRules): PickerList {
  const query = typed.trim();
  const matches = ranked(entries, query);
  const shown = matches.slice(0, rules.limit ?? TAG_SUGGESTION_LIMIT);
  const tagRows: PickerRow[] = shown.map(({ entry }) => ({
    kind: "tag",
    entry,
    taken: rules.taken.includes(entry.tag.name),
  }));
  const known =
    matches.some(({ rank }) => rank <= EQUAL) || rules.taken.some(name => sameName(name, query)) || query === "";
  const rows: PickerRow[] = rules.creates && !known ? [...tagRows, { kind: "create", name: query }] : tagRows;
  return { rows, more: matches.length - shown.length, best: bestRow(query, shown, rows) };
}

export function nameFor(entries: readonly PickerTag[], typed: string): string {
  const name = typed.trim();
  const exact = entries.find(entry => entry.tag.name === name) ?? entries.find(entry => sameName(entry.tag.name, name));
  return exact?.tag.name ?? name;
}
