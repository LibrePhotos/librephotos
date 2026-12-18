import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { typing } from "../../videoeditor/editor/keyTargets";
import { watchPinch } from "./pinch";
import { scrollToKeep, type CanvasZoom } from "./zoom";

type Anchor = Readonly<{ x: number; y: number; ratio: number }>;

export function useViewportPan(viewport: RefObject<HTMLDivElement | null>, zoom: CanvasZoom) {
  const anchor = useRef<Anchor | null>(null);
  const latest = useRef(zoom);
  useEffect(() => {
    latest.current = zoom;
  });

  useLayoutEffect(() => {
    const element = viewport.current;
    const pending = anchor.current;
    if (element === null || pending === null) return;
    anchor.current = null;
    const next = scrollToKeep(pending, { left: element.scrollLeft, top: element.scrollTop }, pending.ratio);
    element.scrollLeft = next.left;
    element.scrollTop = next.top;
  }, [zoom.zoom, viewport]);

  useEffect(() => {
    const element = viewport.current;
    if (element === null) return;
    let space = false;
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const current = latest.current;
      const next = Math.min(6, Math.max(1, current.zoom * Math.exp(-event.deltaY / 300)));
      if (next === current.zoom) return;
      const rect = element.getBoundingClientRect();
      anchor.current = { x: event.clientX - rect.left, y: event.clientY - rect.top, ratio: next / current.zoom };
      current.setZoom(next);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== " " || typing(event.target)) return;
      space = event.type === "keydown";
      if (space) element.dataset.panning = "";
      else delete element.dataset.panning;
    };
    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 1 && !(space && event.button === 0)) return;
      event.preventDefault();
      event.stopPropagation();
      const startX = event.clientX;
      const startY = event.clientY;
      const left = element.scrollLeft;
      const top = element.scrollTop;
      const onMove = (move: PointerEvent) => {
        element.scrollLeft = left - (move.clientX - startX);
        element.scrollTop = top - (move.clientY - startY);
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    };
    const stopPinch = watchPinch(
      element,
      () => latest.current.zoom,
      (zoom, at) => {
        const current = latest.current;
        const next = Math.min(6, Math.max(1, zoom));
        if (next === current.zoom) return;
        anchor.current = { ...at, ratio: next / current.zoom };
        current.setZoom(next);
      }
    );
    element.addEventListener("wheel", onWheel, { passive: false });
    element.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKey);
    return () => {
      stopPinch();
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
    };
  }, [viewport]);
}
