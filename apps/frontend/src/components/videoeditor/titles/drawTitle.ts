import { MOVIE_FRAME_SIZES, type MovieDocument, type MovieTitle } from "@librephotos/api-client";
import { MOVIE_TITLE_COLOURS } from "../../../theme/palette";
import { layoutTitle, type FrameSize, type TitleLook } from "./layout";

export type TitleCanvas = Pick<
  CanvasRenderingContext2D,
  | "font"
  | "textAlign"
  | "textBaseline"
  | "direction"
  | "fillStyle"
  | "strokeStyle"
  | "lineWidth"
  | "lineJoin"
  | "shadowColor"
  | "shadowBlur"
  | "measureText"
  | "fillText"
  | "strokeText"
  | "save"
  | "restore"
>;

const WEIGHT = 700;
const FALLBACK_FAMILY = "sans-serif";

function titleFontFamily(): string {
  if (typeof document === "undefined") return FALLBACK_FAMILY;
  const family = getComputedStyle(document.documentElement).getPropertyValue("--lp-font-family").trim();
  return family.length > 0 ? family : FALLBACK_FAMILY;
}

const fontOf = (fontSize: number, family: string) => `${WEIGHT} ${fontSize.toFixed(2)}px ${family}`;

export function titleMeasure(
  context: Pick<TitleCanvas, "font" | "measureText">,
  family = titleFontFamily()
): (text: string, fontSize: number) => number {
  return (text, fontSize) => {
    context.font = fontOf(fontSize, family);
    return context.measureText(text).width;
  };
}

export function drawTitle(context: TitleCanvas, title: TitleLook, frame: FrameSize, family = titleFontFamily()): void {
  const measure = titleMeasure(context, family);
  const layout = layoutTitle(title, frame, measure);
  context.save();
  context.font = fontOf(layout.fontSize, family);
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.direction = layout.direction;
  context.lineJoin = "round";
  context.lineWidth = Math.max(1, layout.fontSize * 0.14);
  context.strokeStyle = MOVIE_TITLE_COLOURS.outline;
  context.fillStyle = MOVIE_TITLE_COLOURS.fill;
  layout.lines.forEach((line, index) => {
    const y = layout.firstBaseline + index * layout.lineHeight;
    context.shadowColor = MOVIE_TITLE_COLOURS.shadow;
    context.shadowBlur = layout.fontSize * 0.25;
    context.strokeText(line, layout.centerX, y, layout.maxWidth);
    context.shadowBlur = 0;
    context.fillText(line, layout.centerX, y, layout.maxWidth);
  });
  context.restore();
}

async function loadTitleFont(texts: readonly string[], family = titleFontFamily()): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  const sample = texts.join(" ").slice(0, 2000) || "A";
  try {
    await document.fonts.load(fontOf(32, family), sample);
  } catch {
    return;
  }
}

export function frameOf(document: Pick<MovieDocument, "aspect">): FrameSize {
  const [width, height] = MOVIE_FRAME_SIZES[document.aspect];
  return { width, height };
}

async function titlePng(
  document: Pick<MovieDocument, "aspect">,
  title: TitleLook,
  frame: FrameSize = frameOf(document)
): Promise<Blob> {
  const family = titleFontFamily();
  await loadTitleFont([title.text], family);
  if (typeof OffscreenCanvas === "function") {
    const canvas = new OffscreenCanvas(frame.width, frame.height);
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("no_canvas");
    drawTitle(context, title, frame, family);
    return canvas.convertToBlob({ type: "image/png" });
  }
  const canvas = window.document.createElement("canvas");
  canvas.width = frame.width;
  canvas.height = frame.height;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("no_canvas");
  drawTitle(context, title, frame, family);
  return new Promise((resolve, reject) =>
    canvas.toBlob(blob => (blob === null ? reject(new Error("no_png")) : resolve(blob)), "image/png")
  );
}

export async function titlePngs(document: MovieDocument): Promise<Array<Readonly<{ id: string; png: Blob }>>> {
  const titles: readonly MovieTitle[] = document.titles;
  await loadTitleFont(titles.map(title => title.text));
  return Promise.all(titles.map(async title => ({ id: title.id, png: await titlePng(document, title) })));
}
