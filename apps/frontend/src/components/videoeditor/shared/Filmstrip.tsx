import cx from "clsx";
import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { isAbort } from "../media/limit";
import type { VideoFile } from "../media/mediaReader";
import { drawTiles } from "./drawTiles";
import classes from "./Filmstrip.module.css";
import { filmstripLayout } from "./filmstripLayout";
import { retainSharedMediaReader, sharedMediaReader } from "./mediaReader";
import { pictureBitmap } from "./pictureBitmap";
import { sizeCanvas, useFrameScheduler } from "./useCanvas";

export type FilmstripSource =
  | Readonly<{ kind: "video"; video: VideoFile; aspect: number }>
  | Readonly<{ kind: "picture"; url: string; aspect: number }>;

export type FilmstripProps = Readonly<{
  source: FilmstripSource;
  from: number;
  to: number;
  width: number;
  height: number;
  visibleLeft?: number;
  visibleRight?: number;
  className?: string;
}>;

const sourceKey = (source: FilmstripSource) => (source.kind === "video" ? source.video.url : source.url);

const LOAD_DELAY_MS = 90;

export function Filmstrip({ source, from, to, width, height, visibleLeft, visibleRight, className }: FilmstripProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const frames = useRef(new Map<number, ImageBitmap>());
  const left = Math.max(0, Math.min(width, visibleLeft ?? 0));
  const right = Math.max(left, Math.min(width, visibleRight ?? width));
  const layout = useMemo(
    () => filmstripLayout({ from, to, width, height, aspect: source.aspect, visibleLeft: left, visibleRight: right }),
    [from, to, width, height, source.aspect, left, right]
  );
  const key = sourceKey(source);
  const latestSource = useRef(source);
  useEffect(() => {
    latestSource.current = source;
  });

  const draw = useFrameScheduler(() => {
    const element = canvas.current;
    if (element === null) return;
    const context = sizeCanvas(element, right - left, height);
    if (context !== null) drawTiles(context, layout.tiles, frames.current, left, height);
  });

  useEffect(() => retainSharedMediaReader(), []);

  useEffect(() => {
    frames.current = new Map();
  }, [key]);

  useEffect(() => {
    draw();
    const times = layout.tiles.map(tile => tile.time);
    if (times.length === 0 || times.every(time => (frames.current.get(time)?.width ?? 0) > 0)) return;
    const controller = new AbortController();
    const store = (time: number, frame: ImageBitmap) => {
      frames.current.set(time, frame);
      draw();
    };
    const current = latestSource.current;
    const pixelHeight = Math.round(height * Math.min(2, window.devicePixelRatio || 1));
    const load = () =>
      current.kind === "video"
        ? sharedMediaReader().filmstrip(
            {
              video: current.video,
              times,
              height: pixelHeight,
              visible: { from: times[0] ?? 0, to: times.at(-1) ?? 0 },
            },
            store,
            controller.signal
          )
        : pictureBitmap(current.url, pixelHeight).then(frame => {
            if (frame === null || controller.signal.aborted) return;
            for (const time of times) frames.current.set(time, frame);
            draw();
          });
    const timer = window.setTimeout(() => {
      load().catch((error: unknown) => {
        if (!isAbort(error)) frames.current.clear();
      });
    }, LOAD_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [layout, key, height, draw]);

  const position: CSSProperties = { left, width: right - left, height };
  return (
    <canvas ref={canvas} className={cx(classes.strip, className)} aria-hidden width={1} height={1} style={position} />
  );
}
