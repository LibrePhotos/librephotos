import { PHOTO_BOOK_MAX_ITEMS, type PhotoBookDocument, type PhotoBookPhotoItem } from "@librephotos/api-client";
import { findPage, replacePage } from "../document/edit";
import { freeId, takenIds } from "../document/ids";
import { applyLayout, bestLayout, emptyFrame, MAX_LAYOUT_PHOTOS } from "../layout/layouts";
import { insideBox, pageSizeOf } from "../layout/sizes";

export type AspectOf = (photoId: string) => number | null;

const framesOf = (document: PhotoBookDocument, pageId: string): PhotoBookPhotoItem[] =>
  (findPage(document, pageId)?.items ?? []).filter((item): item is PhotoBookPhotoItem => item.kind === "photo");

export const frameCount = (document: PhotoBookDocument, pageId: string) => framesOf(document, pageId).length;

export type FrameChangeBlock = "most" | "full" | "noEmpty" | "none" | null;

export function addFrameBlock(document: PhotoBookDocument, pageId: string): FrameChangeBlock {
  const page = findPage(document, pageId);
  if (page === undefined) return "none";
  if (page.items.length >= PHOTO_BOOK_MAX_ITEMS) return "full";
  return frameCount(document, pageId) >= MAX_LAYOUT_PHOTOS ? "most" : null;
}

export function removeFrameBlock(document: PhotoBookDocument, pageId: string): FrameChangeBlock {
  const frames = framesOf(document, pageId);
  if (frames.length === 0) return "none";
  return frames.some(frame => frame.photo_id === null) ? null : "noEmpty";
}

function relayout(document: PhotoBookDocument, pageId: string, aspectOf: AspectOf): PhotoBookDocument {
  const aspects = framesOf(document, pageId).map(frame =>
    frame.photo_id === null ? 0 : (aspectOf(frame.photo_id) ?? 0)
  );
  if (aspects.length === 0) return document;
  const layout = bestLayout(aspects, pageSizeOf(document), document.margin, document.gap);
  return layout === null ? document : applyLayout(document, pageId, layout);
}

export function addFrame(document: PhotoBookDocument, pageId: string, aspectOf: AspectOf): PhotoBookDocument {
  const page = findPage(document, pageId);
  if (page === undefined || addFrameBlock(document, pageId) !== null) return document;
  const frame = emptyFrame(freeId("f", takenIds(document)), insideBox(pageSizeOf(document), document.margin));
  return relayout(replacePage(document, { ...page, items: [...page.items, frame] }), pageId, aspectOf);
}

export function removeFrame(document: PhotoBookDocument, pageId: string, aspectOf: AspectOf): PhotoBookDocument {
  const page = findPage(document, pageId);
  if (page === undefined || removeFrameBlock(document, pageId) !== null) return document;
  const last = framesOf(document, pageId).findLast(frame => frame.photo_id === null);
  if (last === undefined) return document;
  const items = page.items.filter(item => item.id !== last.id);
  return relayout(replacePage(document, { ...page, items }), pageId, aspectOf);
}
