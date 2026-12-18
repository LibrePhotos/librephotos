const SWIPE_PX = 48;
const SWIPE_MS = 800;
const TAP_PX = 8;

export type TouchedItem = "none" | "unselected" | "selected";

export type TouchStart = Readonly<{ pinching: boolean; control: boolean; item: TouchedItem; zoomed: boolean }>;

export type TouchPlan = Readonly<{ drag: "none" | "item" | "pan" | "swipe"; tap: "none" | "select" | "clear" }>;

const NOTHING: TouchPlan = { drag: "none", tap: "none" };

export function touchPlan({ pinching, control, item, zoomed }: TouchStart): TouchPlan {
  if (pinching || control) return NOTHING;
  if (item === "selected") return { drag: "item", tap: "none" };
  return { drag: zoomed ? "pan" : "swipe", tap: item === "unselected" ? "select" : "clear" };
}

export function swipeStep(dx: number, dy: number, ms: number): -1 | 0 | 1 {
  if (ms > SWIPE_MS || Math.abs(dx) < SWIPE_PX || Math.abs(dx) < 1.5 * Math.abs(dy)) return 0;
  return dx < 0 ? 1 : -1;
}

export const isTap = (dx: number, dy: number) => Math.hypot(dx, dy) < TAP_PX;

type Rect = Readonly<{ left: number; top: number; right: number; bottom: number }>;

export const insideRect = (rect: Rect, x: number, y: number) =>
  x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;

export const touchedAt = (event: PointerEvent): Element | null =>
  document.elementFromPoint(event.clientX, event.clientY) ?? (event.target instanceof Element ? event.target : null);

const CONTROLS = "[data-handle], [data-floating], [data-reposition], textarea, input, button, [role=slider]";

export function touchesControl(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(CONTROLS) !== null;
}

export type ItemUnderTouch = Readonly<{ id: string; selected: boolean }>;

export function itemUnderTouch(target: EventTarget | null, x: number, y: number): ItemUnderTouch | null {
  const element = target instanceof Element ? target.closest<HTMLElement>("[data-item]") : null;
  const id = element?.dataset.item;
  if (element === null || id === undefined || !insideRect(element.getBoundingClientRect(), x, y)) return null;
  return { id, selected: element.dataset.selected !== undefined };
}

export function touchStartOf(
  target: Element | null,
  x: number,
  y: number,
  pinching: boolean,
  zoomed: boolean
): TouchStart {
  const item = itemUnderTouch(target, x, y);
  return {
    pinching,
    control: touchesControl(target),
    item: item === null ? "none" : item.selected ? "selected" : "unselected",
    zoomed,
  };
}
