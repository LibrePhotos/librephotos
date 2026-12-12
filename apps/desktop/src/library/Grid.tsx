import {
  IconAlertTriangle,
  IconCamera,
  IconCloud,
  IconCloudCheck,
  IconCloudOff,
  IconCloudUpload,
  IconMovie,
  IconPhoto,
  IconPlayerPlayFilled,
  IconStack2,
  IconStarFilled,
} from "@tabler/icons-react";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { markInteraction } from "../db/database";
import { t, useFormatLocale, useT } from "../i18n";
import { imageUrl } from "../ipc";
import { enqueueThumb, type Ticket } from "../lib/thumbQueue";
import { remoteThumbUrl, type LibraryFile } from "./api";
import { dayKey, dayKeyOfIso, groupDayLabel } from "./dates";
import { FALLBACK_ASPECT, blocksToRender, justify, type Part, type Source } from "./layout";
import { Scrubber } from "./Scrubber";
import { pointOfDay, type ScrubPoint } from "./scrubberLayout";
import type { ServerHit } from "./serverHit";
import { thumbhashUrl } from "./thumbhash";
import { formatVideoTime } from "./viewOptions";
import "./Grid.css";

const OVERSCAN_PX = 800;
const noSelect = () => undefined;
const NO_HITS: ServerHit[] = [];
const MIN_WIDTH_WITH_COUNT = 250;
const GUTTER = 20;
const GLYPH = 14;

const photos = (n: number) => t("count.photos", { count: n });

function aspectOf(f: LibraryFile | undefined): number {
  if (!f || !f.width || !f.height) return FALLBACK_ASPECT;
  return Math.min(4, Math.max(0.25, f.width / f.height));
}

const plainDay = (day: string): string => day;

function dayParts<T>(items: T[], source: Source, keyOf: (item: T) => number | null, out: Part[], dayText: (day: string) => string = plainDay) {
  let i = 0;
  while (i < items.length) {
    const first = items[i];
    if (first === undefined) break;
    const key = keyOf(first);
    let end = i + 1;
    while (end < items.length) {
      const next = items[end];
      if (next === undefined || keyOf(next) !== key) break;
      end++;
    }
    out.push({ kind: "group", label: key === null ? t("grid.noDate") : dayText(groupDayLabel(key)), day: key, count: end - i, source, start: i, end });
    i = end;
  }
}

const takenDay = (f: LibraryFile) => dayKey(f.takenMs);

function RemoteBadge({ file }: { file: LibraryFile }) {
  useT();
  switch (file.remote) {
    case "present":
      return (
        <span className="tile-badge" title={t("grid.onServer")} data-remote="present">
          <IconCloudCheck size={14} stroke={2} aria-label={t("grid.onServer")} />
        </span>
      );
    case "uploading":
    case "checking":
      return (
        <span className="tile-badge busy" title={t("grid.uploadingTo")} data-remote="uploading">
          <IconCloudUpload size={14} stroke={2} aria-label={t("upload.status.uploading")} />
        </span>
      );
    case "failed":
      return (
        <span className="tile-badge" title={t("upload.unknown_error")} data-remote="failed">
          <IconAlertTriangle size={14} stroke={2} aria-label={t("upload.unknown_error")} />
        </span>
      );
    case "absent":
      return (
        <span className="tile-badge" title={t("grid.onlyHere")} data-remote="absent">
          <IconCloudOff size={14} stroke={2} aria-label={t("grid.onlyHere")} />
        </span>
      );
    default:
      return null;
  }
}

function DurationBadge({ ms }: { ms: number | null }) {
  const t = useT();
  return (
    <span className="tile-badge" aria-label={t("phototile.video")}>
      <IconPlayerPlayFilled size={GLYPH - 2} aria-hidden="true" />
      {ms !== null && ms > 0 && formatVideoTime(ms)}
    </span>
  );
}

