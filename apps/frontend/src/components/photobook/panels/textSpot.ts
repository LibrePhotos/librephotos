import type { PhotoBookDocument } from "@librephotos/api-client";
import { findPage } from "../document/edit";
import { textLineMm } from "../document/items";
import { pageSizeOf, roundMm, type Box, type Point } from "../layout/sizes";

const STEP_MM = 8;
const ROW_GAP_MM = 2;

function rowsFrom(start: number, step: number, top: number, bottom: number): number[] {
  const rows: number[] = [];
  for (let y = start; y <= bottom; y += step) rows.push(y);
  for (let y = start - step; y >= top; y -= step) rows.push(y);
  return rows.length === 0 ? [start] : rows;
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

export function newTextSpot(document: PhotoBookDocument, pageId: string, sizePt: number): Point | null {
  const page = findPage(document, pageId);
  if (page === undefined) return null;
  const size = pageSizeOf(document);
  const w = Math.min(size.w - 2 * document.margin, size.w * 0.6);
  const h = textLineMm(sizePt);
  const x = (size.w - w) / 2;
  const start = (size.h - h) / 2;
  const rows = rowsFrom(start, h + ROW_GAP_MM, document.margin, size.h - document.margin - h);
  const texts = page.items.filter(item => item.kind === "text");
  const free = (spot: Point) => !texts.some(item => overlaps(item, { ...spot, w, h }));
  for (const y of rows) {
    const spot = { x: roundMm(x), y: roundMm(y) };
    if (free(spot)) return spot;
  }
  for (const shift of [STEP_MM, 2 * STEP_MM]) {
    const spot = { x: roundMm(x + shift), y: roundMm(start + shift) };
    if (!texts.some(item => Math.abs(item.x - spot.x) < 1 && Math.abs(item.y - spot.y) < 1)) return spot;
  }
  return { x: roundMm(x), y: roundMm(start) };
}
