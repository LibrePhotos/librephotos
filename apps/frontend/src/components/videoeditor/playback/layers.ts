import type { MovieClip, MovieMediaMap, MovieVideoClip } from "@librephotos/api-client";
import type { Timeline } from "../document/timeline";
import type { Clock } from "./clock";
import { firstSource, type Plan, type PlannedLayer } from "./plan";
import { assignSlots } from "./pool";
import type { MediaUrls } from "./sources";

export type SourceStatus = "loading" | "ready" | "converting" | "missing" | "failed";
export type Source = { converted: boolean; status: SourceStatus; retry: number | null };
export type Slot<E> = { element: E; clipId: string | null; url: string | null };

export type LayerContext = Readonly<{
  urls: MediaUrls;
  clock: Clock;
  media: () => MovieMediaMap;
  timeline: () => Timeline;
  playing: () => boolean;
  clipById: (id: string | null) => MovieClip | undefined;
  sourceOf: (photoId: string) => Source;
  usable: (clip: MovieClip) => boolean;
  volume: (element: HTMLMediaElement, value: number) => void;
  lastSeen: Map<HTMLMediaElement, number>;
}>;

const PLAYING_DRIFT = 0.25;
const CLOCK_SYNC = 0.1;
const PRELOAD_TOLERANCE = 0.05;
const PAUSED_TOLERANCE = 0.001;
const MUSIC_DRIFT = 0.25;
const HAVE_CURRENT_DATA = 2;
const HAVE_FUTURE_DATA = 3;

export function seekable(element: HTMLMediaElement): boolean {
  const ranges = element.seekable;
  return ranges.length > 0 && ranges.end(ranges.length - 1) > 0;
}

export function volumeControllable(element: HTMLMediaElement): boolean {
  const before = element.volume;
  element.volume = 0.5;
  const controllable = Math.abs(element.volume - 0.5) < 0.01;
  element.volume = before;
  return controllable;
}

export function startMedia(element: HTMLMediaElement): void {
  if (!element.paused) return;
  const started = element.play();
  if (started !== undefined) started.catch(() => undefined);
}

function styleLayer(element: HTMLElement, visible: boolean, layer: PlannedLayer | undefined, fit: MovieClip["fit"]) {
  const style = element.style;
  style.position = "absolute";
  style.inset = "0";
  style.width = "100%";
  style.height = "100%";
  style.objectFit = fit === "fill" ? "cover" : "contain";
  style.visibility = visible ? "visible" : "hidden";
  style.opacity = String(layer?.opacity ?? 1);
  style.zIndex = String(layer === undefined ? 0 : layer.index + 1);
}

function assign<E>(slots: Slot<E>[], plan: Plan, kind: MovieClip["kind"], context: LayerContext) {
  const wanted = [
    ...plan.layers.filter(layer => layer.clip.kind === kind).map(layer => layer.clip),
    ...plan.upcoming.filter(clip => clip.kind === kind),
  ].filter(context.usable);
  const current = new Map<number, string>();
  slots.forEach((slot, index) => {
    if (slot.clipId !== null) current.set(index, slot.clipId);
  });
  const assigned = assignSlots(
    current,
    wanted.map(clip => clip.id),
    slots.length
  );
  return slots.map((slot, index) => {
    const clip = context.clipById(assigned.get(index) ?? null);
    slot.clipId = clip?.id ?? null;
    return { slot, clip, layer: plan.layers.find(layer => layer.clip.id === clip?.id) };
  });
}

function preroll(element: HTMLVideoElement, clip: MovieVideoClip, context: LayerContext) {
  element.pause();
  context.volume(element, 0);
  const target = firstSource(clip);
  if (!element.seeking && Math.abs(element.currentTime - target) > PRELOAD_TOLERANCE) element.currentTime = target;
}

function followClock(element: HTMLVideoElement, clip: MovieVideoClip, layer: PlannedLayer, context: LayerContext) {
  const seen = context.lastSeen.get(element);
  context.lastSeen.set(element, element.currentTime);
  if (seen === undefined || element.paused || element.currentTime === seen) return;
  const derived = (context.timeline().begins[layer.index] ?? 0) + (element.currentTime - clip.start) / clip.speed;
  const drift = Math.abs(element.currentTime - layer.source);
  if (Math.abs(derived - context.clock.time()) > CLOCK_SYNC && drift < PLAYING_DRIFT * 4) context.clock.set(derived);
}

