import type { PhotoBookDocument, PhotoBookPhoto, PhotoBookPhotoItem } from "@librephotos/api-client";
import { intersect, MM_PER_INCH, type Box, type Point, type Size } from "./sizes";

export type PhotoPixels = Readonly<{ width: number; height: number }>;
export type FrameLook = Pick<PhotoBookPhotoItem, "fit" | "focus_x" | "focus_y" | "zoom">;

export type Placement = Readonly<{
  photo: Box;
  visible: Box;
  source: Box;
  scale: number;
}>;

export const MAX_ZOOM = 8;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const roundFraction = (value: number) => Math.round(value * 10000) / 10000;

export function pixelsOf(photo: Pick<PhotoBookPhoto, "width" | "height"> | undefined, frame: Size): PhotoPixels {
  const width = photo?.width ?? null;
  const height = photo?.height ?? null;
  if (width === null || height === null || width <= 0 || height <= 0) return { width: frame.w, height: frame.h };
  return { width, height };
}

function photoBox(frame: Size, photo: PhotoPixels, look: FrameLook): Readonly<{ box: Box; scale: number }> {
  if (look.fit === "fit") {
    const scale = Math.min(frame.w / photo.width, frame.h / photo.height);
    const w = photo.width * scale;
    const h = photo.height * scale;
    return { box: { x: (frame.w - w) / 2, y: (frame.h - h) / 2, w, h }, scale };
  }
  const scale = Math.max(frame.w / photo.width, frame.h / photo.height) * clamp(look.zoom, 1, MAX_ZOOM);
  const w = photo.width * scale;
  const h = photo.height * scale;
  const x = clamp(frame.w / 2 - look.focus_x * w, frame.w - w, 0);
  const y = clamp(frame.h / 2 - look.focus_y * h, frame.h - h, 0);
  return { box: { x, y, w, h }, scale };
}

export function photoPlacement(frame: Size, photo: PhotoPixels, look: FrameLook): Placement {
  const { box, scale } = photoBox(frame, photo, look);
  const visible = intersect(box, { x: 0, y: 0, w: frame.w, h: frame.h }) ?? { x: 0, y: 0, w: frame.w, h: frame.h };
  const source = {
    x: clamp((visible.x - box.x) / scale, 0, photo.width),
    y: clamp((visible.y - box.y) / scale, 0, photo.height),
    w: Math.min(photo.width, visible.w / scale),
    h: Math.min(photo.height, visible.h / scale),
  };
  return { photo: box, visible, source, scale };
}

function focusRange(frameLength: number, photoLength: number): readonly [number, number] {
  const half = photoLength <= 0 ? 0.5 : Math.min(0.5, frameLength / 2 / photoLength);
  return [half, 1 - half];
}

function clampedFocus(frame: Size, box: Box, focusX: number, focusY: number) {
  const [minX, maxX] = focusRange(frame.w, box.w);
  const [minY, maxY] = focusRange(frame.h, box.h);
  return { focus_x: roundFraction(clamp(focusX, minX, maxX)), focus_y: roundFraction(clamp(focusY, minY, maxY)) };
}

export type FocusZoom = Readonly<{ focus_x: number; focus_y: number; zoom: number }>;

export function panFocus(frame: Size, photo: PhotoPixels, look: FrameLook, dx: number, dy: number): FocusZoom {
  const { box } = photoBox(frame, photo, { ...look, fit: "fill" });
  const centreX = (frame.w / 2 - box.x) / box.w;
  const centreY = (frame.h / 2 - box.y) / box.h;
  return { ...clampedFocus(frame, box, centreX - dx / box.w, centreY - dy / box.h), zoom: look.zoom };
}

export function zoomAt(frame: Size, photo: PhotoPixels, look: FrameLook, zoom: number, at: Point): FocusZoom {
  const before = photoBox(frame, photo, { ...look, fit: "fill" }).box;
  const nextZoom = Math.round(clamp(zoom, 1, MAX_ZOOM) * 1000) / 1000;
  const u = (at.x - before.x) / before.w;
  const v = (at.y - before.y) / before.h;
  const scale = Math.max(frame.w / photo.width, frame.h / photo.height) * nextZoom;
  const w = photo.width * scale;
  const h = photo.height * scale;
  const x = at.x - u * w;
  const y = at.y - v * h;
  const focus = clampedFocus(frame, { x, y, w, h }, (frame.w / 2 - x) / w, (frame.h / 2 - y) / h);
  return { ...focus, zoom: nextZoom };
}

export function effectiveDpi(item: PhotoBookPhotoItem, photo: PhotoBookPhoto | undefined): number | null {
  if (photo === undefined || photo.width === null || photo.height === null) return null;
  const frame = { w: item.w, h: item.h };
  const placement = photoPlacement(frame, pixelsOf(photo, frame), item);
  const across = placement.source.w / (placement.visible.w / MM_PER_INCH);
  const down = placement.source.h / (placement.visible.h / MM_PER_INCH);
  return Math.round(Math.min(across, down));
}

export type LowResolution = Readonly<{ pageId: string; itemId: string; dpi: number }>;

export function lowResolutionItems(
  document: Pick<PhotoBookDocument, "pages">,
  photos: Readonly<Record<string, PhotoBookPhoto>>,
  threshold = 150
): LowResolution[] {
  return document.pages.flatMap(page =>
    page.items.flatMap(item => {
      if (item.kind !== "photo" || item.photo_id === null) return [];
      const photo = photos[item.photo_id];
      if (photo === undefined || !photo.available) return [];
      const dpi = effectiveDpi(item, photo);
      return dpi !== null && dpi < threshold ? [{ pageId: page.id, itemId: item.id, dpi }] : [];
    })
  );
}

export function placementCss(placement: Placement, frame: Size): Readonly<Record<string, string>> {
  const percent = (value: number, of: number) => `${((value / of) * 100).toFixed(4)}%`;
  return {
    left: percent(placement.photo.x, frame.w),
    top: percent(placement.photo.y, frame.h),
    width: percent(placement.photo.w, frame.w),
    height: percent(placement.photo.h, frame.h),
  };
}
