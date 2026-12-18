import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { typing } from "../../videoeditor/editor/keyTargets";
import { followPointer } from "./followPointer";
import { isPinching, watchPinch } from "./pinch";
import { isTap, swipeStep, touchedAt, touchPlan, touchStartOf } from "./touchPan";
import { anchorAt, anchorShift, clampZoom, type CanvasZoom, type ZoomAnchor } from "./zoom";

export type ViewportTouch = Readonly<{
  onSwipe?: (step: 1 | -1) => void;
  onTap?: () => void;
  onStage?: (event: PointerEvent, target: Element | null) => void;
}>;

const stageOf = (element: HTMLElement) => element.querySelector<HTMLElement>("[data-stage]");

function applyAnchor(element: HTMLElement, anchor: ZoomAnchor, zoom: number): void {
  const stage = stageOf(element);
  if (stage === null) return;
  const shift = anchorShift(anchor, stage.getBoundingClientRect(), zoom);
  element.scrollLeft += shift.x;
  element.scrollTop += shift.y;
}

function centreAnchor(
  element: HTMLElement,
  seen: Readonly<{ left: number; top: number; zoom: number }> | null
): ZoomAnchor | null {
  if (seen === null) return null;
  const rect = element.getBoundingClientRect();
  return anchorAt({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 }, seen, seen.zoom);
}

function dragScroll(element: HTMLElement, event: PointerEvent, onEnd?: (dx: number, dy: number) => void) {
  const startX = event.clientX;
  const startY = event.clientY;
  const left = element.scrollLeft;
  const top = element.scrollTop;
  followPointer(event, {
    move: move => {
      element.scrollLeft = left - (move.clientX - startX);
      element.scrollTop = top - (move.clientY - startY);
    },
    up: up => onEnd?.(up.clientX - startX, up.clientY - startY),
  });
}

function swipeOrTap(touch: ViewportTouch, event: PointerEvent, clears: boolean): void {
  const startX = event.clientX;
  const startY = event.clientY;
  const startedAt = event.timeStamp;
  followPointer(event, {
    up: up => {
      const dx = up.clientX - startX;
      const dy = up.clientY - startY;
      if (isTap(dx, dy)) return clears ? touch.onTap?.() : undefined;
      const step = swipeStep(dx, dy, up.timeStamp - startedAt);
      if (step !== 0) touch.onSwipe?.(step);
    },
  });
}

export function useViewportPan(viewport: RefObject<HTMLDivElement | null>, zoom: CanvasZoom, touch?: ViewportTouch) {
  const anchor = useRef<ZoomAnchor | null>(null);
  const latest = useRef({ zoom, touch });
  useEffect(() => {
    latest.current = { zoom, touch };
  });

  const seen = useRef<Readonly<{ left: number; top: number; zoom: number }> | null>(null);
  useLayoutEffect(() => {
    const element = viewport.current;
    if (element === null) return;
    const remember = () => {
      const stage = stageOf(element)?.getBoundingClientRect();
      seen.current = stage === undefined ? null : { left: stage.left, top: stage.top, zoom: zoom.zoom };
    };
    const pending = anchor.current ?? centreAnchor(element, seen.current);
    anchor.current = null;
    if (zoom.zoom <= 1) {
      element.scrollLeft = 0;
      element.scrollTop = 0;
    } else if (pending !== null) applyAnchor(element, pending, zoom.zoom);
    remember();
    element.addEventListener("scroll", remember, { passive: true });
    return () => element.removeEventListener("scroll", remember);
  }, [zoom.zoom, viewport]);

  useLayoutEffect(() => {
    const stage = viewport.current === null ? null : stageOf(viewport.current);
    if (stage === null) return;
    const rect = stage.getBoundingClientRect();
    seen.current = { left: rect.left, top: rect.top, zoom: zoom.zoom };
  });

  useEffect(() => {
    const element = viewport.current;
    if (element === null) return;
    let space = false;
    const zoomAround = (next: number, keep: ZoomAnchor) => {
      const current = latest.current.zoom;
      const clamped = clampZoom(next);
      anchor.current = keep;
      if (clamped === current.zoom) applyAnchor(element, keep, clamped);
      else current.setZoom(clamped);
    };
    const anchorFor = (point: { x: number; y: number }) => {
      const stage = stageOf(element);
      return stage === null ? null : anchorAt(point, stage.getBoundingClientRect(), latest.current.zoom.zoom);
    };
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const keep = anchorFor({ x: event.clientX, y: event.clientY });
      if (keep !== null) zoomAround(latest.current.zoom.zoom * Math.exp(-event.deltaY / 300), keep);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== " " || typing(event.target)) return;
      const down = event.type === "keydown";
      if (down && !space && !element.matches(":hover")) return;
      if (!down && !space) return;
      event.preventDefault();
      space = down;
      if (space) element.dataset.panning = "";
      else delete element.dataset.panning;
    };
    const onPointerDown = (event: PointerEvent) => {
      const current = latest.current;
      if (event.pointerType === "touch" && current.touch !== undefined) {
        if (isPinching()) return;
        const target = touchedAt(event);
        if (target !== null && element.contains(target)) current.touch.onStage?.(event, target);
        const plan = touchPlan(touchStartOf(target, event.clientX, event.clientY, false, current.zoom.zoom > 1));
        const clears = plan.tap === "clear";
        if (plan.drag === "pan") {
          const onTap = current.touch.onTap;
          dragScroll(element, event, (dx, dy) => (clears && isTap(dx, dy) ? onTap?.() : undefined));
        }
        if (plan.drag === "swipe") swipeOrTap(current.touch, event, clears);
        return;
      }
      if (event.button !== 1 && !(space && event.button === 0)) return;
      event.preventDefault();
      event.stopPropagation();
      dragScroll(element, event);
    };
    let pinchStart: Readonly<{ zoom: number; anchor: ZoomAnchor }> | null = null;
    const stopPinch = watchPinch(element, {
      start: middle => {
        const keep = anchorFor(middle);
        pinchStart = keep === null ? null : { zoom: latest.current.zoom.zoom, anchor: keep };
      },
      move: (scale, middle) => {
        if (pinchStart === null) return;
        zoomAround(pinchStart.zoom * scale, { ...pinchStart.anchor, target: middle });
      },
    });
    const onTouchMove = (event: TouchEvent) => {
      if (latest.current.touch !== undefined && event.cancelable) event.preventDefault();
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    element.addEventListener("touchmove", onTouchMove, { passive: false });
    element.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      stopPinch();
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("touchmove", onTouchMove);
      element.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, [viewport]);
}
