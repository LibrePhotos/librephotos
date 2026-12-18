import type { PhotoBookTextItem } from "@librephotos/api-client";
import type { Box } from "../layout/sizes";
import { MM_PER_INCH } from "../layout/sizes";
import { canvasMeasure, drawText } from "../text/draw";
import { layoutText } from "../text/layout";
import { makeCanvas, MAX_CANVAS_PIXELS } from "./canvas";

const TEXT_DPI = 600;

export type TextImage = Readonly<{
  rgb: Uint8Array<ArrayBuffer>;
  alpha: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
  box: Box;
}>;

export function splitRgba(
  rgba: Uint8ClampedArray
): Readonly<{ rgb: Uint8Array<ArrayBuffer>; alpha: Uint8Array<ArrayBuffer> }> {
  const pixels = rgba.length / 4;
  const rgb = new Uint8Array(pixels * 3);
  const alpha = new Uint8Array(pixels);
  for (let pixel = 0; pixel < pixels; pixel++) {
    rgb[pixel * 3] = rgba[pixel * 4] ?? 0;
    rgb[pixel * 3 + 1] = rgba[pixel * 4 + 1] ?? 0;
    rgb[pixel * 3 + 2] = rgba[pixel * 4 + 2] ?? 0;
    alpha[pixel] = rgba[pixel * 4 + 3] ?? 0;
  }
  return { rgb, alpha };
}

function solidRgb(pixels: number, colour: string): Uint8Array<ArrayBuffer> {
  const value = Number.parseInt(colour.slice(1), 16);
  const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  const rgb = new Uint8Array(pixels * 3);
  for (let index = 0; index < rgb.length; index++) rgb[index] = channels[index % 3] ?? 0;
  return rgb;
}

export function textImage(item: PhotoBookTextItem, box: Box, dpi = TEXT_DPI): TextImage | null {
  const measuring = makeCanvas(1, 1);
  const layout = layoutText(item, canvasMeasure(measuring.context));
  measuring.release();
  const pad = layout.fontSize * 0.5;
  const padded = { x: box.x - pad, y: box.y - pad, w: box.w + 2 * pad, h: Math.max(box.h, layout.height) + 2 * pad };
  let perMm = dpi / MM_PER_INCH;
  if (padded.w * padded.h * perMm * perMm > MAX_CANVAS_PIXELS)
    perMm = Math.sqrt(MAX_CANVAS_PIXELS / (padded.w * padded.h));
  const width = Math.max(1, Math.floor(padded.w * perMm));
  const height = Math.max(1, Math.floor(padded.h * perMm));
  const canvas = makeCanvas(width, height);
  try {
    drawText(canvas.context, item, layout, perMm, { x: pad * perMm, y: pad * perMm });
    const { alpha } = splitRgba(canvas.context.getImageData(0, 0, width, height).data);
    if (!alpha.some(value => value > 0)) return null;
    const rgb = solidRgb(alpha.length, item.colour);
    return { rgb, alpha, width, height, box: { ...padded, w: width / perMm, h: height / perMm } };
  } finally {
    canvas.release();
  }
}
