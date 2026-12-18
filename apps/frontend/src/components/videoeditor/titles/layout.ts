import type { MovieTitle } from "@librephotos/api-client";

export type FrameSize = Readonly<{ width: number; height: number }>;
export type TitleLook = Pick<MovieTitle, "text" | "size" | "position">;

export type TitleLayout = Readonly<{
  lines: readonly string[];
  fontSize: number;
  lineHeight: number;
  centerX: number;
  firstBaseline: number;
  direction: "ltr" | "rtl";
  maxWidth: number;
}>;

const SIZE_SCALE: Readonly<Record<MovieTitle["size"], number>> = { small: 0.045, medium: 0.07, large: 0.1 };
const LINE_HEIGHT = 1.25;
const WIDTH_SHARE = 0.86;
const HEIGHT_SHARE = 0.8;
const EDGE_MARGIN = 0.08;
const MIN_FONT = 6;

const STRONG = /\p{L}/u;
const RIGHT_TO_LEFT =
  /[\p{Script=Hebrew}\p{Script=Arabic}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}]/u;

export function directionOf(text: string): "ltr" | "rtl" {
  for (const character of text) {
    if (STRONG.test(character)) return RIGHT_TO_LEFT.test(character) ? "rtl" : "ltr";
  }
  return "ltr";
}

function graphemes(text: string): string[] {
  if (typeof Intl.Segmenter === "function") {
    return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map(part => part.segment);
  }
  return Array.from(text);
}

const NO_SPACE_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Myanmar}\p{Script=Khmer}]/u;

export function breakTokens(text: string): string[] {
  const tokens: string[] = [];
  for (const word of text.split(/(\s+)/)) {
    if (word.length === 0) continue;
    if (NO_SPACE_SCRIPT.test(word)) tokens.push(...graphemes(word));
    else tokens.push(word);
  }
  return tokens;
}

function splitLong(line: string, maxWidth: number, measure: (text: string) => number, lines: string[]): string {
  let rest = graphemes(line);
  while (rest.length > 1 && measure(rest.join("")) > maxWidth) {
    let count = 1;
    while (count < rest.length - 1 && measure(rest.slice(0, count + 1).join("")) <= maxWidth) count += 1;
    lines.push(rest.slice(0, count).join("").trimEnd());
    rest = rest.slice(count);
    while (rest.length > 1 && (rest[0] ?? "").trim() === "") rest = rest.slice(1);
  }
  return rest.join("");
}

export function wrapLines(text: string, maxWidth: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split(/\r?\n/)) {
    let line = "";
    for (const token of breakTokens(paragraph)) {
      const candidate = line.length === 0 ? token.trimStart() : line + token;
      if (candidate.length === 0) continue;
      if (measure(candidate.trimEnd()) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line.trim().length > 0) {
        lines.push(line.trimEnd());
        line = token.trimStart();
      } else {
        line = candidate;
      }
      line = splitLong(line, maxWidth, measure, lines);
    }
    lines.push(line.trimEnd());
  }
  while (lines.length > 1 && lines.at(-1) === "") lines.pop();
  while (lines.length > 1 && lines[0] === "") lines.shift();
  return lines;
}

export function layoutTitle(
  title: TitleLook,
  frame: FrameSize,
  measure: (text: string, fontSize: number) => number
): TitleLayout {
  const short = Math.min(frame.width, frame.height);
  const maxWidth = frame.width * WIDTH_SHARE;
  let fontSize = Math.max(MIN_FONT, short * SIZE_SCALE[title.size]);
  let lines = wrapLines(title.text, maxWidth, text => measure(text, fontSize));
  while (lines.length * fontSize * LINE_HEIGHT > frame.height * HEIGHT_SHARE && fontSize > MIN_FONT) {
    fontSize = Math.max(MIN_FONT, fontSize * 0.9);
    lines = wrapLines(title.text, maxWidth, text => measure(text, fontSize));
  }
  const lineHeight = fontSize * LINE_HEIGHT;
  const block = lines.length * lineHeight;
  const margin = frame.height * EDGE_MARGIN;
  const top =
    title.position === "top"
      ? margin
      : title.position === "bottom"
        ? frame.height - margin - block
        : (frame.height - block) / 2;
  return {
    lines,
    fontSize,
    lineHeight,
    centerX: frame.width / 2,
    firstBaseline: top + lineHeight / 2 + fontSize * 0.35,
    direction: directionOf(title.text),
    maxWidth,
  };
}

export function titleAtPoint<T extends TitleLook>(
  titles: readonly T[],
  frame: FrameSize,
  measure: (text: string, fontSize: number) => number,
  x: number,
  y: number
): T | undefined {
  for (const title of [...titles].reverse()) {
    const layout = layoutTitle(title, frame, measure);
    const top = layout.firstBaseline - layout.lineHeight / 2 - layout.fontSize * 0.35;
    const bottom = top + layout.lines.length * layout.lineHeight;
    const half = layout.maxWidth / 2;
    if (y >= top && y <= bottom && x >= layout.centerX - half && x <= layout.centerX + half) return title;
  }
  return undefined;
}
