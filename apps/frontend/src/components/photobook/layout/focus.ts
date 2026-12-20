import type { PhotoBookFocus } from "@librephotos/api-client";

export type FocusSource = Readonly<{ focus: PhotoBookFocus | null }> | undefined;
export type ItemFocus = Readonly<{ focus_x: number; focus_y: number }>;

const UPPER: ItemFocus = { focus_x: 0.5, focus_y: 0.38 };

const fraction = (value: number) => Math.round(Math.min(1, Math.max(0, value)) * 10000) / 10000;

export function defaultFocus(photo: FocusSource): ItemFocus {
  const focus = photo?.focus ?? null;
  if (focus === null || !Number.isFinite(focus.x) || !Number.isFinite(focus.y)) return UPPER;
  return { focus_x: fraction(focus.x), focus_y: fraction(focus.y) };
}
