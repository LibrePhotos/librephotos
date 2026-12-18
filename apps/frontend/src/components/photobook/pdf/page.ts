import type { PhotoBookDocument, PhotoBookPhoto, PhotoBookTextItem } from "@librephotos/api-client";
import { photoPlacement, pixelsOf } from "../layout/placement";
import { BLEED_MM, intersect, pageSizeOf, type Box, type Size } from "../layout/sizes";
import { facingPage, sideOfIndex } from "../layout/spreads";

const MARKS_SLUG_MM = 10;
const MARK_FROM_MM = BLEED_MM + 1;
const MARK_TO_MM = MARKS_SLUG_MM - 1;
const FOLD_TOLERANCE_MM = 0.005;

export type PhotoOp = Readonly<{
  kind: "photo";
  itemId: string;
  photoId: string;
  frame: Box;
  radius: number;
  draw: Box;
  source: Box;
  pixels: Readonly<{ width: number; height: number }>;
}>;
type TextOp = Readonly<{ kind: "text"; item: PhotoBookTextItem; box: Box }>;
type DrawOp = PhotoOp | TextOp;
type Line = Readonly<{ x1: number; y1: number; x2: number; y2: number }>;

export type PageDrawing = Readonly<{
  pageId: string;
  size: Size;
  slug: number;
  bleed: Box;
  clip: Box;
  background: string;
  ops: readonly DrawOp[];
  marks: readonly Line[];
}>;

export type DrawingOptions = Readonly<{ bleed: boolean; marks: boolean }>;
type Photos = Readonly<Record<string, PhotoBookPhoto>>;

function photoOp(
  item: Extract<PhotoBookDocument["pages"][number]["items"][number], { kind: "photo" }>,
  shift: number,
  clip: Box,
  photos: Photos
): PhotoOp | null {
  if (item.photo_id === null) return null;
  const frame = { x: item.x + shift, y: item.y, w: item.w, h: item.h };
  const size = { w: item.w, h: item.h };
  const pixels = pixelsOf(photos[item.photo_id], size);
  const placement = photoPlacement(size, pixels, item);
  const visible = { ...placement.visible, x: placement.visible.x + frame.x, y: placement.visible.y + frame.y };
  const draw = intersect(visible, clip);
  if (draw === null || draw.w < FOLD_TOLERANCE_MM || draw.h < FOLD_TOLERANCE_MM) return null;
  const photoX = frame.x + placement.photo.x;
  const photoY = frame.y + placement.photo.y;
  const source = {
    x: (draw.x - photoX) / placement.scale,
    y: (draw.y - photoY) / placement.scale,
    w: draw.w / placement.scale,
    h: draw.h / placement.scale,
  };
  const radius = item.fit === "fit" ? 0 : Math.min(item.radius, item.w / 2, item.h / 2);
  return { kind: "photo", itemId: item.id, photoId: item.photo_id, frame, radius, draw, source, pixels };
}

function cropMarks(size: Size): Line[] {
  const lines: Line[] = [];
  for (const x of [0, size.w]) {
    const outward = x === 0 ? -1 : 1;
    for (const y of [0, size.h]) {
      const down = y === 0 ? -1 : 1;
      lines.push({ x1: x + outward * MARK_FROM_MM, y1: y, x2: x + outward * MARK_TO_MM, y2: y });
      lines.push({ x1: x, y1: y + down * MARK_FROM_MM, x2: x, y2: y + down * MARK_TO_MM });
    }
  }
  return lines;
}

export function pageDrawing(
  document: PhotoBookDocument,
  pageIndex: number,
  photos: Photos,
  options: DrawingOptions
): PageDrawing | null {
  const page = document.pages[pageIndex];
  if (page === undefined) return null;
  const size = pageSizeOf(document);
  const bleedMm = options.bleed ? BLEED_MM : 0;
  const slug = options.marks ? MARKS_SLUG_MM : bleedMm;
  const clip = { x: -bleedMm, y: -bleedMm, w: size.w + 2 * bleedMm, h: size.h + 2 * bleedMm };
  const side = sideOfIndex(pageIndex);
  const facing = facingPage(document, page.id);
  const own = { page, shift: 0 };
  const other = facing === null ? null : { page: facing, shift: side === "left" ? size.w : -size.w };
  const ordered = other === null ? [own] : side === "left" ? [own, other] : [other, own];
  const foldClip = { ...clip, x: side === "left" ? -bleedMm : 0, w: size.w + bleedMm };
  const crossesFold = (item: Box) =>
    side === "left" ? item.x < -FOLD_TOLERANCE_MM : item.x + item.w > size.w + FOLD_TOLERANCE_MM;
  const clipOf = (item: Box, shift: number) => (shift === 0 || crossesFold(item) ? clip : foldClip);
  const ops: DrawOp[] = [];
  for (const { page: source, shift } of ordered) {
    for (const item of source.items) {
      if (item.kind === "photo") {
        const op = photoOp(item, shift, clipOf(item, shift), photos);
        if (op !== null) ops.push(op);
        continue;
      }
      const box = { x: item.x + shift, y: item.y, w: item.w, h: item.h };
      if (item.text.trim().length > 0 && intersect(box, clipOf(item, shift)) !== null)
        ops.push({ kind: "text", item, box });
    }
  }
  return {
    pageId: page.id,
    size,
    slug,
    bleed: clip,
    clip,
    background: page.background,
    ops,
    marks: options.marks ? cropMarks(size) : [],
  };
}
