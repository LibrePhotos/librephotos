const pinchListeners = new Set<() => void>();

export function onPinchStart(listener: () => void): () => void {
  pinchListeners.add(listener);
  return () => pinchListeners.delete(listener);
}

export type TouchPoint = Readonly<{ x: number; y: number }>;

const distanceOf = (a: TouchPoint, b: TouchPoint) => Math.hypot(a.x - b.x, a.y - b.y);
const middleOf = (a: TouchPoint, b: TouchPoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export type PinchHandlers = Readonly<{
  start: (middle: TouchPoint) => void;
  move: (scale: number, middle: TouchPoint) => void;
}>;

export function watchPinch(element: HTMLElement, handlers: PinchHandlers): () => void {
  const touches = new Map<number, TouchPoint>();
  let start: number | null = null;
  const onDown = (event: PointerEvent) => {
    if (event.pointerType !== "touch") return;
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touches.size !== 2) return;
    const [a, b] = [...touches.values()];
    if (a === undefined || b === undefined) return;
    start = Math.max(1, distanceOf(a, b));
    pinchListeners.forEach(listener => listener());
    handlers.start(middleOf(a, b));
  };
  const onMove = (event: PointerEvent) => {
    if (!touches.has(event.pointerId)) return;
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [a, b] = [...touches.values()];
    if (start === null || a === undefined || b === undefined) return;
    handlers.move(distanceOf(a, b) / start, middleOf(a, b));
  };
  const onUp = (event: PointerEvent) => {
    touches.delete(event.pointerId);
    if (touches.size < 2) start = null;
  };
  element.addEventListener("pointerdown", onDown, true);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onUp);
  return () => {
    element.removeEventListener("pointerdown", onDown, true);
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
  };
}
