const FACE_TIME_WINDOW_SECONDS = 1;

export type PixelSize = Readonly<{ width: number; height: number }>;
export type PixelRect = Readonly<{ left: number; top: number; width: number; height: number }>;

export function contentBox(element: PixelRect, media: PixelSize): PixelRect | null {
  if (element.width <= 0 || element.height <= 0 || media.width <= 0 || media.height <= 0) return null;
  const scale = Math.min(element.width / media.width, element.height / media.height);
  const width = media.width * scale;
  const height = media.height * scale;
  return {
    left: element.left + (element.width - width) / 2,
    top: element.top + (element.height - height) / 2,
    width,
    height,
  };
}

export function atFaceTime(currentTime: number, seconds: number | null): boolean {
  return Math.abs(currentTime - (seconds ?? 0)) <= FACE_TIME_WINDOW_SECONDS;
}

export function sameRect(a: PixelRect | null, b: PixelRect | null): boolean {
  if (a === null || b === null) return a === b;
  return a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height;
}
