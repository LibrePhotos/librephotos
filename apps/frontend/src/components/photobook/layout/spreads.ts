import type { PhotoBookDocument, PhotoBookItem, PhotoBookPage } from "@librephotos/api-client";
import type { Box } from "./sizes";

export type Side = "left" | "right";

export type Spread = Readonly<{
  index: number;
  left: PhotoBookPage | null;
  right: PhotoBookPage | null;
}>;

export const sideOfIndex = (pageIndex: number): Side => (pageIndex % 2 === 0 ? "right" : "left");
export const spreadIndexOf = (pageIndex: number) => Math.floor((pageIndex + 1) / 2);

export function spreadsOf(document: Pick<PhotoBookDocument, "pages">): Spread[] {
  const spreads: Spread[] = [];
  document.pages.forEach((page, index) => {
    const at = spreadIndexOf(index);
    const current = spreads[at] ?? { index: at, left: null, right: null };
    spreads[at] = sideOfIndex(index) === "left" ? { ...current, left: page } : { ...current, right: page };
  });
  return spreads;
}

export function pageIndexOf(document: Pick<PhotoBookDocument, "pages">, pageId: string): number {
  return document.pages.findIndex(page => page.id === pageId);
}

export function spreadOfPage(document: Pick<PhotoBookDocument, "pages">, pageId: string): Spread | null {
  const index = pageIndexOf(document, pageId);
  return index < 0 ? null : (spreadsOf(document)[spreadIndexOf(index)] ?? null);
}

export function sideOfPage(document: Pick<PhotoBookDocument, "pages">, pageId: string): Side | null {
  const index = pageIndexOf(document, pageId);
  return index < 0 ? null : sideOfIndex(index);
}

export function facingPage(document: Pick<PhotoBookDocument, "pages">, pageId: string): PhotoBookPage | null {
  const index = pageIndexOf(document, pageId);
  if (index < 0) return null;
  const facing = sideOfIndex(index) === "left" ? index + 1 : index - 1;
  return facing < 0 ? null : (document.pages[facing] ?? null);
}

export const pageOffsetX = (side: Side, pageWidth: number) => (side === "left" ? 0 : pageWidth);

export function spreadPages(spread: Spread): Array<Readonly<{ page: PhotoBookPage; side: Side }>> {
  const pages: Array<Readonly<{ page: PhotoBookPage; side: Side }>> = [];
  if (spread.left !== null) pages.push({ page: spread.left, side: "left" });
  if (spread.right !== null) pages.push({ page: spread.right, side: "right" });
  return pages;
}

export function spreadBounds(spread: Spread, pageWidth: number): Readonly<{ x: number; w: number }> {
  const from = spread.left !== null ? 0 : pageWidth;
  const to = spread.right !== null ? 2 * pageWidth : pageWidth;
  return { x: from, w: to - from };
}

export function toSpread<B extends Box>(box: B, side: Side, pageWidth: number): B {
  return { ...box, x: box.x + pageOffsetX(side, pageWidth) };
}

export function fromSpread<B extends Box>(box: B, side: Side, pageWidth: number): B {
  return { ...box, x: box.x - pageOffsetX(side, pageWidth) };
}

export type SpreadItem = Readonly<{ item: PhotoBookItem; pageId: string; side: Side; box: Box }>;

export function spreadItems(spread: Spread, pageWidth: number): SpreadItem[] {
  return spreadPages(spread).flatMap(({ page, side }) =>
    page.items.map(item => ({
      item,
      pageId: page.id,
      side,
      box: toSpread({ x: item.x, y: item.y, w: item.w, h: item.h }, side, pageWidth),
    }))
  );
}

export function sideAtCentre(box: Box, pageWidth: number): Side {
  return box.x + box.w / 2 < pageWidth ? "left" : "right";
}
