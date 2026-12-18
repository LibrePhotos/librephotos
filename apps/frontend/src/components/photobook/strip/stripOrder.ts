import type { PhotoBookDocument } from "@librephotos/api-client";
import { addPage, movePage, removePages } from "../document/pages";
import { spreadPages, spreadsOf } from "../layout/spreads";

export function spreadPageIds(document: Pick<PhotoBookDocument, "pages">): string[][] {
  return spreadsOf(document).map(spread => spreadPages(spread).map(({ page }) => page.id));
}

export function movedSpreadOrder(groups: readonly (readonly string[])[], from: number, to: number): string[] {
  if (from <= 0 || to <= 0 || from === to || groups[from] === undefined || to >= groups.length) return groups.flat();
  const rest = groups.filter((_group, index) => index !== from);
  const moved = groups[from] ?? [];
  return [...rest.slice(0, to), moved, ...rest.slice(to)].flat();
}

export function moveSpread(document: PhotoBookDocument, from: number, to: number): PhotoBookDocument {
  const order = movedSpreadOrder(spreadPageIds(document), from, to);
  return order.reduce((current, pageId, index) => movePage(current, pageId, index), document);
}

export function addPagesAfter(
  document: PhotoBookDocument,
  spreadIndex: number
): Readonly<{ document: PhotoBookDocument; spread: number }> {
  const groups = spreadPageIds(document);
  const before = groups.slice(0, spreadIndex + 1).flat().length;
  const first = addPage(document, before);
  const second = addPage(first.document, before + 1);
  const added = second.document.pages.findIndex(page => page.id === (first.id ?? ""));
  return { document: second.document, spread: added < 0 ? spreadIndex : Math.floor((added + 1) / 2) };
}

export function duplicateSpread(document: PhotoBookDocument, spreadIndex: number): PhotoBookDocument {
  const ids = spreadPageIds(document)[spreadIndex] ?? [];
  const last = ids.at(-1);
  if (last === undefined) return document;
  const lastIndex = document.pages.findIndex(page => page.id === last);
  return ids.reduce((current, pageId, offset) => {
    const page = current.pages.find(candidate => candidate.id === pageId);
    return page === undefined ? current : addPage(current, lastIndex + 1 + offset, page).document;
  }, document);
}

export function deleteSpread(document: PhotoBookDocument, spreadIndex: number): PhotoBookDocument {
  return removePages(document, spreadPageIds(document)[spreadIndex] ?? []);
}

export function spreadNumbers(spreadIndex: number, pageCount: number): readonly number[] {
  if (spreadIndex === 0) return [];
  const left = spreadIndex * 2 - 1;
  return left + 1 < pageCount ? [left, left + 1] : [left];
}
