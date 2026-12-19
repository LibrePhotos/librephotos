import { IconPlus } from "@tabler/icons-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type CSSProperties,
  type PointerEvent,
  type WheelEvent,
} from "react";
import { useTranslation } from "react-i18next";
import { useEditor, useEditorLayout, useTimelineView } from "../editor/EditorContext";
import { NOTHING } from "../editor/selection";
import { ClipLane } from "./ClipLane";
import { trackDrag } from "./drag";
import { followScroll, movieFits } from "./follow";
import { formatPosition } from "./format";
import { timeAtClientX, type TimelineFrame } from "./frame";
import { clampPps, clipBoxes } from "./geometry";
import { laneMetrics } from "./metrics";
import { MusicLane } from "./MusicLane";
import { squaresWidth } from "./reorder";
import { Ruler } from "./Ruler";
import classes from "./Timeline.module.css";
import { TitleLane } from "./TitleLane";
import { useLibraryDrop } from "./useLibraryDrop";
import { usePhoneScroll } from "./usePhoneScroll";
import { usePinch } from "./usePinch";
import { useReorder } from "./useReorder";
import { useScrollWindow } from "./useScrollWindow";

export type TimelineProps = Readonly<{ onAdd: () => void; onMusic: () => void }>;

export function Timeline({ onAdd, onMusic }: TimelineProps) {
  const { t } = useTranslation();
  const editor = useEditor();
  const layout = useEditorLayout();
  const view = useTimelineView();
  const { pps } = view;
  const { engine, timeline, skimming } = editor;
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const playhead = useRef<HTMLDivElement>(null);
  const skimmer = useRef<HTMLDivElement>(null);
  const skimmerLabel = useRef<HTMLSpanElement>(null);
  const programmatic = useRef<number | null>(null);
  const scroll = useScrollWindow(scroller);
  const metrics = laneMetrics(layout);
  const phone = layout === "phone";
  const origin = phone ? scroll.viewWidth / 2 : 16;
  const tail = phone ? scroll.viewWidth / 2 : metrics.endPadding;
  const clipCount = editor.document.clips.length;
  const boxes = useMemo(() => clipBoxes(timeline, pps, origin), [timeline, pps, origin]);
  const frame: TimelineFrame = {
    layout,
    pps,
    origin,
    boxes,
    windowLeft: scroll.windowLeft,
    windowRight: scroll.windowRight,
    content,
    scroller,
  };

  const reorder = useReorder(frame);
  const squares = reorder.state?.squares === true;
  const contentWidth = squares
    ? squaresWidth(clipCount, metrics.square, origin, tail)
    : origin + timeline.total * pps + tail;
  const drop = useLibraryDrop(frame);
  const dropBox = drop.slot === null ? undefined : boxes[drop.slot];
  const lastBox = boxes.at(-1);
  const dropLeft =
    drop.slot === null ? null : (dropBox?.left ?? (lastBox === undefined ? origin : lastBox.left + lastBox.width));
  const dropStyle: CSSProperties | undefined =
    dropLeft === null
      ? undefined
      : { transform: `translateX(${dropLeft - 1}px)`, top: metrics.clipTop, height: metrics.strip + metrics.sound };

  const setScroll = useCallback((left: number) => {
    const element = scroller.current;
    if (element === null) return;
    const target = Math.max(0, Math.round(left));
    if (Math.abs(element.scrollLeft - target) < 1) return;
    programmatic.current = target;
    element.scrollLeft = target;
  }, []);

  const lastPlayhead = useRef(Number.NaN);
  useEffect(() => {
    const place = () => {
      const time = skimming.playheadTime();
      const moved = time !== lastPlayhead.current;
      lastPlayhead.current = time;
      if (phone) {
        setScroll(time * pps);
        return;
      }
      const x = origin + time * pps;
      if (playhead.current !== null) playhead.current.style.transform = `translateX(${x}px)`;
      const element = scroller.current;
      const playing = engine.state.get().playing;
      if (element === null || (!playing && !moved)) return;
      const next = followScroll(x, element.scrollLeft, element.clientWidth, playing);
      if (next !== null) setScroll(next);
    };
    place();
    return engine.time.subscribe(place);
  }, [engine, skimming, phone, pps, origin, setScroll]);

  const zoomAnchor = useRef<{ time: number; x: number } | null>(null);
  const lastPps = useRef(pps);
  useLayoutEffect(() => {
    const previous = lastPps.current;
    if (previous === pps) return;
    lastPps.current = pps;
    const element = scroller.current;
    if (element === null) return;
    const time = engine.time.get();
    if (phone) {
      setScroll(time * pps);
      return;
    }
    const anchor = zoomAnchor.current ?? { time, x: origin + time * previous - element.scrollLeft };
    zoomAnchor.current = null;
    if (movieFits(origin, timeline.total, pps, element.clientWidth)) {
      setScroll(0);
      return;
    }
    setScroll(origin + anchor.time * pps - anchor.x);
  }, [pps, phone, origin, engine, setScroll, timeline.total]);

  const onLongPress = usePhoneScroll({
    phone,
    scroller,
    scroll,
    programmatic,
    reorder,
    total: timeline.total,
    pps,
    squares: { count: clipCount, size: metrics.square, origin },
    setScroll,
  });

  const pinchBase = useRef<number | null>(null);
  const onPinch = useCallback(
    (scale: number, done: boolean) => {
      if (done) {
        pinchBase.current = null;
        return;
      }
      pinchBase.current ??= pps;
      view.setPps(clampPps(pinchBase.current * scale));
    },
    [pps, view]
  );
  usePinch(scroller, phone, onPinch);

  const wheelZoom = useRef<{ pps: number } | null>(null);
  const onWheel = (event: WheelEvent<HTMLDivElement>) => {
    const element = scroller.current;
    if (element === null) return;
    if (event.ctrlKey || event.metaKey) {
      const rect = element.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const pending = wheelZoom.current;
      const base = pending?.pps ?? pps;
      const next = clampPps(base * Math.exp(-event.deltaY * 0.0025));
      zoomAnchor.current ??= { time: (element.scrollLeft + x - origin) / pps, x };
      if (pending !== null) {
        pending.pps = next;
        return;
      }
      wheelZoom.current = { pps: next };
      requestAnimationFrame(() => {
        const target = wheelZoom.current;
        wheelZoom.current = null;
        if (target !== null) view.setPps(target.pps);
      });
      return;
    }
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && !phone) element.scrollLeft += event.deltaY;
  };

  useEffect(() => {
    const element = scroller.current;
    if (element === null) return;
    const block = (event: globalThis.WheelEvent) => {
      if (event.ctrlKey || event.metaKey || (!phone && Math.abs(event.deltaY) > Math.abs(event.deltaX))) {
        event.preventDefault();
      }
    };
    element.addEventListener("wheel", block, { passive: false });
    return () => element.removeEventListener("wheel", block);
  }, [phone]);

  const scrub = (event: PointerEvent<HTMLDivElement>) => {
    if (phone || event.button !== 0) return;
    event.preventDefault();
    if (engine.state.get().playing) engine.pause();
    skimming.seek(Math.min(timeline.total, timeAtClientX(frame, event.clientX)));
    trackDrag(event, {
      move: (_dx, _dy, moved) => skimming.seek(Math.min(timeline.total, timeAtClientX(frame, moved.clientX))),
      end: () => undefined,
    });
  };

  const onSkim = (event: PointerEvent<HTMLDivElement>) => {
    if (phone || event.pointerType === "touch") return;
    const element = skimmer.current;
    if (element === null) return;
    const time = timeAtClientX(frame, event.clientX);
    if (event.buttons !== 0 || time > timeline.total || timeline.total === 0) {
      element.dataset.shown = "";
      if (event.buttons === 0) skimming.stop();
      return;
    }
    element.dataset.shown = "true";
    element.style.transform = `translateX(${origin + time * pps}px)`;
    if (skimmerLabel.current !== null) skimmerLabel.current.textContent = formatPosition(time);
    skimming.show(time);
  };

  const onLeave = () => {
    if (skimmer.current !== null) skimmer.current.dataset.shown = "";
    skimming.stop();
  };

  const contentStyle: CSSProperties = { width: Math.max(contentWidth, scroll.viewWidth), height: metrics.height };

  return (
    <div className={classes.timeline} data-layout={layout} data-reordering={squares || undefined}>
      <div
        ref={scroller}
        className={classes.scroller}
        onWheel={onWheel}
        onClick={() => editor.commands.select(NOTHING)}
      >
        <div
          ref={content}
          className={classes.content}
          style={contentStyle}
          onPointerMove={onSkim}
          onPointerLeave={onLeave}
          onDragOver={drop.onDragOver}
          onDragLeave={drop.onDragLeave}
          onDrop={drop.onDrop}
        >
          <div className={classes.rulerArea} onPointerDown={scrub}>
            <Ruler
              pps={pps}
              origin={origin}
              total={timeline.total}
              width={scroll.viewWidth}
              height={metrics.ruler}
              scrollLeft={scroll.scrollLeft}
              subscribe={scroll.subscribe}
            />
          </div>
          <TitleLane frame={frame} top={metrics.titleTop} height={metrics.titleHeight} stem={metrics.stem} />
          <ClipLane
            frame={frame}
            reorder={reorder}
            onLongPress={onLongPress}
            metrics={{ top: metrics.clipTop, strip: metrics.strip, sound: metrics.sound, square: metrics.square }}
            onAdd={onAdd}
          />
          {editor.document.clips.length > 0 && (
            <MusicLane frame={frame} top={metrics.musicTop} height={metrics.musicHeight} onAdd={onMusic} />
          )}
          {dropStyle !== undefined && <div className={classes.dropMarker} style={dropStyle} aria-hidden />}
          {!phone && (
            <>
              <div ref={skimmer} className={classes.skimmer} aria-hidden>
                <span ref={skimmerLabel} className={classes.skimmerLabel} />
              </div>
              <div ref={playhead} className={classes.playhead} onPointerDown={scrub} aria-hidden />
            </>
          )}
        </div>
      </div>
      {phone && <div className={classes.centerLine} aria-hidden />}
      {phone && (
        <button type="button" className={classes.phoneAdd} aria-label={t("movieEditor.addClips")} onClick={onAdd}>
          <IconPlus size={26} />
        </button>
      )}
    </div>
  );
}
