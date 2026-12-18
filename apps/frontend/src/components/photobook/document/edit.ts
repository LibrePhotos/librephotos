import {
  PHOTO_BOOK_MAX_TEXT,
  type PhotoBookDocument,
  type PhotoBookItem,
  type PhotoBookPage,
} from "@librephotos/api-client";

export const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
export const COORDINATE_LIMIT = 1000;
export const MIN_ITEM_MM = 5;

export function cutText(text: string): string {
  if (text.length <= PHOTO_BOOK_MAX_TEXT) return text;
  let kept = "";
  for (const character of text) {
    if (kept.length + character.length > PHOTO_BOOK_MAX_TEXT) break;
    kept += character;
  }
  return kept;
}

function shallowEqual(a: object, b: object): boolean {
  const left = Object.entries(a);
  const right = new Map(Object.entries(b));
  return left.length === right.size && left.every(([key, value]) => right.has(key) && right.get(key) === value);
}

export function mapPages(
  document: PhotoBookDocument,
  change: (page: PhotoBookPage, index: number) => PhotoBookPage
): PhotoBookDocument {
  let changed = false;
  const pages = document.pages.map((page, index) => {
    const next = change(page, index);
    if (next !== page) changed = true;
    return next;
  });
  return changed ? { ...document, pages } : document;
}

export function mapItems(
  document: PhotoBookDocument,
  ids: ReadonlySet<string>,
  change: (item: PhotoBookItem) => PhotoBookItem
): PhotoBookDocument {
  return mapPages(document, page => {
    let changed = false;
    const items = page.items.map(item => {
      if (!ids.has(item.id)) return item;
      const next = change(item);
      if (next === item || shallowEqual(next, item)) return item;
      changed = true;
      return next;
    });
    return changed ? { ...page, items } : page;
  });
}

export function updateItem(
  document: PhotoBookDocument,
  id: string,
  change: (item: PhotoBookItem) => PhotoBookItem
): PhotoBookDocument {
  return mapItems(document, new Set([id]), change);
}

export function replacePage(document: PhotoBookDocument, page: PhotoBookPage): PhotoBookDocument {
  return mapPages(document, other => (other.id === page.id ? page : other));
}

export function findPage(document: Pick<PhotoBookDocument, "pages">, pageId: string): PhotoBookPage | undefined {
  return document.pages.find(page => page.id === pageId);
}
