const pinchListeners = new Set<() => void>();

export function onPinchStart(listener: () => void): () => void {
  pinchListeners.add(listener);
  return () => pinchListeners.delete(listener);
}

type Touch = Readonly<{ x: number; y: number }>;

const distanceOf = (a: Touch, b: Touch) => Math.hypot(a.x - b.x, a.y - b.y);

export function watchPinch(
  element: HTMLElement,
  zoomNow: () => number,
  zoomTo: (zoom: number, at: Touch) => void
): () => void {
  const touches = new Map<number, Touch>();
  let start: Readonly<{ distance: number; zoom: number }> | null = null;
  const onDown = (event: PointerEvent) => {
    if (event.pointerType !== "touch") return;
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (touches.size !== 2) return;
    const [a, b] = [...touches.values()];
    if (a === undefined || b === undefined) return;
    start = { distance: Math.max(1, distanceOf(a, b)), zoom: zoomNow() };
    pinchListeners.forEach(listener => listener());
  };
  const onMove = (event: PointerEvent) => {
    if (!touches.has(event.pointerId)) return;
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const [a, b] = [...touches.values()];
    if (start === null || a === undefined || b === undefined) return;
    const rect = element.getBoundingClientRect();
    const at = { x: (a.x + b.x) / 2 - rect.left, y: (a.y + b.y) / 2 - rect.top };
    zoomTo((start.zoom * distanceOf(a, b)) / start.distance, at);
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
