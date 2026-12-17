import { MOVIE_FPS, type MovieClip, type MovieDocument, type MovieMediaMap } from "@librephotos/api-client";
import { buildTimeline, type Timeline } from "../document/timeline";
import { createMixer, createWebAudioRouter, type AudioMode, type AudioRouter } from "./audioRouter";
import { createClock } from "./clock";
import { createHoldLayer } from "./hold";
import {
  renderMusic,
  renderPictures,
  renderVideos,
  seekable,
  volumeControllable,
  type LayerContext,
  type Slot,
  type Source,
  type SourceStatus,
} from "./layers";
import { planAt } from "./plan";
import { movieMediaUrls, type MediaUrls } from "./sources";
import { createStore, type Store } from "./store";

export type { SourceStatus };
export type { AudioMode };

export type EngineState = Readonly<{
  playing: boolean;
  buffering: boolean;
  ended: boolean;
  sources: Readonly<Record<string, SourceStatus>>;
  audio: AudioMode;
}>;

export type EngineInput = Readonly<{
  document: MovieDocument;
  media: MovieMediaMap;
  musicUrl: string | null;
}>;

export type MovieEngine = Readonly<{
  attach: (container: HTMLElement) => void;
  detach: () => void;
  load: (input: EngineInput) => void;
  play: () => void;
  pause: () => void;
  toggle: () => void;
  seek: (time: number, solo?: string) => void;
  step: (frames: number) => void;
  setMuted: (muted: boolean) => void;
  time: Store<number>;
  state: Store<EngineState>;
  timeline: () => Timeline;
  dispose: () => void;
}>;

export type EngineOptions = Readonly<{
  urls?: MediaUrls;
  now?: () => number;
  requestFrame?: (callback: () => void) => number;
  cancelFrame?: (handle: number) => void;
  createVideo?: () => HTMLVideoElement;
  createImage?: () => HTMLImageElement;
  createAudio?: () => HTMLAudioElement;
  createCanvas?: () => HTMLCanvasElement;
  createAudioRouter?: () => AudioRouter | null;
  setTimer?: (callback: () => void, ms: number) => number;
  clearTimer?: (handle: number) => void;
  canConvert?: boolean;
  videoSlots?: number;
  imageSlots?: number;
}>;

const CONVERSION_RETRY_MS = 5000;

const sameState = (a: EngineState, b: EngineState) =>
  a.playing === b.playing &&
  a.buffering === b.buffering &&
  a.ended === b.ended &&
  a.audio === b.audio &&
  Object.keys(a.sources).length === Object.keys(b.sources).length &&
  Object.entries(a.sources).every(([key, value]) => b.sources[key] === value);

function defaultVideo(): HTMLVideoElement {
  const video = document.createElement("video");
  video.setAttribute("playsinline", "");
  return video;
}

function slotsOf<E>(count: number, make: () => E): Slot<E>[] {
  return Array.from({ length: count }, () => ({ element: make(), clipId: null, url: null }));
}

function elementsOf(options: EngineOptions) {
  const videos = slotsOf(options.videoSlots ?? 3, options.createVideo ?? defaultVideo);
  for (const slot of videos) {
    slot.element.preload = "auto";
    slot.element.playsInline = true;
  }
  const images = slotsOf(options.imageSlots ?? 3, options.createImage ?? (() => document.createElement("img")));
  const [music] = slotsOf(1, options.createAudio ?? (() => document.createElement("audio")));
  if (music === undefined) throw new Error("no_audio");
  music.element.preload = "auto";
  const hold = createHoldLayer((options.createCanvas ?? (() => document.createElement("canvas")))());
  return { videos, images, music, hold };
}

const EMPTY: MovieDocument = { version: 1, aspect: "16:9", clips: [], titles: [], music: null };

