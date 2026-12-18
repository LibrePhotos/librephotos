import { PHOTO_BOOK_BLEED_MM, PHOTO_BOOK_PAGE_MM, type PhotoBookDocument } from "@librephotos/api-client";

export type Size = Readonly<{ w: number; h: number }>;
export type Box = Readonly<{ x: number; y: number; w: number; h: number }>;
export type Point = Readonly<{ x: number; y: number }>;

export const MM_PER_INCH = 25.4;
export const BLEED_MM = PHOTO_BOOK_BLEED_MM;

export function pageSizeOf(document: Pick<PhotoBookDocument, "size">): Size {
  const [w, h] = PHOTO_BOOK_PAGE_MM[document.size];
  return { w, h };
}

export const mmToPt = (mm: number) => (mm * 72) / MM_PER_INCH;
export const ptToMm = (pt: number) => (pt * MM_PER_INCH) / 72;
export const mmToPx = (mm: number, dpi: number) => (mm * dpi) / MM_PER_INCH;

export const roundMm = (value: number) => Math.round(value * 100) / 100;

export function roundBox(box: Box): Box {
  return { x: roundMm(box.x), y: roundMm(box.y), w: roundMm(box.w), h: roundMm(box.h) };
}

export function insideBox(page: Size, margin: number): Box {
  const inset = Math.min(margin, page.w / 2 - 1, page.h / 2 - 1);
  return { x: inset, y: inset, w: page.w - 2 * inset, h: page.h - 2 * inset };
}

export function bleedBox(page: Size): Box {
  return { x: -BLEED_MM, y: -BLEED_MM, w: page.w + 2 * BLEED_MM, h: page.h + 2 * BLEED_MM };
}

export function intersect(a: Box, b: Box): Box | null {
  const x = Math.max(a.x, b.x);
  const y = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.w, b.x + b.w);
  const bottom = Math.min(a.y + a.h, b.y + b.h);
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null;
}
