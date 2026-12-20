import { PHOTO_BOOK_MAX_ITEMS, type PhotoBookDocument, type PhotoBookItem } from "@librephotos/api-client";
import { clamp, COORDINATE_LIMIT } from "../document/edit";
import { freeId, takenIds } from "../document/ids";
import { findItem } from "../document/query";
import { roundMm } from "../layout/sizes";

const PASTE_OFFSET_MM = 5;

export function copiedItems(document: PhotoBookDocument, ids: readonly string[]): PhotoBookItem[] {
  return ids.flatMap(id => {
    const found = findItem(document, id);
    return found === null ? [] : [found.item];
  });
}

export function pasteItems(
  document: PhotoBookDocument,
  pageId: string,
  items: readonly PhotoBookItem[]
): Readonly<{ document: PhotoBookDocument; ids: readonly string[]; pasted: readonly PhotoBookItem[] }> {
  const page = document.pages.find(candidate => candidate.id === pageId);
  if (page === undefined || items.length === 0) return { document, ids: [], pasted: [] };
  const taken = takenIds(document);
  const room = Math.max(0, PHOTO_BOOK_MAX_ITEMS - page.items.length);
  const overlaps = items.some(item => page.items.some(other => other.x === item.x && other.y === item.y));
  const shift = overlaps ? PASTE_OFFSET_MM : 0;
  const place = (value: number) => roundMm(clamp(value + shift, -COORDINATE_LIMIT, COORDINATE_LIMIT));
  const copies = items.slice(0, room).map((item): PhotoBookItem => ({
    ...item,
    id: freeId(item.kind === "photo" ? "f" : "t", taken),
    x: place(item.x),
    y: place(item.y),
  }));
  if (copies.length === 0) return { document, ids: [], pasted: [] };
  const pages = document.pages.map(other =>
    other.id === pageId ? { ...other, items: [...other.items, ...copies] } : other
  );
  return { document: { ...document, pages }, ids: copies.map(copy => copy.id), pasted: copies };
}

export const pastedPhotoIds = (items: readonly PhotoBookItem[]): string[] =>
  items.flatMap(item => (item.kind === "photo" && item.photo_id !== null ? [item.photo_id] : []));