function showVideo(
  element: HTMLVideoElement,
  clip: MovieVideoClip,
  layer: PlannedLayer,
  primary: boolean,
  context: LayerContext
): boolean {
  context.volume(element, clip.volume * layer.weight);
  if (!context.playing()) {
    element.pause();
    if (Math.abs(element.currentTime - layer.source) > PAUSED_TOLERANCE) element.currentTime = layer.source;
    return primary && (element.seeking || element.readyState < HAVE_CURRENT_DATA);
  }
  const drift = element.currentTime - layer.source;
  if (element.paused) {
    if (Math.abs(drift) > PRELOAD_TOLERANCE) element.currentTime = layer.source;
    startMedia(element);
  } else if (!primary && Math.abs(drift) > PLAYING_DRIFT) {
    element.currentTime = layer.source;
  }
  if (!primary) return false;
  if (element.seeking || element.readyState < HAVE_FUTURE_DATA) return true;
  followClock(element, clip, layer, context);
  return false;
}

export function renderVideos(
  slots: Slot<HTMLVideoElement>[],
  plan: Plan,
  primary: PlannedLayer | undefined,
  context: LayerContext
): boolean {
  let waiting = false;
  for (const { slot, clip, layer } of assign(slots, plan, "video", context)) {
    const element = slot.element;
    const entry = clip === undefined ? undefined : context.media()[clip.photo_id];
    if (clip === undefined || clip.kind !== "video" || entry === undefined) {
      styleLayer(element, false, undefined, "fit");
      element.pause();
      continue;
    }
    const source = context.sourceOf(clip.photo_id);
    const url = context.urls.video(entry, source.converted);
    if (slot.url !== url) {
      slot.url = url;
      element.src = url;
      context.lastSeen.delete(element);
    }
    element.playbackRate = clip.speed;
    element.defaultPlaybackRate = clip.speed;
    const converting = source.status === "converting";
    styleLayer(element, layer !== undefined && !converting && element.readyState >= HAVE_CURRENT_DATA, layer, clip.fit);
    if (layer === undefined || converting) preroll(element, clip, context);
    else if (showVideo(element, clip, layer, primary?.clip.id === clip.id, context)) waiting = true;
  }
  return waiting;
}

export function renderPictures(
  slots: Slot<HTMLImageElement>[],
  plan: Plan,
  primary: PlannedLayer | undefined,
  context: LayerContext
): boolean {
  let waiting = false;
  for (const { slot, clip, layer } of assign(slots, plan, "photo", context)) {
    const element = slot.element;
    const entry = clip === undefined ? undefined : context.media()[clip.photo_id];
    if (clip === undefined || entry === undefined) {
      styleLayer(element, false, undefined, "fit");
      continue;
    }
    const url = context.urls.picture(entry);
    if (slot.url !== url) {
      slot.url = url;
      element.src = url;
    }
    const loaded = element.complete && element.naturalWidth > 0;
    styleLayer(element, layer !== undefined && loaded, layer, clip.fit);
    if (layer !== undefined && primary?.clip.id === clip.id && !loaded) waiting = true;
  }
  return waiting;
}

export function renderMusic(slot: Slot<HTMLAudioElement>, url: string | null, plan: Plan, context: LayerContext): void {
  const element = slot.element;
  if (url === null || plan.music === null) {
    element.pause();
    return;
  }
  if (slot.url !== url) {
    slot.url = url;
    element.src = url;
  }
  context.volume(element, plan.music.gain);
  if (Number.isFinite(element.duration) && plan.music.time >= element.duration) {
    element.pause();
    return;
  }
  const drift = element.currentTime - plan.music.time;
  if (!context.playing()) {
    element.pause();
    if (Math.abs(drift) > PRELOAD_TOLERANCE) element.currentTime = plan.music.time;
    return;
  }
  if (element.paused || Math.abs(drift) > MUSIC_DRIFT) element.currentTime = plan.music.time;
  startMedia(element);
}
