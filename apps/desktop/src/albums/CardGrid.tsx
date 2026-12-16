import { IconArrowLeft } from "@tabler/icons-react";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { t } from "../i18n";
import { IconButton } from "../ui/IconButton";
import { cardWindow } from "./cardWindow";

const CARD_GAP = 16;
const CARD_OVERSCAN = 2;

export function CardGrid({ count, people, render }: { count: number; people: boolean; render(first: number, end: number): ReactNode }) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, viewport: 0, width: 0 });
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    const grid = gridRef.current;
    if (!scroller || !grid) return undefined;
    let frame = 0;
    const read = () => {
      frame = 0;
      const next = { top: scroller.scrollTop - grid.offsetTop, viewport: scroller.clientHeight, width: grid.clientWidth };
      setView(prev => (prev.top === next.top && prev.viewport === next.viewport && prev.width === next.width ? prev : next));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    read();
    const ro = new ResizeObserver(schedule);
    ro.observe(scroller);
    ro.observe(grid);
    scroller.addEventListener("scroll", schedule, { passive: true });
    return () => {
      ro.disconnect();
      scroller.removeEventListener("scroll", schedule);
      cancelAnimationFrame(frame);
    };
  }, []);
  const w = cardWindow({
    count,
    width: view.width,
    minWidth: people ? 120 : 160,
    gap: CARD_GAP,
    ratio: people ? 4 / 3 : 1,
    top: view.top,
    viewport: view.viewport,
    overscan: CARD_OVERSCAN,
  });
  return (
    <div className="page-scroll albums-scroll" ref={scrollRef}>
      <div className="page-body">
        <div className="albums-window" ref={gridRef} style={{ height: w.height }}>
          <div
            className={`albums-grid${people ? " people" : ""}`}
            style={{ transform: `translateY(${w.offset}px)`, gridTemplateColumns: `repeat(${w.columns}, minmax(0, 1fr))` }}
          >
            {render(w.first, w.end)}
          </div>
        </div>
      </div>
    </div>
  );
}

export function BackTitle({ title, back, onBack }: { title: string; back: string; onBack(): void }) {
  return (
    <span className="albums-title">
      <IconButton icon={IconArrowLeft} label={t("albumsPage.backTo", { back })} onClick={onBack} size="sm" />
      <span>{title}</span>
    </span>
  );
}
