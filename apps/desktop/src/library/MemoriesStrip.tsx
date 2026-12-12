import { IconChevronLeft, IconChevronRight, IconPlayerPlayFilled, IconSparkles } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { t, useT } from "../i18n";
import { imageUrl } from "../ipc";
import type { Memory } from "./api";
import { memoryDetails, memoryTitle } from "./photosViews";
import "./Memories.css";

type Edges = { atStart: boolean; atEnd: boolean };

const edgesOf = (el: HTMLElement): Edges => ({
  atStart: el.scrollLeft <= 1,
  atEnd: el.scrollLeft + el.clientWidth >= el.scrollWidth - 1,
});

const photos = (n: number) => t("count.photos", { count: n });

export function MemoryCard({ memory, onPlay }: { memory: Memory; onPlay(): void }) {
  useT();
  const [loaded, setLoaded] = useState(false);
  const title = memoryTitle(memory);
  const details = [memoryDetails(memory), photos(memory.count)].filter(Boolean).join(" · ");
  return (
    <button type="button" className="memory-card" onClick={onPlay} title={t("memories.play")} data-testid="memory-card">
      <img
        src={imageUrl(memory.cover, "thumb", 0, 0, "low")}
        alt=""
        decoding="async"
        draggable={false}
        className={loaded ? "loaded" : undefined}
        onLoad={() => setLoaded(true)}
      />
      <span className="memory-scrim" />
      <span className="memory-text">
        <span className="memory-title">{title}</span>
        <span className="memory-details">{details}</span>
      </span>
      <span className="memory-play" aria-hidden="true">
        <IconPlayerPlayFilled size={14} />
      </span>
    </button>
  );
}

export function MemoriesStrip({ memories, onPlay, onSeeAll }: { memories: readonly Memory[]; onPlay(memory: Memory): void; onSeeAll(): void }) {
  useT();
  const viewport = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState<Edges>({ atStart: true, atEnd: true });
  const count = memories.length;

  useEffect(() => {
    const el = viewport.current;
    if (!el || count === 0) return;
    const update = () => setEdges(edgesOf(el));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [count]);

  if (count === 0) return null;
  const scrollBy = (direction: 1 | -1) => {
    const el = viewport.current;
    if (el) el.scrollBy({ left: direction * el.clientWidth * 0.8, behavior: "smooth" });
  };

  return (
    <section className="memories-strip" aria-label={t("sidemenu.memories")} data-testid="memories-strip">
      <div className="memories-heading">
        <IconSparkles size={18} stroke={1.75} aria-hidden="true" />
        <span className="memories-heading-title">{t("sidemenu.memories")}</span>
        <span className="memories-heading-dot" aria-hidden="true">
          ·
        </span>
        <button type="button" className="memories-see-all" onClick={onSeeAll} data-testid="memories-see-all">
          {t("memories.seeall")}
          <IconChevronRight size={14} stroke={1.75} aria-hidden="true" />
        </button>
      </div>
      <div className="memories-scroller">
        <div
          ref={viewport}
          className="memories-row"
          data-at-start={edges.atStart || undefined}
          data-at-end={edges.atEnd || undefined}
        >
          {memories.map(m => (
            <div key={m.id} className="memories-slot">
              <MemoryCard memory={m} onPlay={() => onPlay(m)} />
            </div>
          ))}
        </div>
        {!edges.atStart && (
          <button type="button" className="memories-arrow" data-side="start" aria-label={t("memories.scrollback")} onClick={() => scrollBy(-1)}>
            <IconChevronLeft size={18} stroke={1.75} />
          </button>
        )}
        {!edges.atEnd && (
          <button type="button" className="memories-arrow" data-side="end" aria-label={t("memories.scrollon")} onClick={() => scrollBy(1)}>
            <IconChevronRight size={18} stroke={1.75} />
          </button>
        )}
      </div>
    </section>
  );
}
