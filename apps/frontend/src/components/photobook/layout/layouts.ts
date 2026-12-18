import type { PhotoBookDocument, PhotoBookItem, PhotoBookPhotoItem } from "@librephotos/api-client";
import { freeId, takenIds } from "../document/ids";
import { CAPTION_SHARE, framesOf, TEMPLATES, type LayoutTemplate } from "./layoutTrees";
import { BLEED_MM, insideBox, pageSizeOf, roundBox, type Box, type Size } from "./sizes";

export type Layout = Readonly<{ id: string; frames: readonly Box[] }>;

export const MAX_LAYOUT_PHOTOS = 6;

function framesFor(template: LayoutTemplate, page: Size, margin: number, gap: number): Box[] {
  const inside = insideBox(page, margin);
  if (template.tree === "bleed")
    return [{ x: -BLEED_MM, y: -BLEED_MM, w: page.w + 2 * BLEED_MM, h: page.h + 2 * BLEED_MM }];
  if (template.tree === "caption") {
    const room = Math.max(inside.h * CAPTION_SHARE, gap);
    return [{ ...inside, h: inside.h - room }];
  }
  return framesOf(template.tree, inside, gap);
}

export function layoutsFor(count: number, page: Size, margin: number, gap: number): Layout[] {
  const templates = TEMPLATES[count] ?? [];
  return templates.map(template => ({
    id: template.id,
    frames: framesFor(template, page, margin, gap).map(roundBox),
  }));
}

function cropOf(frame: Box, aspect: number): number {
  const frameAspect = frame.w / frame.h;
  return 1 - Math.min(frameAspect / aspect, aspect / frameAspect);
}

export function layoutCrop(layout: Layout, aspectRatios: readonly number[]): number {
  const area = layout.frames.reduce((sum, frame) => sum + frame.w * frame.h, 0);
  return layout.frames.reduce((sum, frame, index) => {
    const aspect = aspectRatios[index];
    const crop = aspect === undefined || !(aspect > 0) ? 0 : cropOf(frame, aspect);
    return sum + (crop * frame.w * frame.h) / area;
  }, 0);
}

export function bestLayout(
  aspectRatios: readonly number[],
  page: Size,
  margin: number,
  gap: number,
  exclude: readonly string[] = []
): Layout | null {
  let best: Layout | null = null;
  let bestCrop = Infinity;
  for (const layout of layoutsFor(aspectRatios.length, page, margin, gap)) {
    if (exclude.includes(layout.id)) continue;
    const crop = layoutCrop(layout, aspectRatios);
    if (crop < bestCrop - 1e-6) {
      best = layout;
      bestCrop = crop;
    }
  }
  return best;
}

const photoItemsOf = (items: readonly PhotoBookItem[]) =>
  items.filter((item): item is PhotoBookPhotoItem => item.kind === "photo");

const sameBox = (a: Box, b: Box, tolerance = 0.5) =>
  Math.abs(a.x - b.x) < tolerance &&
  Math.abs(a.y - b.y) < tolerance &&
  Math.abs(a.w - b.w) < tolerance &&
  Math.abs(a.h - b.h) < tolerance;

export function layoutOfPage(document: PhotoBookDocument, pageId: string): Layout | null {
  const page = document.pages.find(candidate => candidate.id === pageId);
  if (page === undefined) return null;
  const frames = photoItemsOf(page.items);
  const layouts = layoutsFor(frames.length, pageSizeOf(document), document.margin, document.gap);
  return (
    layouts.find(layout =>
      layout.frames.every((frame, index) => {
        const item = frames[index];
        return item !== undefined && sameBox(frame, item);
      })
    ) ?? null
  );
}

export function isLayoutPage(document: PhotoBookDocument, pageId: string): boolean {
  const page = document.pages.find(candidate => candidate.id === pageId);
  if (page === undefined) return false;
  return photoItemsOf(page.items).length === 0 || layoutOfPage(document, pageId) !== null;
}

export function applyLayout(document: PhotoBookDocument, pageId: string, layout: Layout): PhotoBookDocument {
  const page = document.pages.find(candidate => candidate.id === pageId);
  if (page === undefined) return document;
  const frames = photoItemsOf(page.items);
  const filled = frames.filter(frame => frame.photo_id !== null).length;
  if (filled > layout.frames.length) return document;
  let emptiesToDrop = Math.max(0, frames.length - layout.frames.length);
  const kept = new Set<string>();
  for (const frame of frames) {
    if (frame.photo_id === null && emptiesToDrop > 0) {
      emptiesToDrop -= 1;
      continue;
    }
    kept.add(frame.id);
  }
  const taken = takenIds(document);
  let slot = 0;
  const items: PhotoBookItem[] = [];
  for (const item of page.items) {
    if (item.kind !== "photo") {
      items.push(item);
      continue;
    }
    if (!kept.has(item.id)) continue;
    const box = layout.frames[slot];
    slot += 1;
    items.push(box === undefined || sameBox(box, item, 0.005) ? item : { ...item, ...box });
  }
  for (; slot < layout.frames.length; slot += 1) {
    const box = layout.frames[slot];
    if (box !== undefined) items.push(emptyFrame(freeId("f", taken), box));
  }
  const changed = items.length !== page.items.length || items.some((item, index) => item !== page.items[index]);
  if (!changed) return document;
  return { ...document, pages: document.pages.map(other => (other.id === pageId ? { ...page, items } : other)) };
}

export function emptyFrame(id: string, box: Box): PhotoBookPhotoItem {
  return { id, kind: "photo", ...box, photo_id: null, fit: "fill", focus_x: 0.5, focus_y: 0.5, zoom: 1, radius: 0 };
}

export function nextLayout(document: PhotoBookDocument, pageId: string): PhotoBookDocument {
  const page = document.pages.find(candidate => candidate.id === pageId);
  if (page === undefined) return document;
  const count = photoItemsOf(page.items).length;
  const layouts = layoutsFor(count, pageSizeOf(document), document.margin, document.gap);
  if (layouts.length === 0) return document;
  const current = layoutOfPage(document, pageId);
  const index = current === null ? -1 : layouts.findIndex(layout => layout.id === current.id);
  const next = layouts[(index + 1) % layouts.length];
  return next === undefined ? document : applyLayout(document, pageId, next);
}
