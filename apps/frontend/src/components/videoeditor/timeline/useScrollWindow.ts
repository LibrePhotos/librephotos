import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

export type ScrollWindow = Readonly<{
  viewWidth: number;
  windowLeft: number;
  windowRight: number;
  scrollLeft: () => number;
  subscribe: (listener: () => void) => () => void;
}>;

export function useScrollWindow(scroller: RefObject<HTMLDivElement | null>): ScrollWindow {
  const [viewWidth, setViewWidth] = useState(0);
  const [block, setBlock] = useState(0);
  const listeners = useRef(new Set<() => void>());
  useEffect(() => {
    const element = scroller.current;
    if (element === null) return;
    const observer = new ResizeObserver(() => setViewWidth(element.clientWidth));
    observer.observe(element);
    setViewWidth(element.clientWidth);
    const onScroll = () => {
      const size = Math.max(200, element.clientWidth / 2);
      setBlock(Math.floor(element.scrollLeft / size));
      for (const listener of listeners.current) listener();
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      observer.disconnect();
      element.removeEventListener("scroll", onScroll);
    };
  }, [scroller]);
  const size = Math.max(200, viewWidth / 2);
  const scrollLeft = useCallback(() => scroller.current?.scrollLeft ?? 0, [scroller]);
  const subscribe = useCallback((listener: () => void) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);
  return {
    viewWidth,
    windowLeft: Math.max(0, (block - 2) * size),
    windowRight: (block + 4) * size + viewWidth,
    scrollLeft,
    subscribe,
  };
}
