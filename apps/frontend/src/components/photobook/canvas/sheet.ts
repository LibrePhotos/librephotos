import type { PhotoBookDocument, PhotoBookPage } from "@librephotos/api-client";
import { pageSizeOf } from "../layout/sizes";
import { sideOfIndex, spreadBounds, spreadIndexOf } from "../layout/spreads";

export type Sheet = Readonly<{
  left: PhotoBookPage | null;
  right: PhotoBookPage | null;
  pageW: number;
  pageH: number;
  windowX: number;
  windowW: number;
}>;

function spreadPagesAt(document: PhotoBookDocument, spreadIndex: number) {
  const leftIndex = spreadIndex * 2 - 1;
  return { left: document.pages[leftIndex] ?? null, right: document.pages[leftIndex + 1] ?? null };
}

export function spreadSheet(document: PhotoBookDocument, spreadIndex: number): Sheet | null {
  const { left, right } = spreadPagesAt(document, spreadIndex);
  if (left === null && right === null) return null;
  const page = pageSizeOf(document);
  const bounds = spreadBounds({ index: spreadIndex, left, right }, page.w);
  return { left, right, pageW: page.w, pageH: page.h, windowX: bounds.x, windowW: bounds.w };
}

export function pageSheet(document: PhotoBookDocument, pageId: string): Sheet | null {
  const index = document.pages.findIndex(page => page.id === pageId);
  if (index < 0) return null;
  const { left, right } = spreadPagesAt(document, spreadIndexOf(index));
  const page = pageSizeOf(document);
  const windowX = sideOfIndex(index) === "left" ? 0 : page.w;
  return { left, right, pageW: page.w, pageH: page.h, windowX, windowW: page.w };
}

export const sheetHeightPx = (sheet: Pick<Sheet, "pageH" | "windowW">, widthPx: number) =>
  (sheet.pageH * widthPx) / sheet.windowW;
