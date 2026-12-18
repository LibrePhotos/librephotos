import type { PhotoBookDocument } from "@librephotos/api-client";
import { addPage, removePages } from "../document/pages";
import { spreadIndexOf } from "../layout/spreads";
import { spreadPageIds } from "../toolbar/selected";

export type SpreadChange = Readonly<{ document: PhotoBookDocument; spread: number }>;

function lastIndexOf(document: PhotoBookDocument, spread: number): number {
  const ids = spreadPageIds(document, spread);
  return Math.max(...ids.map(id => document.pages.findIndex(page => page.id === id)));
}

export function addPagesAfter(document: PhotoBookDocument, spread: number): SpreadChange {
  const at = lastIndexOf(document, spread) + 1;
  const first = addPage(document, at);
  if (first.id === null) return { document, spread };
  const second = addPage(first.document, at + 1);
  return { document: second.document, spread: spreadIndexOf(at) };
}

export function duplicateSpread(document: PhotoBookDocument, spread: number): SpreadChange {
  const ids = spreadPageIds(document, spread);
  const at = lastIndexOf(document, spread) + 1;
  let next = document;
  ids.forEach((id, offset) => {
    const page = document.pages.find(candidate => candidate.id === id);
    if (page !== undefined) next = addPage(next, at + offset, page).document;
  });
  return next === document ? { document, spread } : { document: next, spread: spreadIndexOf(at) };
}

export function deleteSpreadBlock(document: PhotoBookDocument, spread: number): "only" | null {
  return spreadPageIds(document, spread).length >= document.pages.length ? "only" : null;
}

export function deleteSpread(document: PhotoBookDocument, spread: number): SpreadChange {
  if (deleteSpreadBlock(document, spread) !== null) return { document, spread };
  const next = removePages(document, spreadPageIds(document, spread));
  return { document: next, spread: Math.max(0, spread - 1) };
}
