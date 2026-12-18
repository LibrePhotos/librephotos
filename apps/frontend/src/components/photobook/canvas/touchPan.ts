export type TouchIntent = "item" | "pan" | "swipe";

const SWIPE_PX = 48;
const SWIPE_MS = 800;
export const TAP_PX = 8;

export function touchIntent(onItem: boolean, zoomed: boolean): TouchIntent {
  if (onItem) return "item";
  return zoomed ? "pan" : "swipe";
}

export function swipeStep(dx: number, dy: number, ms: number): -1 | 0 | 1 {
  if (ms > SWIPE_MS || Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 1.5 * Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

export const isTap = (dx: number, dy: number) => Math.hypot(dx, dy) < TAP_PX;

const ITEM_TARGETS =
  "[data-item], [data-handle], [data-floating], [data-reposition], textarea, input, button, [role=slider]";

export function touchesItem(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(ITEM_TARGETS) !== null;
}
