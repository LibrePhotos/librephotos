import { useEffect, type RefObject } from "react";

export function usePinch(
  target: RefObject<HTMLElement | null>,
  enabled: boolean,
  onScale: (scale: number, done: boolean) => void
) {
  useEffect(() => {
    const element = target.current;
    if (element === null || !enabled) return;
    let startDistance = 0;
    const distance = (touches: TouchList) => {
      const a = touches[0];
      const b = touches[1];
      return a === undefined || b === undefined ? 0 : Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };
    const onStart = (event: TouchEvent) => {
      if (event.touches.length === 2) startDistance = distance(event.touches);
    };
    const onMove = (event: TouchEvent) => {
      if (event.touches.length !== 2 || startDistance <= 0) return;
      if (event.cancelable) event.preventDefault();
      onScale(distance(event.touches) / startDistance, false);
    };
    const onEnd = (event: TouchEvent) => {
      if (startDistance > 0 && event.touches.length < 2) {
        startDistance = 0;
        onScale(1, true);
      }
    };
    element.addEventListener("touchstart", onStart, { passive: true });
    element.addEventListener("touchmove", onMove, { passive: false });
    element.addEventListener("touchend", onEnd);
    element.addEventListener("touchcancel", onEnd);
    return () => {
      element.removeEventListener("touchstart", onStart);
      element.removeEventListener("touchmove", onMove);
      element.removeEventListener("touchend", onEnd);
      element.removeEventListener("touchcancel", onEnd);
    };
  }, [target, enabled, onScale]);
}
