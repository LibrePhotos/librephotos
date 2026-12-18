import {
  PHOTO_BOOK_MAX_PAGES,
  type PhotoBookDocument,
  type PhotoBookItem,
  type PhotoBookPage,
  type PhotoBookSize,
} from "@librephotos/api-client";
import { PHOTO_BOOK_COLOURS } from "../../../theme/palette";
import { applyLayout, bestLayout, layoutOfPage, layoutOfPageOn, layoutsFor, type Layout } from "../layout/layouts";
import { pageSizeOf, roundMm } from "../layout/sizes";
import { sideOfIndex, type Side } from "../layout/spreads";
import { clamp, mapPages } from "./edit";
import { freeId, takenIds } from "./ids";
import type { AspectOf } from "./photos";

const COLOUR = /^#[0-9a-f]{6}$/;
export const DEFAULT_MARGIN = 12;
export const DEFAULT_GAP = 4;

export function emptyDocument(size: PhotoBookSize = "a4-landscape"): PhotoBookDocument {
  return {
    version: 1,
    size,
    margin: DEFAULT_MARGIN,
    gap: DEFAULT_GAP,
    pages: [{ id: "p1", background: PHOTO_BOOK_COLOURS.paper, items: [] }],
  };
}

export type PageResult = Readonly<{ document: PhotoBookDocument; id: string | null }>;

function onSide(document: PhotoBookDocument, pageId: string, layout: Layout, side: Side): PhotoBookDocument {
  const size = pageSizeOf(document);
  const target = layoutsFor(layout.frames.length, size, document.margin, document.gap, side).find(
    candidate => candidate.id === layout.id
  );
  if (target === undefined) return document;
  return mapPages(document, page => {
    if (page.id !== pageId) return page;
    let slot = 0;
    const items = page.items.map(item => {
      if (item.kind !== "photo") return item;
      const from = layout.frames[slot];
      const to = target.frames[slot];
      slot += 1;
      if (from === undefined || to === undefined) return item;
      const box = {
        x: roundMm(item.x + to.x - from.x),
        y: roundMm(item.y + to.y - from.y),
        w: roundMm(item.w + to.w - from.w),
        h: roundMm(item.h + to.h - from.h),
      };
      const same = box.x === item.x && box.y === item.y && box.w === item.w && box.h === item.h;
      return same ? item : { ...item, ...box };
    });
    return items.every((item, index) => item === page.items[index]) ? page : { ...page, items };
  });
}

function keepLayouts(before: PhotoBookDocument, after: PhotoBookDocument): PhotoBookDocument {
  if (after === before) return after;
  const sides = new Map(before.pages.map((page, index) => [page.id, sideOfIndex(index)]));
  return after.pages.reduce((current, page, index) => {
    const side = sides.get(page.id);
    if (side === undefined || side === sideOfIndex(index)) return current;
    const layout = layoutOfPage(before, page.id);
    return layout === null ? current : onSide(current, page.id, layout, sideOfIndex(index));
  }, after);
}

function withFreshIds(page: PhotoBookPage, taken: Set<string>): PhotoBookPage {
  return {
    ...page,
    id: freeId("p", taken),
    items: page.items.map((item): PhotoBookItem => ({ ...item, id: freeId(item.kind === "photo" ? "f" : "t", taken) })),
  };
}

export function addPage(document: PhotoBookDocument, index: number, page?: PhotoBookPage): PageResult {
  if (document.pages.length >= PHOTO_BOOK_MAX_PAGES) return { document, id: null };
  const at = clamp(Math.round(index), 0, document.pages.length);
  const neighbour = document.pages[at - 1] ?? document.pages[at];
  const template = page ?? { id: "p", background: neighbour?.background ?? PHOTO_BOOK_COLOURS.paper, items: [] };
  const fresh = withFreshIds(template, takenIds(document));
  const pages = [...document.pages.slice(0, at), fresh, ...document.pages.slice(at)];
  const added = keepLayouts(document, { ...document, pages });
  const copied =
    page === undefined ? null : (layoutOfPageOn(document, page, "left") ?? layoutOfPageOn(document, page, "right"));
  return { document: copied === null ? added : applyLayout(added, fresh.id, copied), id: fresh.id };
}

