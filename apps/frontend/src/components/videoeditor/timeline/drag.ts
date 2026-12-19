export type DragHandlers = Readonly<{
  move: (dx: number, dy: number, event: PointerEvent) => void;
  end: (cancelled: boolean, moved: boolean) => void;
  threshold?: number;
}>;

export function trackDrag(start: Readonly<{ clientX: number; clientY: number }>, handlers: DragHandlers): () => void {
  const threshold = handlers.threshold ?? 0;
  let moved = threshold === 0;
  let frame: number | null = null;
  let last: PointerEvent | null = null;
  const flush = () => {
    frame = null;
    if (last === null) return;
    handlers.move(last.clientX - start.clientX, last.clientY - start.clientY, last);
  };
  const onMove = (event: PointerEvent) => {
    const dx = event.clientX - start.clientX;
    const dy = event.clientY - start.clientY;
    if (!moved && Math.hypot(dx, dy) < threshold) return;
    moved = true;
    last = event;
    frame ??= requestAnimationFrame(flush);
  };
  const finish = (cancelled: boolean) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    window.removeEventListener("keydown", onKey, true);
    if (frame !== null) cancelAnimationFrame(frame);
    if (!cancelled && moved && last !== null)
      handlers.move(last.clientX - start.clientX, last.clientY - start.clientY, last);
    handlers.end(cancelled, moved);
  };
  const onUp = () => finish(false);
  const onCancel = () => finish(true);
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    event.stopPropagation();
    finish(true);
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  window.addEventListener("keydown", onKey, true);
  return () => finish(true);
}
