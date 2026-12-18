import type { PhotoBookDocument } from "@librephotos/api-client";
import { findPage } from "../document/edit";
import { textLineMm } from "../document/items";
import { pageSizeOf, roundMm, type Point } from "../layout/sizes";

const STEP_MM = 8;
const SAME_MM = 1;

function rowsFrom(start: number, top: number, bottom: number): number[] {
  const rows: number[] = [];
  for (let y = start; y <= bottom; y += STEP_MM) rows.push(y);
  for (let y = start - STEP_MM; y >= top; y -= STEP_MM) rows.push(y);
  return rows.length === 0 ? [start] : rows;
}

export function newTextSpot(document: PhotoBookDocument, pageId: string, sizePt: number): Point | null {
  const page = findPage(document, pageId);
  if (page === undefined) return null;
  const size = pageSizeOf(document);
  const w = Math.min(size.w - 2 * document.margin, size.w * 0.6);
  const h = textLineMm(sizePt);
  const x = (size.w - w) / 2;
  const start = (size.h - h) / 2;
  const rows = rowsFrom(start, document.margin, size.h - document.margin - h);
  const texts = page.items.filter(item => item.kind === "text");
  const free = (spot: Point) =>
    !texts.some(item => Math.abs(item.x - spot.x) < SAME_MM && Math.abs(item.y - spot.y) < SAME_MM);
  for (const shift of [0, STEP_MM, -STEP_MM]) {
    for (const y of rows) {
      const spot = { x: roundMm(x + shift), y: roundMm(y) };
      if (free(spot)) return spot;
    }
  }
  return { x: roundMm(x), y: roundMm(start) };
}
