import type { PhotoBookDocument } from "@librephotos/api-client";
import { findItem } from "../document/query";
import { spreadIndexOf, spreadsOf } from "../layout/spreads";

export type BookSelection = Readonly<{
  spread: number;
  items: readonly string[];
  editing: string | null;
  reposition: string | null;
}>;

export const START: BookSelection = { spread: 0, items: [], editing: null, reposition: null };

export function validSelection(document: PhotoBookDocument, selection: BookSelection): BookSelection {
  const last = Math.max(0, spreadsOf(document).length - 1);
  const spread = Math.min(Math.max(0, selection.spread), last);
  const items = selection.items.filter(id => findItem(document, id) !== null);
  const editing =
    selection.editing !== null && findItem(document, selection.editing)?.item.kind === "text"
      ? selection.editing
      : null;
  const reposition =
    selection.reposition !== null && findItem(document, selection.reposition)?.item.kind === "photo"
      ? selection.reposition
      : null;
  const same =
    spread === selection.spread &&
    items.length === selection.items.length &&
    editing === selection.editing &&
    reposition === selection.reposition;
  return same ? selection : { spread, items, editing, reposition };
}

export const showSpread = (selection: BookSelection, spread: number): BookSelection =>
  selection.spread === spread && selection.items.length === 0
    ? selection
    : { spread, items: [], editing: null, reposition: null };

export function spreadOfItem(document: PhotoBookDocument, itemId: string): number | null {
  const found = findItem(document, itemId);
  return found === null ? null : spreadIndexOf(found.pageIndex);
}

export function selectItems(
  document: PhotoBookDocument,
  selection: BookSelection,
  ids: readonly string[],
  mode: "replace" | "toggle" = "replace"
): BookSelection {
  const next =
    mode === "replace"
      ? [...ids]
      : ids.reduce<string[]>(
          (current, id) => (current.includes(id) ? current.filter(other => other !== id) : [...current, id]),
          [...selection.items]
        );
  const first = next[0];
  const spread = first === undefined ? selection.spread : (spreadOfItem(document, first) ?? selection.spread);
  return { spread, items: next, editing: null, reposition: null };
}

export const editTextSelection = (selection: BookSelection, itemId: string | null): BookSelection => ({
  ...selection,
  items: itemId === null ? selection.items : [itemId],
  editing: itemId,
  reposition: null,
});

export const repositionSelection = (selection: BookSelection, itemId: string | null): BookSelection => ({
  ...selection,
  items: itemId === null ? selection.items : [itemId],
  editing: null,
  reposition: itemId,
});

export const isSelected = (selection: BookSelection, itemId: string) => selection.items.includes(itemId);