function StackBadge({ count }: { count: number }) {
  const t = useT();
  const label = t("organize.stackOf", { count });
  return (
    <span className="tile-badge" role="img" aria-label={label} title={label} data-testid="tile-stack">
      <IconStack2 size={GLYPH} aria-hidden="true" />
      {count}
    </span>
  );
}

function FavoriteBadge({ rating }: { rating: number }) {
  const t = useT();
  const label = t("grid.favouriteRated", { rating });
  return (
    <span className="tile-badge" role="img" aria-label={label} title={label} data-testid="tile-favorite">
      <IconStarFilled size={GLYPH} aria-hidden="true" />
    </span>
  );
}

export type GridSelection = {
  selecting: boolean;
  selected: ReadonlySet<string>;
  onSelect(index: number, range: boolean): void;
};

type TileProps = {
  file: LibraryFile;
  index: number;
  left: number;
  top: number;
  width: number;
  height: number;
  center: RefObject<number>;
  showRemote: boolean;
  onOpen(index: number): void;
  selectable: boolean;
  selecting: boolean;
  selected: boolean;
  onSelect(index: number, range: boolean): void;
};

const Tile = memo(function Tile({
  file,
  index,
  left,
  top,
  width,
  height,
  center,
  showRemote,
  onOpen,
  selectable,
  selecting,
  selected,
  onSelect,
}: TileProps) {
  useT();
  const [src, setSrc] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const ticket = useRef<Ticket | null>(null);
  const url = imageUrl(file, "thumb", 0, 0, "low");
  const topRef = useRef(top);
  topRef.current = top;
  useEffect(() => {
    const t = enqueueThumb(
      () => Math.abs(topRef.current - center.current) + left / 1000,
      () => setSrc(url),
    );
    ticket.current = t;
    return () => t.cancel();
  }, [url, center, left]);
  const settle = () => ticket.current?.release();
  const Fallback = file.kind === "video" ? IconMovie : file.kind === "raw" ? IconCamera : IconPhoto;
  const click = (e: MouseEvent) => {
    if (selectable && (selecting || e.shiftKey)) onSelect(index, e.shiftKey);
    else onOpen(index);
  };
  return (
    <div className={`tile-cell${selected ? " selected" : ""}`} style={{ left, top, width, height }}>
      <button
        type="button"
        className="tile"
        title={file.name}
        aria-label={file.name}
        aria-pressed={selecting ? selected : undefined}
        onClick={click}
      >
        {failed ? (
          <span className="tile-fallback">
            <Fallback size={22} stroke={1.5} />
          </span>
        ) : (
          src && (
            <img
              src={src}
              alt=""
              decoding="async"
              draggable={false}
              className={loaded ? "loaded" : undefined}
              onLoad={() => {
                settle();
                setLoaded(true);
              }}
              onError={() => {
                settle();
                setFailed(true);
              }}
            />
          )
        )}
        {(file.kind === "raw" || file.kind === "video" || file.stack || (file.rawVariants ?? 0) > 0) && (
          <span className="tile-corner top-right">
            {file.stack && <StackBadge count={file.stack.count} />}
            {(file.kind === "raw" || (file.rawVariants ?? 0) > 0) && (
              <span className="tile-badge" title={file.kind === "raw" ? undefined : t("organize.hasRaw")}>
                {t("grid.raw")}
              </span>
            )}
            {file.kind === "video" && <DurationBadge ms={file.durationMs} />}
          </span>
        )}
        {file.favorite && (
          <span className="tile-corner bottom-left">
            <FavoriteBadge rating={file.rating} />
          </span>
        )}
        {showRemote && file.remote !== "unknown" && (
          <span className="tile-corner bottom-right">
            <RemoteBadge file={file} />
          </span>
        )}
      </button>
      {selectable && (
        <input
          type="checkbox"
          className="tile-check"
          checked={selected}
          aria-label={t("grid.select", { name: file.name })}
          tabIndex={selecting ? -1 : 0}
          onChange={() => undefined}
          onClick={e => {
            e.stopPropagation();
            onSelect(index, e.shiftKey);
          }}
        />
      )}
    </div>
  );
});

