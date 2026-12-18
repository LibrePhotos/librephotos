import type { PhotoBookDocument, PhotoBookItem } from "@librephotos/api-client";
import { PHOTO_BOOK_COLOURS } from "../../../theme/palette";
import { findPage } from "../document/edit";
import { textLineMm } from "../document/items";
import { pageSizeOf, roundMm, type Box, type Point } from "../layout/sizes";

export type TextSpot = Readonly<{ x: number; y: number; w: number; colour: string }>;

const STEP_MM = 8;
const GRID_MM = 2;
const ROW_GAP_MM = 2;
const MIN_WIDTH_MM = 40;
const PHOTO_PAD_MM = 6;

function rowsFrom(start: number, step: number, top: number, bottom: number): number[] {
  const rows: number[] = [];
  for (let y = start; y <= bottom; y += step) rows.push(y);
  for (let y = start - step; y >= top; y -= step) rows.push(y);
  return rows.length === 0 ? [start] : rows;
}

const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const grown = (box: Box, by: number): Box => ({ x: box.x - by, y: box.y - by, w: box.w + 2 * by, h: box.h + 2 * by });

function steps(from: number, to: number): number[] {
  const values: number[] = [];
  for (let value = from; value <= to + 1e-9; value += GRID_MM) values.push(value);
  return values;
}

type Area = Readonly<{ w: number; h: number; margin: number }>;

function freePaper(area: Area, items: readonly PhotoBookItem[], width: number, h: number): Box | null {
  const blocked = items.map(item => grown(item, ROW_GAP_MM));
  const centre = { x: area.w / 2, y: area.h / 2 };
  let best: Box | null = null;
  let bestDistance = Infinity;
  for (const y of steps(area.margin, area.h - area.margin - h)) {
    for (const x of steps(area.margin, area.w - area.margin - width)) {
      const box = { x, y, w: width, h };
      const distance = Math.hypot(x + width / 2 - centre.x, y + h / 2 - centre.y);
      if (distance < bestDistance && !blocked.some(item => overlaps(item, box))) {
        best = box;
        bestDistance = distance;
      }
    }
  }
  return best;
}

function besideTexts(area: Area, texts: readonly PhotoBookItem[], w: number, h: number): Point {
  const x = (area.w - w) / 2;
  const start = (area.h - h) / 2;
  const rows = rowsFrom(start, h + ROW_GAP_MM, area.margin, area.h - area.margin - h);
  for (const y of rows) {
    if (!texts.some(item => overlaps(item, { x, y, w, h }))) return { x, y };
  }
  for (const shift of [STEP_MM, 2 * STEP_MM]) {
    const spot = { x: roundMm(x + shift), y: roundMm(start + shift) };
    if (!texts.some(item => Math.abs(item.x - spot.x) < 1 && Math.abs(item.y - spot.y) < 1)) return spot;
  }
  return { x, y: start };
}

function largestPhoto(size: Readonly<{ w: number; h: number }>, items: readonly PhotoBookItem[]): Box | null {
  let best: Box | null = null;
  for (const item of items) {
    if (item.kind !== "photo") continue;
    const x = Math.max(0, item.x);
    const y = Math.max(0, item.y);
    const box = { x, y, w: Math.min(size.w, item.x + item.w) - x, h: Math.min(size.h, item.y + item.h) - y };
    if (box.w > 0 && box.h > 0 && (best === null || box.w * box.h > best.w * best.h)) best = box;
  }
  return best;
}

export function newTextSpot(document: PhotoBookDocument, pageId: string, sizePt: number): TextSpot | null {
  const page = findPage(document, pageId);
  if (page === undefined) return null;
  const size = pageSizeOf(document);
  const area = { w: size.w, h: size.h, margin: document.margin };
  const w = Math.min(size.w - 2 * document.margin, size.w * 0.6);
  const h = textLineMm(sizePt);
  for (const width of [w, Math.min(w, MIN_WIDTH_MM)]) {
    const free = freePaper(area, page.items, width, h);
    if (free !== null) {
      return { x: roundMm(free.x), y: roundMm(free.y), w: roundMm(width), colour: PHOTO_BOOK_COLOURS.ink };
    }
  }
  const texts = page.items.filter(item => item.kind === "text");
  const photo = largestPhoto(size, page.items);
  if (photo !== null) {
    const width = Math.min(w, Math.max(photo.w - 2 * PHOTO_PAD_MM, Math.min(photo.w, MIN_WIDTH_MM)));
    const local = texts.map(item => ({ ...item, x: item.x - photo.x, y: item.y - photo.y }));
    const spot = besideTexts({ w: photo.w, h: photo.h, margin: PHOTO_PAD_MM }, local, width, h);
    return {
      x: roundMm(photo.x + spot.x),
      y: roundMm(photo.y + spot.y),
      w: roundMm(width),
      colour: PHOTO_BOOK_COLOURS.onPhoto,
    };
  }
  const spot = besideTexts(area, texts, w, h);
  return { x: roundMm(spot.x), y: roundMm(spot.y), w: roundMm(w), colour: PHOTO_BOOK_COLOURS.ink };
}