export function createMovieEngine(options: EngineOptions = {}): MovieEngine {
  const urls = options.urls ?? movieMediaUrls;
  const requestFrame = options.requestFrame ?? (callback => requestAnimationFrame(callback));
  const cancelFrame = options.cancelFrame ?? (handle => cancelAnimationFrame(handle));
  const setTimer = options.setTimer ?? ((callback, ms) => window.setTimeout(callback, ms));
  const clearTimer = options.clearTimer ?? (handle => window.clearTimeout(handle));
  const canConvert = options.canConvert ?? true;

  const clock = createClock(options.now ?? (() => performance.now()));
  const time = createStore(0);
  const state = createStore<EngineState>(
    { playing: false, buffering: false, ended: false, sources: {}, audio: "elements" },
    sameState
  );

  let movie = EMPTY;
  let media: MovieMediaMap = {};
  let timeline: Timeline = buildTimeline(movie);
  let musicUrl: string | null = null;
  let playing = false;
  let ended = false;
  let buffering = false;
  let frame: number | null = null;
  let disposed = false;
  let solo: string | null = null;
  const sources = new Map<string, Source>();

  const { videos, images, music, hold } = elementsOf(options);
  const layerElements = () => [...videos, ...images].map(slot => slot.element);
  const mixer = createMixer(options.createAudioRouter ?? createWebAudioRouter, volumeControllable(music.element));

  const sourceOf = (photoId: string): Source => {
    let source = sources.get(photoId);
    if (source === undefined) {
      const entry = media[photoId];
      source = {
        converted: canConvert && entry !== undefined && urls.startsConverted(entry),
        status: entry === undefined || !entry.available ? "missing" : "loading",
        retry: null,
      };
      sources.set(photoId, source);
    }
    return source;
  };

  const usable = (clip: MovieClip) => {
    const status = sourceOf(clip.photo_id).status;
    return status !== "missing" && status !== "failed";
  };

  const loud = () =>
    (movie.music?.volume ?? 0) > 1 || movie.clips.some(clip => clip.kind === "video" && clip.volume > 1);

  const publish = () => {
    const statuses: Record<string, SourceStatus> = {};
    for (const clip of movie.clips) statuses[clip.photo_id] = sourceOf(clip.photo_id).status;
    state.set({ playing, buffering, ended, sources: statuses, audio: mixer.mode(loud()) });
  };

  const setStatus = (photoId: string, status: SourceStatus) => {
    const source = sourceOf(photoId);
    if (source.status === status) return;
    source.status = status;
    publish();
  };

  const clipById = (id: string | null) => (id === null ? undefined : movie.clips.find(clip => clip.id === id));

  const context: LayerContext = {
    urls,
    clock,
    media: () => media,
    timeline: () => timeline,
    playing: () => playing,
    clipById,
    sourceOf,
    usable,
    volume: mixer.volume,
    lastSeen: new Map(),
  };

  const render = (at: number) => {
    if (!playing) hold.capture(layerElements());
    const plan = planAt(movie, timeline, at, solo);
    const top = plan.layers.at(-1);
    const primary = top !== undefined && usable(top.clip) ? top : undefined;
    const videoWaiting = renderVideos(videos, plan, primary, context);
    const pictureWaiting = renderPictures(images, plan, primary, context);
    renderMusic(music, musicUrl, plan, context);
    const waiting = videoWaiting || pictureWaiting;
    hold.show(waiting);
    if (playing) clock.hold(waiting);
    if (waiting !== buffering) {
      buffering = waiting;
      publish();
    }
  };

  const stopLoop = () => {
    if (frame !== null) cancelFrame(frame);
    frame = null;
  };

  const halt = () => {
    playing = false;
    clock.hold(false);
    clock.stop();
    stopLoop();
    for (const slot of videos) slot.element.pause();
    music.element.pause();
  };

  const tick = () => {
    frame = null;
    if (!playing || disposed) return;
    const at = clock.time();
    if (at >= timeline.total) {
      halt();
      ended = true;
      clock.set(timeline.total);
      render(timeline.total);
      time.set(timeline.total);
      publish();
      return;
    }
    render(at);
    time.set(Math.min(clock.time(), timeline.total));
    frame = requestFrame(tick);
  };

  const redraw = () => {
    if (disposed) return;
    if (!playing) render(clock.time());
    else if (frame === null) frame = requestFrame(tick);
  };

  const onVideoEvent = (slot: Slot<HTMLVideoElement>) => (event: Event) => {
    const clip = clipById(slot.clipId);
    if (clip === undefined) return;
    const source = sourceOf(clip.photo_id);
    if (event.type === "error") {
      const retry = !source.converted && canConvert && slot.url !== null;
      source.converted = source.converted || retry;
      if (retry) slot.url = null;
      setStatus(clip.photo_id, retry ? "loading" : "failed");
    } else if (event.type === "loadedmetadata") {
      const waits = source.converted && !seekable(slot.element);
      setStatus(clip.photo_id, waits ? "converting" : "ready");
      if (waits && source.retry === null) {
        source.retry = setTimer(() => {
          source.retry = null;
          slot.url = null;
          redraw();
        }, CONVERSION_RETRY_MS);
      }
    }
    redraw();
  };

  const listeners: Array<() => void> = [];
  const listen = (target: EventTarget, types: readonly string[], handler: (event: Event) => void) => {
    for (const type of types) {
      target.addEventListener(type, handler);
      listeners.push(() => target.removeEventListener(type, handler));
    }
  };
  const videoEvents = ["error", "loadedmetadata", "loadeddata", "canplay", "seeked", "waiting", "playing"];
  for (const slot of videos) listen(slot.element, videoEvents, onVideoEvent(slot));
  for (const slot of images) {
    listen(slot.element, ["load", "error"], event => {
      const clip = clipById(slot.clipId);
      if (clip !== undefined) setStatus(clip.photo_id, event.type === "error" ? "failed" : "ready");
      redraw();
    });
  }
  listen(music.element, ["loadedmetadata", "seeked"], redraw);

  const pause = () => {
    if (!playing) return;
    halt();
    const at = clock.time();
    render(at);
    time.set(at);
    publish();
  };

  const play = () => {
    if (playing || disposed || timeline.total <= 0) return;
    if (ended || clock.time() >= timeline.total) clock.set(0);
    ended = false;
    solo = null;
    hold.clear();
    mixer.prepare(loud());
    playing = true;
    clock.start();
    render(clock.time());
    time.set(clock.time());
    frame = requestFrame(tick);
    publish();
  };

  const seek = (to: number, alone?: string) => {
    const at = Math.min(Math.max(0, Number.isFinite(to) ? to : 0), timeline.total);
    ended = false;
    solo = alone ?? null;
    clock.set(at);
    context.lastSeen.clear();
    render(at);
    time.set(at);
    publish();
  };

  const load = (input: EngineInput) => {
    const mediaChanged = input.media !== media;
    movie = input.document;
    media = input.media;
    musicUrl = input.musicUrl;
    timeline = buildTimeline(movie);
    if (mediaChanged) {
      for (const [photoId, source] of sources) {
        const entry = media[photoId];
        if (entry === undefined || !entry.available) source.status = "missing";
        else if (source.status === "missing") source.status = "loading";
      }
    }
    if (clock.time() > timeline.total) seek(timeline.total);
    else redraw();
    publish();
  };

  const dispose = () => {
    disposed = true;
    stopLoop();
    for (const remove of listeners) remove();
    for (const source of sources.values()) if (source.retry !== null) clearTimer(source.retry);
    for (const slot of [...videos, music]) {
      slot.element.pause();
      slot.element.removeAttribute("src");
      slot.element.load();
    }
    for (const slot of [...videos, ...images]) slot.element.remove();
    hold.element.remove();
    mixer.close();
  };

  return {
    attach: target => {
      target.append(hold.element, ...layerElements());
      redraw();
    },
    detach: () => {
      for (const element of [hold.element, ...layerElements()]) element.remove();
    },
    load,
    play,
    pause,
    toggle: () => (playing ? pause() : play()),
    seek,
    step: frames => {
      pause();
      seek((Math.round(clock.time() * MOVIE_FPS) + Math.trunc(frames)) / MOVIE_FPS);
    },
    setMuted: value => {
      mixer.setMuted(value);
      if (!disposed) render(clock.time());
    },
    time,
    state,
    timeline: () => timeline,
    dispose,
  };
}
