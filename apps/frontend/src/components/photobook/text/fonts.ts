import type { PhotoBookTextItem } from "@librephotos/api-client";
import "./bookFonts.css";

export type BookFont = PhotoBookTextItem["font"];
export type FontLook = Pick<PhotoBookTextItem, "font" | "bold" | "italic">;

const FALLBACK_FAMILY = "sans-serif";
const FAMILIES: Readonly<Record<Exclude<BookFont, "sans">, string>> = {
  serif: '"Lora", serif',
  hand: '"Caveat", cursive',
};

export function interfaceFamily(): string {
  if (typeof document === "undefined") return FALLBACK_FAMILY;
  const family = getComputedStyle(document.documentElement).getPropertyValue("--lp-font-family").trim();
  return family.length > 0 ? family : FALLBACK_FAMILY;
}

export function familyOf(font: BookFont): string {
  return font === "sans" ? interfaceFamily() : FAMILIES[font];
}

export function cssFont(look: FontLook, px: number): string {
  return `${look.italic ? "italic " : ""}${look.bold ? 700 : 400} ${px.toFixed(3)}px ${familyOf(look.font)}`;
}

export type FontRequest = FontLook & Pick<PhotoBookTextItem, "text">;

export async function loadBookFonts(texts: readonly FontRequest[]): Promise<void> {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  const samples = new Map<string, string>();
  for (const request of texts) {
    const key = cssFont(request, 32);
    samples.set(key, `${samples.get(key) ?? ""}${request.text}`.slice(0, 4000));
  }
  await Promise.all(
    [...samples].map(([font, sample]) => document.fonts.load(font, sample.length > 0 ? sample : "A").catch(() => []))
  );
}
