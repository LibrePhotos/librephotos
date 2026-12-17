import { MOVIE_FPS } from "@librephotos/api-client";
import { createStore, type Store } from "./store";

export type TrimStatus = "loading" | "ready" | "converting" | "failed";

export type TrimPlayerState = Readonly<{
  playing: boolean;
  buffering: boolean;
  status: TrimStatus;
  duration: number | null;
}>;

export type TrimSource = Readonly<{ url: string; convertedUrl: string | null; startConverted: boolean }>;

export type TrimPlayer = Readonly<{
  attach: (container: HTMLElement) => void;
  load: (source: TrimSource) => void;
  setRange: (start: number, end: number) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seek: (time: number) => void;
  step: (frames: number) => void;
  setMuted: (muted: boolean) => void;
  time: Store<number>;
  state: Store<TrimPlayerState>;
  dispose: () => void;
}>;

export type TrimPlayerOptions = Readonly<{
  createVideo?: () => HTMLVideoElement;
  requestFrame?: (callback: () => void) => number;
  cancelFrame?: (handle: number) => void;
}>;

const END_TOLERANCE = 0.02;
const HAVE_FUTURE_DATA = 3;

const sameState = (a: TrimPlayerState, b: TrimPlayerState) =>
  a.playing === b.playing && a.buffering === b.buffering && a.status === b.status && a.duration === b.duration;

export function createTrimPlayer(options: TrimPlayerOptions = {}): TrimPlayer {
  const requestFrame = options.requestFrame ?? (callback => requestAnimationFrame(callback));
  const cancelFrame = options.cancelFrame ?? (handle => cancelAnimationFrame(handle));
  const video =
    options.createVideo?.() ??
    (() => {
      const element = document.createElement("video");
      element.setAttribute("playsinline", "");
      return element;
    })();
  video.preload = "auto";
  video.playsInline = true;
  video.style.width = "100%";
  video.style.height = "100%";
  video.style.objectFit = "contain";

  const time = createStore(0);
  const state = createStore<TrimPlayerState>(
    { playing: false, buffering: false, status: "loading", duration: null },
    sameState
  );
  let source: TrimSource | null = null;
  let converted = false;
  let range = { start: 0, end: Number.POSITIVE_INFINITY };
  let playing = false;
  let frame: number | null = null;

  const duration = () => (Number.isFinite(video.duration) ? video.duration : null);
  const publish = (patch: Partial<TrimPlayerState> = {}) =>
    state.set({
      ...state.get(),
      playing,
      buffering: playing && (video.seeking || video.readyState < HAVE_FUTURE_DATA),
      duration: duration(),
      ...patch,
    });
  const end = () => Math.min(range.end, duration() ?? range.end);

  const stopLoop = () => {
    if (frame !== null) cancelFrame(frame);
    frame = null;
  };

  const pause = () => {
    playing = false;
    stopLoop();
    video.pause();
    time.set(video.currentTime);
    publish();
  };

  const tick = () => {
    frame = null;
    if (!playing) return;
    if (video.currentTime >= end() - END_TOLERANCE || video.ended) {
      pause();
      video.currentTime = end();
      time.set(end());
      return;
    }
    time.set(video.currentTime);
    publish();
    frame = requestFrame(tick);
  };

  const seek = (to: number) => {
    const limit = duration() ?? Number.POSITIVE_INFINITY;
    const at = Math.min(Math.max(0, Number.isFinite(to) ? to : 0), limit);
    video.currentTime = at;
    time.set(at);
    publish();
  };

  const play = () => {
    if (playing || source === null || state.get().status === "failed") return;
    const at = video.currentTime;
    if (at < range.start || at >= end() - END_TOLERANCE) seek(range.start);
    playing = true;
    const started = video.play();
    if (started !== undefined) started.catch(() => pause());
    frame = requestFrame(tick);
    publish();
  };

  const assign = () => {
    if (source === null) return;
    video.src = converted && source.convertedUrl !== null ? source.convertedUrl : source.url;
    video.currentTime = range.start;
    publish({ status: "loading" });
  };

  const onError = () => {
    if (!converted && source?.convertedUrl) {
      converted = true;
      assign();
      return;
    }
    pause();
    publish({ status: "failed" });
  };
  const onMetadata = () => {
    const canSeek = video.seekable.length > 0 && video.seekable.end(video.seekable.length - 1) > 0;
    publish({ status: converted && !canSeek ? "converting" : "ready" });
  };
  const onChange = () => publish();
  video.addEventListener("error", onError);
  video.addEventListener("loadedmetadata", onMetadata);
  for (const type of ["waiting", "playing", "seeked", "canplay"]) video.addEventListener(type, onChange);

  return {
    attach: container => container.append(video),
    load: next => {
      source = next;
      converted = next.startConverted && next.convertedUrl !== null;
      pause();
      assign();
    },
    setRange: (start, stop) => {
      range = { start: Math.max(0, start), end: Math.max(start, stop) };
      if (!playing && (video.currentTime < range.start || video.currentTime > end())) seek(range.start);
    },
    play,
    pause,
    toggle: () => (playing ? pause() : play()),
    seek,
    step: frames => {
      pause();
      seek((Math.round(video.currentTime * MOVIE_FPS) + Math.trunc(frames)) / MOVIE_FPS);
    },
    setMuted: muted => {
      video.muted = muted;
    },
    time,
    state,
    dispose: () => {
      stopLoop();
      video.removeEventListener("error", onError);
      video.removeEventListener("loadedmetadata", onMetadata);
      for (const type of ["waiting", "playing", "seeked", "canplay"]) video.removeEventListener(type, onChange);
      video.pause();
      video.removeAttribute("src");
      video.load();
      video.remove();
    },
  };
}
