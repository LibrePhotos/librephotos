import type { PhotoBookDocument, PhotoBookItem, PhotoBookPage } from "@librephotos/api-client";

export type Found = Readonly<{ item: PhotoBookItem; page: PhotoBookPage; pageIndex: number; itemIndex: number }>;

export function findItem(document: Pick<PhotoBookDocument, "pages">, itemId: string): Found | null {
  for (const [pageIndex, page] of document.pages.entries()) {
    const itemIndex = page.items.findIndex(item => item.id === itemId);
    const item = page.items[itemIndex];
    if (item !== undefined) return { item, page, pageIndex, itemIndex };
  }
  return null;
}

export function pageOfItem(document: Pick<PhotoBookDocument, "pages">, itemId: string): PhotoBookPage | null {
  return findItem(document, itemId)?.page ?? null;
}

export function usedPhotoIds(document: Pick<PhotoBookDocument, "pages">): string[] {
  const ids = new Set<string>();
  for (const page of document.pages) {
    for (const item of page.items) if (item.kind === "photo" && item.photo_id !== null) ids.add(item.photo_id);
  }
  return [...ids];
}
