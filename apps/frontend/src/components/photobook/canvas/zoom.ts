import { useMemo, useState } from "react";

export const MIN_ZOOM = 1;
export const MAX_CANVAS_ZOOM = 6;
const STEP = 1.25;
const SCREEN_PX_PER_MM = 96 / 25.4;

export const clampZoom = (zoom: number) => Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_ZOOM, zoom));

export function fitPxPerMm(
  space: Readonly<{ width: number; height: number }>,
  sheet: Readonly<{ windowW: number; pageH: number }>,
  padding: Readonly<{ x: number; y: number }>
): number {
  const width = Math.max(40, space.width - 2 * padding.x) / sheet.windowW;
  const height = Math.max(40, space.height - 2 * padding.y) / sheet.pageH;
  return Math.max(0.05, Math.min(width, height));
}

export const percentOf = (pxPerMm: number) => Math.round((pxPerMm / SCREEN_PX_PER_MM) * 100);

export function scrollToKeep(
  anchor: Readonly<{ x: number; y: number }>,
  scroll: Readonly<{ left: number; top: number }>,
  ratio: number
): Readonly<{ left: number; top: number }> {
  return {
    left: (scroll.left + anchor.x) * ratio - anchor.x,
    top: (scroll.top + anchor.y) * ratio - anchor.y,
  };
}

export type CanvasZoom = Readonly<{
  zoom: number;
  setZoom: (zoom: number) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  fit: () => void;
  fitPx: number;
  setFitPx: (px: number) => void;
}>;

export function useCanvasZoom(): CanvasZoom {
  const [zoom, setRaw] = useState(1);
  const [fitPx, setFitPx] = useState(1);
  return useMemo(
    () => ({
      zoom,
      setZoom: (next: number) => setRaw(clampZoom(next)),
      zoomIn: () => setRaw(current => clampZoom(current * STEP)),
      zoomOut: () => setRaw(current => clampZoom(current / STEP)),
      fit: () => setRaw(1),
      fitPx,
      setFitPx,
    }),
    [zoom, fitPx]
  );
}
