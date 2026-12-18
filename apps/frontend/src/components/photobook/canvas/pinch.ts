const pinchListeners = new Set<() => void>();

export function onPinchStart(listener: () => void): () => void {
  pinchListeners.add(listener);
  return () => pinchListeners.delete(listener);
}

let fingers = 0;

export const isPinching = () => fingers >= 2;

type TouchPoint = Readonly<{ x: number; y: number }>;

const distanceOf = (a: TouchPoint, b: TouchPoint) => Math.hypot(a.x - b.x, a.y - b.y);
const middleOf = (a: TouchPoint, b: TouchPoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

export type PinchHandlers = Readonly<{
  start: (middle: TouchPoint) => void;
  move: (scale: number, middle: TouchPoint) => void;
}>;

export type PinchEvent = Readonly<Pick<PointerEvent, "pointerType" | "pointerId" | "clientX" | "clientY">>;

export type PinchTracker = Readonly<{
  down: (event: PinchEvent) => void;
  move: (event: PinchEvent) => void;
  up: (event: PinchEvent) => void;
}>;

export function pinchTracker(handlers: PinchHandlers): PinchTracker {
  const touches = new Map<number, TouchPoint>();
  let start: number | null = null;
  const firstTwo = () => {
    const [a, b] = [...touches.values()];
    return a === undefined || b === undefined ? null : ([a, b] as const);
  };
  const restart = () => {
    const pair = firstTwo();
    if (pair === null) {
      start = null;
      return;
    }
    start = Math.max(1, distanceOf(...pair));
    handlers.start(middleOf(...pair));
  };
  return {
    down: event => {
      if (event.pointerType !== "touch") return;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      fingers = touches.size;
      if (touches.size !== 2) return;
      pinchListeners.forEach(listener => listener());
      restart();
    },
    move: event => {
      if (!touches.has(event.pointerId)) return;
      touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
      const pair = firstTwo();
      if (start === null || pair === null) return;
      handlers.move(distanceOf(...pair) / start, middleOf(...pair));
    },
    up: event => {
      if (!touches.delete(event.pointerId)) return;
      fingers = touches.size;
      if (touches.size >= 2) restart();
      else start = null;
    },
  };
}

export function watchPinch(element: HTMLElement, handlers: PinchHandlers): () => void {
  const tracker = pinchTracker(handlers);
  element.addEventListener("pointerdown", tracker.down, true);
  window.addEventListener("pointermove", tracker.move);
  window.addEventListener("pointerup", tracker.up);
  window.addEventListener("pointercancel", tracker.up);
  return () => {
    element.removeEventListener("pointerdown", tracker.down, true);
    window.removeEventListener("pointermove", tracker.move);
    window.removeEventListener("pointerup", tracker.up);
    window.removeEventListener("pointercancel", tracker.up);
  };
}
