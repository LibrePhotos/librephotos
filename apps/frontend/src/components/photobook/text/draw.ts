import type { PhotoBookTextItem } from "@librephotos/api-client";
import { cssFont } from "./fonts";
import type { TextLayout, TextMeasure } from "./layout";

export type TextCanvas = Pick<
  CanvasRenderingContext2D,
  "font" | "textAlign" | "textBaseline" | "direction" | "fillStyle" | "measureText" | "fillText" | "save" | "restore"
>;

export function canvasMeasure(context: Pick<TextCanvas, "font" | "measureText">): TextMeasure {
  const cache = new Map<string, number>();
  return (text, look, px) => {
    const font = cssFont(look, px);
    const key = `${font}|${text}`;
    const known = cache.get(key);
    if (known !== undefined) return known;
    context.font = font;
    const width = context.measureText(text).width;
    if (cache.size > 5000) cache.clear();
    cache.set(key, width);
    return width;
  };
}

export function sharedMeasure(): TextMeasure {
  const canvas =
    typeof OffscreenCanvas === "function" ? new OffscreenCanvas(1, 1) : globalThis.document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("no_canvas");
  return canvasMeasure(context);
}

export function drawText(
  context: TextCanvas,
  item: Pick<PhotoBookTextItem, "font" | "bold" | "italic" | "colour">,
  layout: TextLayout,
  pxPerMm: number,
  origin: Readonly<{ x: number; y: number }> = { x: 0, y: 0 }
): void {
  context.save();
  context.font = cssFont(item, layout.fontSize * pxPerMm);
  context.textAlign = "left";
  context.textBaseline = "middle";
  context.direction = layout.direction;
  context.fillStyle = item.colour;
  layout.lines.forEach((line, index) => {
    const y = origin.y + (index + 0.5) * layout.lineHeight * pxPerMm;
    context.fillText(line.text, origin.x + line.x * pxPerMm, y);
  });
  context.restore();
}
