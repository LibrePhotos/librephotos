import type { PhotoBookDocument, PhotoBookPage } from "@librephotos/api-client";
import { addPage, removePages } from "../document/pages";
import { spreadIndexOf, spreadPages, spreadsOf } from "../layout/spreads";

export type SpreadChange = Readonly<{ document: PhotoBookDocument; spread: number }>;

export type SpreadBlock = "only" | "cover" | "last" | "full";

export type SpreadBlocks = Readonly<{
  duplicate: SpreadBlock | null;
  remove: SpreadBlock | null;
  move: SpreadBlock | null;
}>;

type Pages = Pick<PhotoBookDocument, "pages">;

export function spreadPageIds(document: Pages): string[][] {
  return spreadsOf(document).map(spread => spreadPages(spread).map(({ page }) => page.id));
}

function idsOf(document: Pages, spread: number): string[] {
  return spreadPageIds(document)[spread] ?? [];
}

function firstIndexOf(document: Pages, spread: number): number {
  return document.pages.findIndex(page => page.id === idsOf(document, spread)[0]);
}

export function lonelyLastSpread(document: Pages): boolean {
  const groups = spreadPageIds(document);
  return groups.length > 1 && groups.at(-1)?.length === 1;
}

function isLonelyLast(document: Pages, spread: number): boolean {
  return spread > 0 && spread === spreadPageIds(document).length - 1 && lonelyLastSpread(document);
}

function insertPages(document: PhotoBookDocument, at: number, pages: readonly (PhotoBookPage | undefined)[]) {
  let next = document;
  for (const [offset, page] of pages.entries()) {
    const added = addPage(next, at + offset, page);
    if (added.id === null) return null;
    next = added.document;
  }
  return next;
}

export function spreadBlocks(document: PhotoBookDocument, spread: number): SpreadBlocks {
  const ids = idsOf(document, spread);
  const room = document.pages.length + ids.length <= 200;
  const only = ids.length >= document.pages.length;
  return {
    duplicate: spread === 0 ? "cover" : room ? null : "full",
    remove: only ? "only" : spread === 0 ? "cover" : null,
    move: spread === 0 ? "cover" : isLonelyLast(document, spread) ? "last" : null,
  };
}

export function deleteSpreadBlock(document: PhotoBookDocument, spread: number): SpreadBlock | null {
  return spreadBlocks(document, spread).remove;
}

export function addPagesAfter(document: PhotoBookDocument, spread: number): SpreadChange {
  const ids = idsOf(document, spread);
  if (ids.length === 0) return { document, spread };
  const at = firstIndexOf(document, spread) + ids.length;
  const next = insertPages(document, at, [undefined, undefined]);
  return next === null ? { document, spread } : { document: next, spread: spreadIndexOf(at) };
}

export function duplicateSpread(document: PhotoBookDocument, spread: number): SpreadChange {
  if (spreadBlocks(document, spread).duplicate !== null) return { document, spread };
  const ids = idsOf(document, spread);
  const pages = ids.map(id => document.pages.find(page => page.id === id));
  const at = firstIndexOf(document, spread) + ids.length;
  const next = insertPages(document, at, pages);
  return next === null ? { document, spread } : { document: next, spread: spreadIndexOf(at) };
}

export function deleteSpread(document: PhotoBookDocument, spread: number): SpreadChange {
  if (deleteSpreadBlock(document, spread) !== null) return { document, spread };
  const next = removePages(document, idsOf(document, spread));
  return { document: next, spread: Math.max(0, spread - 1) };
}

export function moveTarget(document: Pages, from: number, to: number): number | null {
  const count = spreadPageIds(document).length;
  const lastMovable = lonelyLastSpread(document) ? count - 2 : count - 1;
  if (from <= 0 || from > lastMovable || from === to) return null;
  const target = Math.min(Math.max(to, 1), lastMovable);
  return target === from ? null : target;
}

export function moveSpread(document: PhotoBookDocument, from: number, to: number): SpreadChange {
  const target = moveTarget(document, from, to);
  if (target === null) return { document, spread: from };
  const groups = spreadPageIds(document);
  const moved = groups[from] ?? [];
  const rest = groups.filter((_group, index) => index !== from);
  const order = [...rest.slice(0, target), moved, ...rest.slice(target)].flat();
  const byId = new Map(document.pages.map(page => [page.id, page]));
  const pages = order.flatMap(id => byId.get(id) ?? []);
  return { document: { ...document, pages }, spread: target };
}
