import type { PhotoBookDocument } from "@librephotos/api-client";
import { addPhotoItems } from "../document/photos";
import type { Box, Point } from "../layout/sizes";

const PREVIEW_PHOTO = "drop-preview";

const sameBox = (a: Box, b: Box) => a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h;

export function insertPreview(document: PhotoBookDocument, pageId: string, left: number, at: Point): Box[] {
  const before = document.pages.find(page => page.id === pageId);
  const result = addPhotoItems(document, pageId, [{ id: PREVIEW_PHOTO, aspectRatio: null }], () => null, at);
  const after = result.document.pages.find(page => page.id === pageId);
  if (before === undefined || after === undefined || result.ids.length === 0) return [];
  const old = new Map(before.items.map(item => [item.id, item]));
  return after.items
    .filter(item => {
      const was = old.get(item.id);
      return was === undefined || !sameBox(was, item);
    })
    .map(item => ({ x: item.x + left, y: item.y, w: item.w, h: item.h }));
}

export const sameBoxes = (a: readonly Box[], b: readonly Box[]) =>
  a.length === b.length &&
  a.every((box, index) => {
    const other = b[index];
    return other !== undefined && sameBox(box, other);
  });
