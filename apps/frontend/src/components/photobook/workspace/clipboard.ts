import { PHOTO_BOOK_MAX_ITEMS, type PhotoBookDocument, type PhotoBookItem } from "@librephotos/api-client";
import { freeId, takenIds } from "../document/ids";
import { findItem } from "../document/query";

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
): Readonly<{ document: PhotoBookDocument; ids: readonly string[] }> {
  const page = document.pages.find(candidate => candidate.id === pageId);
  if (page === undefined || items.length === 0) return { document, ids: [] };
  const taken = takenIds(document);
  const room = Math.max(0, PHOTO_BOOK_MAX_ITEMS - page.items.length);
  const overlaps = (item: PhotoBookItem) => page.items.some(other => other.x === item.x && other.y === item.y);
  const copies = items.slice(0, room).map((item): PhotoBookItem => ({
    ...item,
    id: freeId(item.kind === "photo" ? "f" : "t", taken),
    x: overlaps(item) ? item.x + PASTE_OFFSET_MM : item.x,
    y: overlaps(item) ? item.y + PASTE_OFFSET_MM : item.y,
  }));
  if (copies.length === 0) return { document, ids: [] };
  const pages = document.pages.map(other =>
    other.id === pageId ? { ...other, items: [...other.items, ...copies] } : other
  );
  return { document: { ...document, pages }, ids: copies.map(copy => copy.id) };
}
