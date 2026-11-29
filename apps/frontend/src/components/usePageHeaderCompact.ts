import { useLayoutEffect, useRef, useState, type RefObject } from "react";

export const MIN_TITLE_WIDTH = 240;

type Widths = Readonly<{
  header: number;
  text: number;
  actions: number;
  labelledActions: number;
}>;

export function titleTooNarrow({ header, text, actions, labelledActions }: Widths): boolean {
  if (header === 0) return false;
  return text + actions - labelledActions < MIN_TITLE_WIDTH;
}

type Parts = Readonly<{
  root: RefObject<HTMLDivElement | null>;
  text: RefObject<HTMLDivElement | null>;
  actions: RefObject<HTMLDivElement | null>;
}>;

export function usePageHeaderCompact({ root, text, actions }: Parts, hasActions: boolean): boolean {
  const [compact, setCompact] = useState(false);
  const compactNow = useRef(false);
  const labelledWidth = useRef(0);

  useLayoutEffect(() => {
    const rootEl = root.current;
    const textEl = text.current;
    const actionsEl = actions.current;
    if (!hasActions || !rootEl || !textEl || !actionsEl) return undefined;
    const measure = () => {
      if (!compactNow.current) labelledWidth.current = actionsEl.offsetWidth;
      const next = titleTooNarrow({
        header: rootEl.clientWidth,
        text: textEl.offsetWidth,
        actions: actionsEl.offsetWidth,
        labelledActions: labelledWidth.current,
      });
      compactNow.current = next;
      setCompact(next);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(rootEl);
    observer.observe(actionsEl);
    return () => observer.disconnect();
  }, [root, text, actions, hasActions]);

  return compact;
}
