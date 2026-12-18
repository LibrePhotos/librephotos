import { onPinchStart } from "./pinch";

type Follow = Readonly<{
  move?: (move: PointerEvent) => void;
  up: (up: PointerEvent) => void;
  stopped?: () => void;
}>;

export function followPointer(event: PointerEvent, follow: Follow): () => void {
  const pointer = event.pointerId;
  const mine = (other: PointerEvent) => other.pointerId === pointer;
  let open = true;
  const detach = () => {
    open = false;
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onCancel);
    stopPinch();
  };
  const stop = () => {
    if (!open) return;
    detach();
    follow.stopped?.();
  };
  const onMove = (move: PointerEvent) => {
    if (mine(move)) follow.move?.(move);
  };
  const onUp = (up: PointerEvent) => {
    if (!mine(up)) return;
    detach();
    follow.up(up);
  };
  const onCancel = (cancel: PointerEvent) => {
    if (mine(cancel)) stop();
  };
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onUp);
  window.addEventListener("pointercancel", onCancel);
  const stopPinch = onPinchStart(stop);
  return stop;
}
