import type { PhotoBookTextItem } from "@librephotos/api-client";
import type { Box } from "../layout/sizes";
import { MM_PER_INCH } from "../layout/sizes";
import { canvasMeasure, drawText } from "../text/draw";
import type { TextLayout } from "../text/layout";
import { layoutText } from "../text/layout";
import { makeCanvas, MAX_CANVAS_PIXELS } from "./canvas";

const TEXT_DPI = 600;
const INK_DIFFERENCE = 64;
const OWN_COLOURS = /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u;

export type TextImage = Readonly<{
  rgb: Uint8Array<ArrayBuffer>;
  alpha: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
  box: Box;
}>;

type Planes = Readonly<{ rgb: Uint8Array<ArrayBuffer>; alpha: Uint8Array<ArrayBuffer> }>;

function channelsOf(colour: string): readonly number[] {
  const value = Number.parseInt(colour.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

export function contrastColour(colour: string): string {
  const flipped = channelsOf(colour).map(channel => (channel < 128 ? "ff" : "00"));
  return `#${flipped.join("")}`;
}

export function textPlanes(inked: Uint8ClampedArray, contrast: Uint8ClampedArray | null, colour: string): Planes {
  const ink = channelsOf(colour);
  const pixels = inked.length / 4;
  const rgb = new Uint8Array(pixels * 3);
  const alpha = new Uint8Array(pixels);
  for (let pixel = 0; pixel < pixels; pixel++) {
    const at = pixel * 4;
    alpha[pixel] = inked[at + 3] ?? 0;
    let difference = contrast === null ? 255 : 0;
    for (let channel = 0; channel < 3 && contrast !== null; channel++)
      difference = Math.max(difference, Math.abs((inked[at + channel] ?? 0) - (contrast[at + channel] ?? 0)));
    const ownColour = difference < INK_DIFFERENCE;
    for (let channel = 0; channel < 3; channel++)
      rgb[pixel * 3 + channel] = ownColour ? (inked[at + channel] ?? 0) : (ink[channel] ?? 0);
  }
  return { rgb, alpha };
}

function render(
  item: PhotoBookTextItem,
  layout: TextLayout,
  colour: string,
  size: Readonly<{ width: number; height: number; perMm: number; pad: number }>
): Uint8ClampedArray {
  const canvas = makeCanvas(size.width, size.height);
  try {
    drawText(canvas.context, { ...item, colour }, layout, size.perMm, {
      x: size.pad * size.perMm,
      y: size.pad * size.perMm,
    });
    return canvas.context.getImageData(0, 0, size.width, size.height).data;
  } finally {
    canvas.release();
  }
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
  const size = { width, height, perMm, pad };
  const inked = render(item, layout, item.colour, size);
  const contrast = OWN_COLOURS.test(item.text) ? render(item, layout, contrastColour(item.colour), size) : null;
  const { rgb, alpha } = textPlanes(inked, contrast, item.colour);
  if (!alpha.some(value => value > 0)) return null;
  return { rgb, alpha, width, height, box: { ...padded, w: width / perMm, h: height / perMm } };
}
