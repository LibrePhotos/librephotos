import {
  PHOTO_BOOK_MAX_ITEMS,
  type PhotoBookDocument,
  type PhotoBookFocus,
  type PhotoBookItem,
  type PhotoBookPhotoItem,
} from "@librephotos/api-client";
import { defaultFocus, type FocusSource } from "../layout/focus";
import { applyLayout, bestLayout, emptyFrame, isLayoutPage, MAX_LAYOUT_PHOTOS } from "../layout/layouts";
import { pageSizeOf, roundMm, type Point } from "../layout/sizes";
import { sideOfPage } from "../layout/spreads";
import { clamp, findPage, mapPages, replacePage, updateItem } from "./edit";
import { freeId, takenIds } from "./ids";
import type { ItemsResult } from "./items";
import { findItem } from "./query";

export type NewPhoto = Readonly<{ id: string; aspectRatio: number | null; focus?: PhotoBookFocus | null }>;
export type AspectOf = (photoId: string) => number | null;

const placed = (photo: FocusSource) => ({ ...defaultFocus(photo), zoom: 1 });
const focusOf = (photo: NewPhoto): FocusSource => ({ focus: photo.focus ?? null });
const fraction = (value: number) => Math.round(clamp(value, 0, 1) * 10000) / 10000;

function photoPatch(item: PhotoBookItem, patch: Partial<PhotoBookPhotoItem>): PhotoBookItem {
  return item.kind === "photo" ? { ...item, ...patch } : item;
}

export function setPhoto(
  document: PhotoBookDocument,
  itemId: string,
  photoId: string | null,
  photo: FocusSource
): PhotoBookDocument {
  return updateItem(document, itemId, item =>
    item.kind === "photo" && item.photo_id === photoId
      ? item
      : photoPatch(item, { photo_id: photoId, ...placed(photo) })
  );
}

export function swapPhotos(document: PhotoBookDocument, a: string, b: string): PhotoBookDocument {
  const first = findItem(document, a)?.item;
  const second = findItem(document, b)?.item;
  if (first?.kind !== "photo" || second?.kind !== "photo" || a === b) return document;
  const look = (item: PhotoBookPhotoItem) => ({
    photo_id: item.photo_id,
    fit: item.fit,
    focus_x: item.focus_x,
    focus_y: item.focus_y,
    zoom: item.zoom,
  });
  return updateItem(
    updateItem(document, a, item => photoPatch(item, look(second))),
    b,
    item => photoPatch(item, look(first))
  );
}

export function setFit(
  document: PhotoBookDocument,
  itemIds: readonly string[],
  fit: PhotoBookPhotoItem["fit"]
): PhotoBookDocument {
  return itemIds.reduce((current, id) => updateItem(current, id, item => photoPatch(item, { fit })), document);
}

export function setFocus(
  document: PhotoBookDocument,
  itemId: string,
  focusX: number,
  focusY: number
): PhotoBookDocument {
  return updateItem(document, itemId, item =>
    photoPatch(item, { focus_x: fraction(focusX), focus_y: fraction(focusY) })
  );
}

export function setZoom(document: PhotoBookDocument, itemId: string, zoom: number, focus?: Point): PhotoBookDocument {
  const patch: Partial<PhotoBookPhotoItem> = { zoom: Math.round(clamp(zoom, 1, 8) * 1000) / 1000 };
  const withFocus = focus === undefined ? patch : { ...patch, focus_x: fraction(focus.x), focus_y: fraction(focus.y) };
  return updateItem(document, itemId, item => photoPatch(item, withFocus));
}

export function setRadius(document: PhotoBookDocument, itemIds: readonly string[], radius: number): PhotoBookDocument {
  const value = roundMm(clamp(radius, 0, 500));
  return itemIds.reduce(
    (current, id) => updateItem(current, id, item => photoPatch(item, { radius: value })),
    document
  );
}

const FREE_FRAME_SHARE = 0.4;
const CASCADE_MM = 8;

