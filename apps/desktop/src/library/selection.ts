import { t } from "../i18n";
import type { BulkResult } from "../lib/runBounded";

export type Selection = Readonly<{ selecting: boolean; ids: readonly string[]; keepOpen: boolean }>;

export type SelectionEvent =
  | Readonly<{ type: "enter" }>
  | Readonly<{ type: "clear" }>
  | Readonly<{ type: "toggle"; id: string }>
  | Readonly<{ type: "range"; ids: readonly string[] }>
  | Readonly<{ type: "selectAll"; ids: readonly string[] }>
  | Readonly<{ type: "deselectAll" }>
  | Readonly<{ type: "only"; ids: readonly string[] }>
  | Readonly<{ type: "listChanged"; ids: ReadonlySet<string> }>;

export const SELECTION_OFF: Selection = { selecting: false, ids: [], keepOpen: false };

const NONE: readonly string[] = [];

function withAll(ids: readonly string[], more: readonly string[]): readonly string[] {
  const have = new Set(ids);
  const out = [...ids];
  for (const id of more) {
    if (have.has(id)) continue;
    have.add(id);
    out.push(id);
  }
  return out;
}

function closedIfEmpty(ids: readonly string[], keepOpen: boolean): Selection {
  return ids.length === 0 && !keepOpen ? SELECTION_OFF : { selecting: true, ids, keepOpen };
}

export function nextSelection(s: Selection, e: SelectionEvent): Selection {
  switch (e.type) {
    case "enter":
      return s.selecting ? s : { selecting: true, ids: NONE, keepOpen: true };
    case "clear":
      return SELECTION_OFF;
    case "toggle": {
      const ids = s.ids.includes(e.id) ? s.ids.filter(id => id !== e.id) : [...s.ids, e.id];
      return closedIfEmpty(ids, s.keepOpen);
    }
    case "range":
      return closedIfEmpty(withAll(s.ids, e.ids), s.keepOpen);
    case "selectAll":
      return { selecting: true, ids: withAll(NONE, e.ids), keepOpen: true };
    case "deselectAll":
      return { selecting: true, ids: NONE, keepOpen: true };
    case "only":
      return { selecting: true, ids: withAll(NONE, e.ids), keepOpen: true };
    case "listChanged": {
      if (!s.selecting) return s;
      const left = s.ids.filter(id => e.ids.has(id));
      return left.length === s.ids.length ? s : closedIfEmpty(left, s.keepOpen);
    }
  }
}

export function rangeIds(list: readonly string[], anchor: string | undefined, target: string): readonly string[] {
  const to = list.indexOf(target);
  if (to < 0) return NONE;
  const from = anchor === undefined ? -1 : list.indexOf(anchor);
  if (from < 0) return [target];
  return from <= to ? list.slice(from, to + 1) : list.slice(to, from + 1);
}

export const rangeAnchor = (s: Selection): string | undefined => s.ids.at(-1);

export function selectionLabel(count: number): string {
  return t("selectionbar.count", { count });
}

export function leftToDo<T extends { id: string }>(result: BulkResult<T>): string[] {
  return [...result.failed.map(f => f.item.id), ...result.pending.map(f => f.id)];
}

export type BulkReport = { title: string; failures: { name: string; error: string }[]; kept: number };

export function reportOf<T extends { name: string }>(result: BulkResult<T>, title: string, kept: number): BulkReport | null {
  if (result.failed.length === 0 && result.partial.length === 0) return null;
  return {
    title,
    failures: [...result.failed, ...result.partial].map(f => ({ name: f.item.name, error: f.error })),
    kept,
  };
}