export function duplicatePage(document: PhotoBookDocument, pageId: string): PageResult {
  const index = document.pages.findIndex(page => page.id === pageId);
  const page = document.pages[index];
  if (page === undefined) return { document, id: null };
  return addPage(document, index + 1, page);
}

export function removePages(document: PhotoBookDocument, pageIds: readonly string[]): PhotoBookDocument {
  const remove = new Set(pageIds);
  const pages = document.pages.filter(page => !remove.has(page.id));
  if (pages.length === document.pages.length || pages.length === 0) return document;
  return keepLayouts(document, { ...document, pages });
}

export function movePage(document: PhotoBookDocument, pageId: string, toIndex: number): PhotoBookDocument {
  const from = document.pages.findIndex(page => page.id === pageId);
  const page = document.pages[from];
  if (page === undefined) return document;
  const rest = document.pages.filter(other => other.id !== pageId);
  const to = clamp(Math.round(toIndex), 0, rest.length);
  if (to === from) return document;
  return keepLayouts(document, { ...document, pages: [...rest.slice(0, to), page, ...rest.slice(to)] });
}

export function setBackground(
  document: PhotoBookDocument,
  pageIds: readonly string[] | "all",
  colour: string
): PhotoBookDocument {
  const value = colour.toLowerCase();
  if (!COLOUR.test(value)) return document;
  const chosen = pageIds === "all" ? null : new Set(pageIds);
  return mapPages(document, page =>
    (chosen === null || chosen.has(page.id)) && page.background !== value ? { ...page, background: value } : page
  );
}

function relayout(
  document: PhotoBookDocument,
  layoutIds: ReadonlyMap<string, string>,
  aspectOf: AspectOf | null = null
): PhotoBookDocument {
  const size = pageSizeOf(document);
  let next = document;
  for (const page of document.pages) {
    const id = layoutIds.get(page.id);
    if (id === undefined) continue;
    const aspects = page.items.flatMap(item =>
      item.kind === "photo" ? [item.photo_id === null ? 0 : (aspectOf?.(item.photo_id) ?? 0)] : []
    );
    const kept = layoutsFor(aspects.length, size, next.margin, next.gap).find(candidate => candidate.id === id);
    const layout = aspectOf !== null && aspects.length > 1 ? bestLayout(aspects, size, next.margin, next.gap) : kept;
    if (layout !== undefined && layout !== null) next = applyLayout(next, page.id, layout);
  }
  return next;
}

function layoutIdsOf(document: PhotoBookDocument): Map<string, string> {
  const ids = new Map<string, string>();
  for (const page of document.pages) {
    if (!page.items.some(item => item.kind === "photo")) continue;
    const layout = layoutOfPage(document, page.id);
    if (layout !== null) ids.set(page.id, layout.id);
  }
  return ids;
}

function scaleItem(item: PhotoBookItem, sx: number, sy: number): PhotoBookItem {
  const box = {
    x: roundMm(clamp(item.x * sx, -1000, 1000)),
    y: roundMm(clamp(item.y * sy, -1000, 1000)),
    w: roundMm(clamp(item.w * sx, 1, 1000)),
    h: roundMm(clamp(item.h * sy, 1, 1000)),
  };
  if (item.kind === "photo") return { ...item, ...box };
  return { ...item, ...box, size: Math.round(clamp(item.size * Math.min(sx, sy), 6, 200) * 10) / 10 };
}

export function setBookSize(document: PhotoBookDocument, size: PhotoBookSize, aspectOf: AspectOf): PhotoBookDocument {
  if (document.size === size) return document;
  const layoutIds = layoutIdsOf(document);
  const before = pageSizeOf(document);
  const after = pageSizeOf({ size });
  const sx = after.w / before.w;
  const sy = after.h / before.h;
  const scaled: PhotoBookDocument = {
    ...document,
    size,
    pages: document.pages.map(page => ({ ...page, items: page.items.map(item => scaleItem(item, sx, sy)) })),
  };
  return relayout(scaled, layoutIds, aspectOf);
}

export function setMarginGap(document: PhotoBookDocument, margin: number, gap: number): PhotoBookDocument {
  const nextMargin = roundMm(clamp(margin, 0, 50));
  const nextGap = roundMm(clamp(gap, 0, 30));
  if (nextMargin === document.margin && nextGap === document.gap) return document;
  const layoutIds = layoutIdsOf(document);
  return relayout({ ...document, margin: nextMargin, gap: nextGap }, layoutIds);
}
