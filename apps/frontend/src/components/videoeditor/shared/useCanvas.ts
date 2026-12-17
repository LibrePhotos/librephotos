import { useCallback, useEffect, useRef, type RefObject } from "react";

export function devicePixels(): number {
  return typeof window === "undefined" ? 1 : Math.min(2, window.devicePixelRatio || 1);
}

export function sizeCanvas(canvas: HTMLCanvasElement, width: number, height: number): CanvasRenderingContext2D | null {
  const ratio = devicePixels();
  const pixelWidth = Math.max(1, Math.min(8192, Math.round(width * ratio)));
  const pixelHeight = Math.max(1, Math.round(height * ratio));
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  const context = canvas.getContext("2d");
  if (context === null) return null;
  context.setTransform(pixelWidth / Math.max(1, width), 0, 0, pixelHeight / Math.max(1, height), 0, 0);
  context.clearRect(0, 0, width, height);
  return context;
}

export function useFrameScheduler(draw: () => void): () => void {
  const latest = useRef(draw);
  const handle = useRef<number | null>(null);
  useEffect(() => {
    latest.current = draw;
  });
  useEffect(
    () => () => {
      if (handle.current !== null) cancelAnimationFrame(handle.current);
    },
    []
  );
  return useCallback(() => {
    if (handle.current !== null) return;
    handle.current = requestAnimationFrame(() => {
      handle.current = null;
      latest.current();
    });
  }, []);
}

export type CanvasRef = RefObject<HTMLCanvasElement | null>;