const RemoteTile = memo(function RemoteTile({
  hit,
  left,
  top,
  width,
  height,
  badge,
  onOpen,
}: {
  hit: ServerHit;
  left: number;
  top: number;
  width: number;
  height: number;
  badge: boolean;
  onOpen(hit: ServerHit): void;
}) {
  useT();
  const [loaded, setLoaded] = useState(false);
  const placeholder = useMemo(() => thumbhashUrl(hit.thumbhash), [hit.thumbhash]);
  return (
    <button
      type="button"
      className="tile"
      style={{ left, top, width, height, backgroundImage: placeholder ? `url(${placeholder})` : undefined }}
      aria-label={t("source.serverPhoto")}
      onClick={() => onOpen(hit)}
      data-testid="remote-tile"
    >
      <img
        src={remoteThumbUrl(hit.imageHash)}
        alt=""
        decoding="async"
        draggable={false}
        className={loaded ? "loaded" : undefined}
        onLoad={() => setLoaded(true)}
      />
      {hit.video && (
        <span className="tile-corner top-right">
          <DurationBadge ms={hit.videoMs} />
        </span>
      )}
      {hit.favorite && (
        <span className="tile-corner bottom-left">
          <FavoriteBadge rating={hit.rating} />
        </span>
      )}
      {badge && (
        <span className="tile-corner bottom-right">
          <span className="tile-badge" title={t("grid.onlyOnServer")}>
            <IconCloud size={GLYPH} stroke={2} aria-label={t("grid.onlyOnServer")} />
          </span>
        </span>
      )}
    </button>
  );
});

