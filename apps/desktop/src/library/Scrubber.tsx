import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type RefObject } from "react";
import { THUMB_HEIGHT, labelAt, markersFor, placePoints, scrollToY, thumbTop, yToScroll, type ScrubPoint } from "./scrubberLayout";
import "./Scrubber.css";

const HIDE_AFTER_MS = 2500;
const LONG_SCROLL_PX = 600;
const LONG_SCROLL_WINDOW_MS = 1000;

function pointerY(e: PointerEvent<HTMLDivElement>): number {
  const rect = e.currentTarget.getBoundingClientRect();
  return Math.max(Math.min(e.clientY - rect.top, rect.height), 0);
}

function useVisibility(dragging: RefObject<boolean>) {
  const [visible, setVisible] = useState(false);
  const timer = useRef(0);
  const arm = useCallback(() => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(function hide() {
      if (dragging.current) {
        timer.current = window.setTimeout(hide, HIDE_AFTER_MS);
        return;
      }
      setVisible(false);
    }, HIDE_AFTER_MS);
  }, [dragging]);
  const show = useCallback(() => {
    setVisible(true);
    arm();
  }, [arm]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { visible, show };
}

export function Scrubber({
  scrollRef,
  points,
  contentHeight,
}: {
  scrollRef: RefObject<HTMLDivElement | null>;
  points: readonly ScrubPoint[];
  contentHeight: number;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const draggingRef = useRef(false);
  const [dragging, setDragging] = useState(false);
  const [hoverY, setHoverY] = useState<number | null>(null);
  const [currentY, setCurrentY] = useState(0);
  const [height, setHeight] = useState(0);
  const [scrollRange, setScrollRange] = useState(0);
  const { visible, show } = useVisibility(draggingRef);
  const lastScroll = useRef({ top: Number.NaN, at: 0 });

  useLayoutEffect(() => {
    const track = trackRef.current;
    const el = scrollRef.current;
    if (!track || !el) return;
    const measure = () => {
      setHeight(track.clientHeight);
      setScrollRange(Math.max(0, el.scrollHeight - el.clientHeight));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(track);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scrollRef, contentHeight]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let frame = 0;
    const sync = () => {
      frame = 0;
      if (draggingRef.current) return;
      const range = Math.max(0, el.scrollHeight - el.clientHeight);
      setCurrentY(scrollToY(el.scrollTop, trackRef.current?.clientHeight ?? 0, range));
      const now = performance.now();
      const last = lastScroll.current;
      if (Number.isNaN(last.top) || now - last.at > LONG_SCROLL_WINDOW_MS) {
        lastScroll.current = { top: el.scrollTop, at: now };
      } else if (Math.abs(el.scrollTop - last.top) > LONG_SCROLL_PX) {
        lastScroll.current = { top: el.scrollTop, at: now };
        show();
      }
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(sync);
    };
    sync();
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [scrollRef, show, height, scrollRange]);

  const placed = useMemo(() => placePoints(points, height, scrollRange), [points, height, scrollRange]);
  const markers = useMemo(() => markersFor(placed), [placed]);

  const pending = useRef<number | null>(null);
  const jumpTo = (y: number) => {
    setCurrentY(y);
    const schedule = pending.current === null;
    pending.current = yToScroll(y, height, scrollRange);
    if (!schedule) return;
    requestAnimationFrame(() => {
      const el = scrollRef.current;
      if (el && pending.current !== null) el.scrollTop = pending.current;
      pending.current = null;
    });
  };

  if (points.length < 2 || scrollRange <= 0) return <div ref={trackRef} className="scrubber" hidden />;

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (!visible) {
      show();
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    draggingRef.current = true;
    setDragging(true);
    jumpTo(pointerY(e));
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    show();
    const y = pointerY(e);
    setHoverY(y);
    if (draggingRef.current) jumpTo(y);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (draggingRef.current) {
      draggingRef.current = false;
      setDragging(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (e.pointerType !== "mouse" || e.clientX < rect.left || e.clientX > rect.right) setHoverY(null);
  };

  const pointing = hoverY !== null;
  const bubbleY = pointing ? hoverY : thumbTop(currentY, height) + THUMB_HEIGHT / 2;
  const bubble = labelAt(placed, hoverY ?? currentY);

  return (
    <div
      ref={trackRef}
      className="scrubber"
      aria-hidden="true"
      data-visible={visible || undefined}
      data-active={pointing || dragging || undefined}
      data-testid="scrubber"
      onMouseEnter={show}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onPointerLeave={() => {
        if (!draggingRef.current) setHoverY(null);
      }}
    >
      <div className="scrubber-track" />
      <div className="scrubber-thumb" style={{ top: thumbTop(currentY, height) }} />
      {pointing && <div className="scrubber-hover" style={{ top: hoverY }} />}
      {(pointing || dragging) &&
        markers.map(m => (
          <button
            key={`${m.label}|${m.targetY}`}
            type="button"
            tabIndex={-1}
            className="scrubber-marker"
            style={{ top: m.y }}
            onPointerDown={e => e.stopPropagation()}
            onClick={() => {
              setCurrentY(m.y);
              const el = scrollRef.current;
              if (el) el.scrollTop = m.targetY;
            }}
          >
            {m.label}
          </button>
        ))}
      {visible && bubble && (
        <div className="scrubber-bubble" style={{ top: bubbleY }} data-testid="scrubber-bubble">
          {bubble}
        </div>
      )}
    </div>
  );
}
