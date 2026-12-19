import { useEffect, useRef, useState } from "react";
import { imageUrl, type FileEntry } from "../ipc";
import { load } from "../lib/imageCache";
import {
  PROGRESS_STEP_MS,
  VIDEO_WATCH_START,
  VIDEO_WATCH_STEP_MS,
  setSlideshowProgress,
  tick,
  upcoming,
  watchVideo,
  type VideoWatch,
} from "./slideshowClock";
import { playConverted } from "./convertedVideo";
import { useStageSize } from "./Stage";
import { useVideoPlayback } from "./useVideoPlayback";
import "./Slideshow.css";

const FADE_MS = 150;
const FADE_SLACK_MS = 100;

type Slide = { id: number; file: FileEntry; url: string };

const sameFile = (a: FileEntry, b: FileEntry) => a.path === b.path && a.modifiedMs === b.modifiedMs;

const isNotAllowed = (error: unknown) => error instanceof DOMException && error.name === "NotAllowedError";

function SlideVideo({
  file,
  url,
  className,
  playing,
  seconds,
  showsProgress,
  onProgress,
  onEnded,
  onFailed,
}: {
  file: FileEntry;
  url: string;
  className: string;
  playing: boolean;
  seconds: number;
  showsProgress: boolean;
  onProgress(value: number): void;
  onEnded(): void;
  onFailed(): void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const failed = useRef(onFailed);
  failed.current = onFailed;
  const ended = useRef(onEnded);
  ended.current = onEnded;
  const watch = useRef<VideoWatch>(VIDEO_WATCH_START);
  const { playback, onError, onLoadedMetadata, onConversionFailed } = useVideoPlayback(file);
  const { state } = playback;
  const conversion = state === "converted" ? playback.conversion : null;
  const shown = state === "native" || state === "converted";

  useEffect(() => {
    if (!shown && state !== "looking") failed.current();
  }, [shown, state]);
  useEffect(() => {
    const video = ref.current;
    return conversion && video ? playConverted(video, conversion, onConversionFailed) : undefined;
  }, [conversion, onConversionFailed]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (!playing) {
      video.pause();
      return;
    }
    let cancelled = false;
    video
      .play()
      .catch((error: unknown) => {
        if (cancelled || !isNotAllowed(error)) throw error;
        video.muted = true;
        return video.play();
      })
      .catch(() => {
        if (!cancelled && !video.error) failed.current();
      });
    return () => {
      cancelled = true;
    };
  }, [playing, state]);

  useEffect(() => {
    if (!playing) return;
    watch.current = { ...watch.current, lastTime: -1, stillMs: 0 };
    const timer = window.setInterval(() => {
      const video = ref.current;
      if (!video) return;
      const step = watchVideo(watch.current, video.currentTime, VIDEO_WATCH_STEP_MS, seconds);
      watch.current = step.watch;
      if (step.verdict === "playing") return;
      window.clearInterval(timer);
      ended.current();
    }, VIDEO_WATCH_STEP_MS);
    return () => window.clearInterval(timer);
  }, [playing, seconds]);

  if (!shown) return null;
  return (
    <video
      key={state}
      ref={ref}
      className={className}
      src={conversion ? undefined : url}
      onLoadedMetadata={e => {
        if (!conversion) onLoadedMetadata(e.currentTarget);
      }}
      playsInline
      onTimeUpdate={e => {
        const v = e.currentTarget;
        if (playing && showsProgress && v.duration > 0 && Number.isFinite(v.duration)) {
          onProgress(v.currentTime / v.duration);
        }
      }}
      onEnded={onEnded}
      onError={conversion ? onConversionFailed : onError}
      onAbort={conversion ? undefined : onFailed}
    />
  );
}