function freeFrames(
  document: PhotoBookDocument,
  photos: readonly NewPhoto[],
  at: Point,
  taken: Set<string>,
  room: number
) {
  const page = pageSizeOf(document);
  const side = Math.min(page.w, page.h) * FREE_FRAME_SHARE;
  return photos.slice(0, room).map((photo, index): PhotoBookPhotoItem => {
    const aspect = photo.aspectRatio !== null && photo.aspectRatio > 0 ? photo.aspectRatio : 1;
    const w = aspect >= 1 ? side : side * aspect;
    const h = aspect >= 1 ? side / aspect : side;
    const x = clamp(at.x - w / 2 + index * CASCADE_MM, 0, Math.max(0, page.w - w));
    const y = clamp(at.y - h / 2 + index * CASCADE_MM, 0, Math.max(0, page.h - h));
    return {
      ...emptyFrame(freeId("f", taken), { x: roundMm(x), y: roundMm(y), w: roundMm(w), h: roundMm(h) }),
      photo_id: photo.id,
      ...defaultFocus(focusOf(photo)),
    };
  });
}

function fillLayoutPage(
  document: PhotoBookDocument,
  pageId: string,
  photos: readonly NewPhoto[],
  aspectOf: AspectOf
): ItemsResult | null {
  const page = findPage(document, pageId);
  if (page === undefined) return null;
  const taken = takenIds(document);
  const queue = [...photos];
  const ids: string[] = [];
  const items = page.items.map(item => {
    if (item.kind !== "photo" || item.photo_id !== null) return item;
    const photo = queue.shift();
    if (photo === undefined) return item;
    ids.push(item.id);
    return { ...item, photo_id: photo.id, ...placed(focusOf(photo)) };
  });
  const frames = items.filter(item => item.kind === "photo").length;
  if (frames + queue.length > MAX_LAYOUT_PHOTOS) return null;
  for (const photo of queue) {
    const frame = {
      ...emptyFrame(freeId("f", taken), { x: 0, y: 0, w: 1, h: 1 }),
      photo_id: photo.id,
      ...defaultFocus(focusOf(photo)),
    };
    ids.push(frame.id);
    items.push(frame);
  }
  const textsOnTop = [...items.filter(item => item.kind === "photo"), ...items.filter(item => item.kind === "text")];
  const filled = replacePage(document, { ...page, items: textsOnTop });
  const aspects = items.flatMap(item =>
    item.kind === "photo" ? [item.photo_id === null ? 0 : (aspectOf(item.photo_id) ?? 0)] : []
  );
  const side = sideOfPage(document, pageId) ?? "right";
  const layout = bestLayout(aspects, pageSizeOf(document), document.margin, document.gap, ["full-bleed"], side);
  return { document: layout === null ? filled : applyLayout(filled, pageId, layout), ids };
}

function underTexts(items: readonly PhotoBookItem[], frames: readonly PhotoBookPhotoItem[]): PhotoBookItem[] {
  const firstText = items.findIndex(item => item.kind === "text");
  const at = firstText < 0 ? items.length : firstText;
  return [...items.slice(0, at), ...frames, ...items.slice(at)];
}

export function addPhotoItems(
  document: PhotoBookDocument,
  pageId: string,
  photos: readonly NewPhoto[],
  aspectOf: AspectOf,
  at?: Point
): ItemsResult {
  const page = findPage(document, pageId);
  if (page === undefined || photos.length === 0) return { document, ids: [] };
  if (isLayoutPage(document, pageId)) {
    const filled = fillLayoutPage(document, pageId, photos, aspectOf);
    if (filled !== null) return filled;
  }
  const size = pageSizeOf(document);
  const room = PHOTO_BOOK_MAX_ITEMS - page.items.length;
  const frames = freeFrames(document, photos, at ?? { x: size.w / 2, y: size.h / 2 }, takenIds(document), room);
  if (frames.length === 0) return { document, ids: [] };
  return {
    document: mapPages(document, other =>
      other.id === pageId ? { ...other, items: underTexts(other.items, frames) } : other
    ),
    ids: frames.map(frame => frame.id),
  };
}
