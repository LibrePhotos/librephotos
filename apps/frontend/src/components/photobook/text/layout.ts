import type { PhotoBookTextItem } from "@librephotos/api-client";
import { directionOf, wrapLines } from "../../videoeditor/titles/layout";
import { ptToMm } from "../layout/sizes";

export const LINE_HEIGHT = 1.3;
export const MEASURE_PX = 100;

export type TextLook = Pick<PhotoBookTextItem, "text" | "font" | "size" | "align" | "bold" | "italic" | "w">;
export type TextMeasure = (text: string, look: TextLook, px: number) => number;

export type TextLine = Readonly<{ text: string; x: number; width: number }>;
export type TextLayout = Readonly<{
  lines: readonly TextLine[];
  fontSize: number;
  lineHeight: number;
  height: number;
  direction: "ltr" | "rtl";
}>;

export function layoutText(item: TextLook, measure: TextMeasure): TextLayout {
  const fontSize = ptToMm(item.size);
  const toMm = fontSize / MEASURE_PX;
  const widthOf = (text: string) => measure(text, item, MEASURE_PX) * toMm;
  const direction = directionOf(item.text);
  const lines = wrapLines(item.text, item.w, widthOf).map(text => {
    const width = Math.min(widthOf(text), item.w);
    const free = item.w - width;
    const x = item.align === "left" ? 0 : item.align === "right" ? free : free / 2;
    return { text, x, width };
  });
  const lineHeight = fontSize * LINE_HEIGHT;
  return { lines, fontSize, lineHeight, height: Math.max(1, lines.length * lineHeight), direction };
}

export function textHeight(item: TextLook, measure: TextMeasure): number {
  return Math.round(layoutText(item, measure).height * 100) / 100;
}