export function Slideshow({
  files,
  index,
  paused,
  seconds,
  onAdvance,
  onStop,
}: {
  files: FileEntry[];
  index: number;
  paused: boolean;
  seconds: number;
  onAdvance(index: number): void;
  onStop(): void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { box } = useStageSize(rootRef);
  const [slides, setSlides] = useState<Slide[]>([]);
  const [due, setDue] = useState(0);
  const [unplayable, setUnplayable] = useState(0);
  const nextId = useRef(1);
  const elapsed = useRef({ id: 0, ms: 0 });
  const advanceRef = useRef(onAdvance);
  advanceRef.current = onAdvance;

  const current = files[index];
  const currentUrl = !current
    ? ""
    : current.kind === "video"
      ? imageUrl(current, "full")
      : box
        ? imageUrl(current, "screen", box.w, box.h)
        : "";

  useEffect(() => {
    if (!current || !currentUrl) return;
    let live = true;
    const show = () => {
      if (!live) return;
      setSlides(prev => {
        const last = prev[prev.length - 1];
        if (last && sameFile(last.file, current)) {
          return last.url === currentUrl ? prev : [...prev.slice(0, -1), { ...last, url: currentUrl }];
        }
        return [...prev.slice(-1), { id: nextId.current++, file: current, url: currentUrl }];
      });
    };
    if (current.kind === "video") show();
    else load(currentUrl).then(show, show);
    return () => {
      live = false;
    };
  }, [current, currentUrl]);

  const top = slides[slides.length - 1] ?? null;
  const leaving = slides.length > 1 ? slides[0] : null;
  const topId = top?.id ?? 0;

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setSlides(prev => prev.slice(-1)), FADE_MS + FADE_SLACK_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  useEffect(() => {
    setSlideshowProgress(0);
  }, [topId]);
  useEffect(() => () => setSlideshowProgress(0), []);

  const shown = top !== null && current !== undefined && sameFile(top.file, current);
  const timed = shown && (top.file.kind !== "video" || unplayable === topId);
  useEffect(() => {
    if (!timed || paused) return;
    if (elapsed.current.id !== topId) elapsed.current = { id: topId, ms: 0 };
    const timer = window.setInterval(() => {
      const step = tick(elapsed.current.ms, PROGRESS_STEP_MS, seconds);
      elapsed.current = { id: topId, ms: step.elapsedMs };
      setSlideshowProgress(step.progress);
      if (step.done) {
        window.clearInterval(timer);
        setDue(topId);
      }
    }, PROGRESS_STEP_MS);
    return () => window.clearInterval(timer);
  }, [timed, paused, topId, seconds]);

  useEffect(() => {
    if (!shown || due !== topId || paused || !box) return;
    let live = true;
    void (async () => {
      for (const i of upcoming(files.length, index)) {
        const f = files[i];
        if (!f) continue;
        if (f.kind !== "video") {
          const loaded = await load(imageUrl(f, "screen", box.w, box.h)).then(
            () => true,
            () => false,
          );
          if (!live) return;
          if (!loaded) continue;
        }
        advanceRef.current(i);
        return;
      }
    })();
    return () => {
      live = false;
    };
  }, [shown, due, topId, paused, box, files, index]);

  return (
    <div ref={rootRef} className="slideshow" onClick={onStop} role="presentation">
      {slides.map(s => {
        const isTop = s === top;
        const className = `slide${isTop ? (leaving ? " entering" : "") : " leaving"}`;
        return s.file.kind === "video" ? (
          <SlideVideo
            key={s.id}
            file={s.file}
            url={s.url}
            className={className}
            playing={isTop && !paused}
            seconds={seconds}
            showsProgress={unplayable !== s.id}
            onProgress={setSlideshowProgress}
            onEnded={() => setDue(s.id)}
            onFailed={() => {
              if (isTop) setUnplayable(s.id);
            }}
          />
        ) : (
          <img key={s.id} className={className} src={s.url} alt="" decoding="sync" draggable={false} />
        );
      })}
    </div>
  );
}
