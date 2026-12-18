import type { PhotoBookDocument, PhotoBookPhotoItem, PhotoBookTextItem } from "@librephotos/api-client";
import { findItem } from "../document/query";
import type { BookSelection } from "../editor/selection";
import { spreadPages, spreadsOf } from "../layout/spreads";

export type Selected =
  | Readonly<{ kind: "none" }>
  | Readonly<{ kind: "photo"; item: PhotoBookPhotoItem; pageId: string }>
  | Readonly<{ kind: "text"; item: PhotoBookTextItem; pageId: string }>
  | Readonly<{ kind: "many"; ids: readonly string[] }>;

export function selectedOf(document: PhotoBookDocument, selection: BookSelection): Selected {
  if (selection.items.length > 1) return { kind: "many", ids: selection.items };
  const id = selection.items[0];
  const found = id === undefined ? null : findItem(document, id);
  if (found === null) return { kind: "none" };
  return found.item.kind === "photo"
    ? { kind: "photo", item: found.item, pageId: found.page.id }
    : { kind: "text", item: found.item, pageId: found.page.id };
}

export function spreadPageIds(document: PhotoBookDocument, spread: number): string[] {
  const found = spreadsOf(document)[spread];
  return found === undefined ? [] : spreadPages(found).map(({ page }) => page.id);
}

export function activePage(document: PhotoBookDocument, selection: BookSelection, targetPage: string): string | null {
  const id = selection.items[0];
  const found = id === undefined ? null : findItem(document, id);
  if (found !== null) return found.page.id;
  const onSpread = spreadPageIds(document, selection.spread);
  if (onSpread.includes(targetPage)) return targetPage;
  return onSpread[0] ?? document.pages[0]?.id ?? null;
}

export function pageNumber(document: PhotoBookDocument, pageId: string): number {
  return document.pages.findIndex(page => page.id === pageId);
}
