import { PHOTO_BOOK_MAX_PAGES } from "@librephotos/api-client";

export function spreadNumbers(spreadIndex: number, pageCount: number): readonly number[] {
  if (spreadIndex === 0) return [];
  const left = spreadIndex * 2 - 1;
  return left + 1 < pageCount ? [left, left + 1] : [left];
}

export function previewIndex(index: number, from: number, to: number): number {
  if (index === from) return to;
  if (from < to && index > from && index <= to) return index - 1;
  if (to < from && index >= to && index < from) return index + 1;
  return index;
}

export const roomForPages = (pageCount: number) => pageCount + 2 <= PHOTO_BOOK_MAX_PAGES;
