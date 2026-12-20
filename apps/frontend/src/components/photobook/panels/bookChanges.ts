import type { PhotoBookDocument } from "@librephotos/api-client";
import { addPage } from "../document/pages";
import { fillBook, type FillPhoto } from "../layout/fill";
import { applyLayout, bestLayout, isLayoutPage } from "../layout/layouts";
import { pageSizeOf } from "../layout/sizes";
import type { AspectOf } from "../toolbar/frameCount";

export function reflowAll(document: PhotoBookDocument, aspectOf: AspectOf): PhotoBookDocument {
  const page = pageSizeOf(document);
  return document.pages.reduce((next, current) => {
    if (!isLayoutPage(next, current.id)) return next;
    const aspects = current.items.flatMap(item =>
      item.kind === "photo" ? [item.photo_id === null ? 0 : (aspectOf(item.photo_id) ?? 0)] : []
    );
    if (aspects.length === 0) return next;
    const layout = bestLayout(aspects, page, next.margin, next.gap);
    return layout === null ? next : applyLayout(next, current.id, layout);
  }, document);
}

export type Appended = Readonly<{ document: PhotoBookDocument; pages: number; placed: number }>;

export function appendFilled(document: PhotoBookDocument, photos: readonly FillPhoto[]): Appended {
  if (photos.length === 0) return { document, pages: 0, placed: 0 };
  const filled = fillBook(photos, {
    size: document.size,
    margin: document.margin,
    gap: document.gap,
    density: "balanced",
    captions: "none",
    title: "",
    continuation: true,
  });
  const pages = filled.document.pages
    .filter(page => page.items.some(item => item.kind === "photo"))
    .map(page => ({ ...page, items: page.items.filter(item => item.kind === "photo" || item.text.trim() !== "") }));
  let next = document;
  let added = 0;
  for (const page of pages) {
    const result = addPage(next, next.pages.length, page);
    if (result.id === null) break;
    next = result.document;
    added += 1;
  }
  const placed = new Set(
    next.pages
      .slice(document.pages.length)
      .flatMap(page =>
        page.items.flatMap(item => (item.kind === "photo" && item.photo_id !== null ? [item.photo_id] : []))
      )
  ).size;
  return { document: next, pages: added, placed };
}
