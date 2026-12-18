import { MM_PER_INCH, type Box } from "../layout/sizes";
import { makeCanvas, MAX_CANVAS_PIXELS } from "./canvas";

export type Target = Readonly<{ width: number; height: number; capped: boolean }>;
export type Pixels = Readonly<{ width: number; height: number }>;

const JPEG_QUALITY = 0.92;

export function targetSize(source: Box, draw: Box, dpi: number, maxPixels = MAX_CANVAS_PIXELS): Target {
  const perMm = Math.min(dpi / MM_PER_INCH, source.w / draw.w, source.h / draw.h);
  let width = Math.max(1, Math.round(draw.w * perMm));
  let height = Math.max(1, Math.round(draw.h * perMm));
  const capped = width * height > maxPixels;
  if (capped) {
    const shrink = Math.sqrt(maxPixels / (width * height));
    width = Math.max(1, Math.floor(width * shrink));
    height = Math.max(1, Math.floor(height * shrink));
  }
  return { width, height, capped };
}

export async function framePicture(bitmap: ImageBitmap, source: Box, pixels: Pixels, target: Target): Promise<Blob> {
  const sx = bitmap.width / pixels.width;
  const sy = bitmap.height / pixels.height;
  const canvas = makeCanvas(target.width, target.height);
  try {
    canvas.context.imageSmoothingEnabled = true;
    canvas.context.imageSmoothingQuality = "high";
    canvas.context.drawImage(
      bitmap,
      source.x * sx,
      source.y * sy,
      source.w * sx,
      source.h * sy,
      0,
      0,
      target.width,
      target.height
    );
    return await canvas.toBlob("image/jpeg", JPEG_QUALITY);
  } finally {
    canvas.release();
  }
}

export type PictureLoader = (photoId: string, signal: AbortSignal) => Promise<Blob>;

export type PictureCache = Readonly<{
  bitmap: (photoId: string) => Promise<ImageBitmap | null>;
  done: (photoId: string) => void;
}>;

export function pictureCache(
  load: PictureLoader,
  uses: ReadonlyMap<string, number>,
  signal: AbortSignal
): PictureCache {
  const left = new Map(uses);
  const blobs = new Map<string, Promise<Blob | null>>();
  const blobOf = (photoId: string) => {
    const known = blobs.get(photoId);
    if (known !== undefined) return known;
    const loading = load(photoId, signal).catch(() => null);
    blobs.set(photoId, loading);
    return loading;
  };
  return {
    bitmap: async photoId => {
      const blob = await blobOf(photoId);
      if (blob === null) return null;
      try {
        return await createImageBitmap(blob);
      } catch {
        return null;
      }
    },
    done: photoId => {
      const remaining = (left.get(photoId) ?? 1) - 1;
      left.set(photoId, remaining);
      if (remaining <= 0) blobs.delete(photoId);
    },
  };
}