export function Grid({
  files,
  showRemote,
  onOpen,
  scrollKey,
  remote,
  onOpenRemote,
  sections,
  scale = 1,
  flat = false,
  remoteBadge = true,
  selection,
  dayOf = takenDay,
  dayText = plainDay,
  header,
}: {
  files: LibraryFile[];
  showRemote: boolean;
  onOpen(index: number): void;
  scrollKey: string;
  remote?: ServerHit[];
  onOpenRemote?(hit: ServerHit): void;
  sections?: boolean;
  scale?: number;
  flat?: boolean;
  remoteBadge?: boolean;
  selection?: GridSelection;
  dayOf?(file: LibraryFile): number | null;
  dayText?(day: string): string;
  header?: ReactNode;
}) {
  const formats = useFormatLocale();
  const scrollRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(0);
  const hasHeader = header !== undefined && header !== null;
  const [view, setView] = useState({ top: 0, height: 0, width: 0 });
  const center = useRef(0);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      setView(prev =>
        prev.top === el.scrollTop && prev.height === el.clientHeight && prev.width === el.clientWidth
          ? prev
          : { top: el.scrollTop, height: el.clientHeight, width: el.clientWidth },
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    const onScroll = () => {
      markInteraction();
      schedule();
    };
    read();
    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [scrollKey]);

  useLayoutEffect(() => {
    const el = headerRef.current;
    if (!hasHeader || !el) {
      setHeaderHeight(0);
      return;
    }
    const measure = () => setHeaderHeight(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [hasHeader]);

  const hits = remote ?? NO_HITS;
  const parts = useMemo(() => {
    const out: Part[] = [];
    if (sections && files.length > 0) out.push({ kind: "section", id: "local", title: t("grid.onThisComputer"), count: files.length });
    if (flat) {
      if (files.length > 0)
        out.push({ kind: "group", label: null, day: null, count: files.length, source: 0, start: 0, end: files.length });
    } else {
      dayParts(files, 0, dayOf, out, dayText);
    }
    if (hits.length > 0) {
      if (sections) out.push({ kind: "section", id: "remote", title: t("grid.onlyOnServer"), count: hits.length });
      if (flat) out.push({ kind: "group", label: null, day: null, count: hits.length, source: 1, start: 0, end: hits.length });
      else dayParts(hits, 1, h => dayKeyOfIso(h.date), out);
    }
    return out;
  }, [files, hits, sections, flat, dayOf, dayText, formats]);

  const width = Math.max(0, view.width - 2 * GUTTER);
  const layout = useMemo(
    () => justify(parts, width, (source, i) => (source === 0 ? aspectOf(files[i]) : 1), scale),
    [parts, width, files, scale],
  );
  const points = useMemo(() => {
    const out: ScrubPoint[] = [];
    for (const b of layout.blocks) if (b.kind === "header") out.push(pointOfDay(b.label, b.top + headerHeight, b.day));
    return out;
  }, [layout, headerHeight]);
  const canvasTop = view.top - headerHeight;
  center.current = canvasTop + view.height / 2;

  const out = [];
  for (const b of blocksToRender(layout.blocks, canvasTop - OVERSCAN_PX, canvasTop + view.height + OVERSCAN_PX)) {
    const block = layout.blocks[b];
    if (!block) continue;
    if (block.kind === "section") {
      out.push(
        <div
          key={`s${block.id}`}
          className="grid-section"
          style={{ top: block.top, height: block.height }}
          data-testid={`section-${block.id}`}
        >
          <h2 className="grid-section-title">{block.title}</h2>
          <div className="grid-section-count">{photos(block.count)}</div>
        </div>,
      );
    } else if (block.kind === "header") {
      const narrow = block.width < MIN_WIDTH_WITH_COUNT;
      out.push(
        <div
          key={`h${block.top}|${block.left}`}
          className="grid-day"
          style={{
            top: block.top,
            left: block.left,
            width: block.width,
            height: Math.max(block.height, block.bottom - block.top),
          }}
        >
          <div className="grid-day-inner" title={narrow ? `${block.label} · ${photos(block.count)}` : undefined}>
            <span className="grid-day-date">{block.label}</span>
            {!narrow && <span className="grid-day-count">{photos(block.count)}</span>}
          </div>
        </div>,
      );
    } else {
      for (const t of block.tiles) {
        if (t.source === 1) {
          const hit = hits[t.index];
          if (!hit || !onOpenRemote) continue;
          out.push(
            <RemoteTile
              key={`r${hit.imageHash}`}
              hit={hit}
              left={t.left}
              top={block.top}
              width={t.width}
              height={block.height}
              badge={remoteBadge}
              onOpen={onOpenRemote}
            />,
          );
          continue;
        }
        const f = files[t.index];
        if (!f) continue;
        out.push(
          <Tile
            key={`${f.path}|${f.modifiedMs}`}
            file={f}
            index={t.index}
            left={t.left}
            top={block.top}
            width={t.width}
            height={block.height}
            center={center}
            showRemote={showRemote}
            onOpen={onOpen}
            selectable={selection !== undefined}
            selecting={selection?.selecting ?? false}
            selected={selection?.selected.has(f.id) ?? false}
            onSelect={selection?.onSelect ?? noSelect}
          />,
        );
      }
    }
  }

  const scrubbed = points.length >= 2;
  return (
    <div className="grid-wrap">
      <div
        ref={scrollRef}
        className={`grid-scroll${scrubbed ? " scrubbed" : ""}`}
        data-testid="library-grid"
        data-selecting={selection?.selecting ? "true" : undefined}
      >
        {hasHeader && <div ref={headerRef}>{header}</div>}
        <div className="grid-canvas" style={{ height: layout.height }}>
          {view.width > 0 && out}
        </div>
      </div>
      {scrubbed && <Scrubber scrollRef={scrollRef} points={points} contentHeight={layout.height + headerHeight} />}
    </div>
  );
}
