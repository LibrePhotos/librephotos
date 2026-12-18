import {
  MOVIE_MAX_CLIPS,
  MOVIE_MAX_SECONDS,
  MOVIE_MAX_TITLES,
  MOVIE_SPEEDS,
  type MovieAspect,
  type MovieClip,
  type MovieDocument,
  type MovieFit,
  type MovieMedia,
  type MovieMusic,
  type MovieSpeed,
  type MovieTitle,
} from "@librephotos/api-client";
import { newId } from "./ids";
import { buildTimeline, clipIndexAt, clipLength, MIN_VIDEO_SECONDS } from "./timeline";

const PHOTO_SECONDS = { min: 0.5, max: 30, initial: 3 } as const;
const TITLE_SECONDS = { min: 0.5, max: 30, initial: 3 } as const;
const MAX_DISSOLVE = 2;
const MAX_VOLUME = 2;
const MAX_TITLE_LENGTH = 200;

type TitleStyle = Pick<MovieTitle, "size" | "position">;
const DEFAULT_TITLE_STYLE: TitleStyle = { size: "medium", position: "center" };

export type NewClip = Readonly<{ photoId: string; media: MovieMedia }>;

const GAP = MIN_VIDEO_SECONDS + 0.001;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const round = (value: number) => Math.round(value * 1000) / 1000;
const finite = (value: number, fallback: number) => (Number.isFinite(value) ? value : fallback);

export function emptyDocument(aspect: MovieAspect = "16:9"): MovieDocument {
  return { version: 1, aspect, clips: [], titles: [], music: null };
}

function clipKindOf(media: MovieMedia): MovieClip["kind"] {
  return media.type === "video" ? "video" : "photo";
}

function takenIds(document: MovieDocument): Set<string> {
  return new Set([...document.clips.map(clip => clip.id), ...document.titles.map(title => title.id)]);
}

function clipFor(entry: NewClip, id: string): MovieClip {
  const { media } = entry;
  if (clipKindOf(media) === "photo" || media.duration === null || media.duration < GAP) {
    return { id, photo_id: entry.photoId, kind: "photo", duration: PHOTO_SECONDS.initial, fit: "fit", dissolve: 0 };
  }
  const length = media.duration;
  let start = clamp(media.trim_start ?? 0, 0, length - GAP);
  let end = clamp(media.trim_end ?? length, start + GAP, length);
  if (end - start < GAP) {
    start = 0;
    end = length;
  }
  return { id, photo_id: entry.photoId, kind: "video", start, end, speed: 1, volume: 1, fit: "fit", dissolve: 0 };
}

function remainingSeconds(document: MovieDocument): number {
  return MOVIE_MAX_SECONDS - buildTimeline(document).total;
}

export function insertClips(
  document: MovieDocument,
  index: number,
  entries: readonly NewClip[]
): Readonly<{ document: MovieDocument; ids: string[] }> {
  const taken = takenIds(document);
  const added: MovieClip[] = [];
  let room = remainingSeconds(document);
  for (const entry of entries) {
    if (document.clips.length + added.length >= MOVIE_MAX_CLIPS) break;
    const clip = clipFor(entry, newId("c", taken));
    const length = clipLength(clip);
    if (length > room) break;
    room -= length;
    taken.add(clip.id);
    added.push(clip);
  }
  if (added.length === 0) return { document, ids: [] };
  const at = clamp(Math.round(index), 0, document.clips.length);
  const clips = [...document.clips.slice(0, at), ...added, ...document.clips.slice(at)];
  return { document: { ...document, clips }, ids: added.map(clip => clip.id) };
}

export function appendClips(document: MovieDocument, entries: readonly NewClip[]) {
  return insertClips(document, document.clips.length, entries);
}

export function moveClip(document: MovieDocument, clipId: string, toIndex: number): MovieDocument {
  const from = document.clips.findIndex(clip => clip.id === clipId);
  const clip = document.clips[from];
  if (clip === undefined) return document;
  const rest = document.clips.filter(other => other.id !== clipId);
  const at = clamp(Math.round(toIndex), 0, rest.length);
  if (at === from) return document;
  return { ...document, clips: [...rest.slice(0, at), clip, ...rest.slice(at)] };
}

export function removeClips(document: MovieDocument, clipIds: readonly string[]): MovieDocument {
  const gone = new Set(clipIds);
  if (!document.clips.some(clip => gone.has(clip.id))) return document;
  return {
    ...document,
    clips: document.clips.filter(clip => !gone.has(clip.id)),
    titles: document.titles.filter(title => !gone.has(title.clip_id)),
  };
}

function updateClip(document: MovieDocument, clipId: string, change: (clip: MovieClip) => MovieClip): MovieDocument {
  const index = document.clips.findIndex(clip => clip.id === clipId);
  const clip = document.clips[index];
  if (clip === undefined) return document;
  const changed = change(clip);
  if (changed === clip) return document;
  const clips = document.clips.map(other => (other.id === clipId ? changed : other));
  const next = { ...document, clips };
  return buildTimeline(next).total > MOVIE_MAX_SECONDS ? document : next;
}

function shiftTitles(document: MovieDocument, clipId: string, by: number): MovieDocument {
  if (by === 0) return document;
  return {
    ...document,
    titles: document.titles.map(title =>
      title.clip_id === clipId ? { ...title, offset: round(Math.max(0, title.offset - by)) } : title
    ),
  };
}

export type Edge = "start" | "end";

export function trimEdge(
  document: MovieDocument,
  clipId: string,
  edge: Edge,
  timelineDelta: number,
  sourceDuration: number | null
): MovieDocument {
  const clip = document.clips.find(other => other.id === clipId);
  if (clip === undefined) return document;
  const delta = finite(timelineDelta, 0);
  if (clip.kind === "photo") {
    const wanted = edge === "end" ? clip.duration + delta : clip.duration - delta;
    const duration = round(clamp(wanted, PHOTO_SECONDS.min, PHOTO_SECONDS.max));
    const applied = clip.duration - duration;
    const trimmed = updateClip(document, clipId, () => ({ ...clip, duration }));
    return edge === "start" && trimmed !== document ? shiftTitles(trimmed, clipId, applied) : trimmed;
  }
  const limit = sourceDuration ?? Number.POSITIVE_INFINITY;
  if (edge === "start") {
    const start = round(clamp(clip.start + delta * clip.speed, 0, clip.end - GAP));
    if (start === clip.start) return document;
    const trimmed = updateClip(document, clipId, () => ({ ...clip, start }));
    return trimmed === document ? document : shiftTitles(trimmed, clipId, (start - clip.start) / clip.speed);
  }
  const end = round(clamp(clip.end + delta * clip.speed, clip.start + GAP, Math.max(limit, clip.start + GAP)));
  return end === clip.end ? document : updateClip(document, clipId, () => ({ ...clip, end }));
}

export function setVideoRange(
  document: MovieDocument,
  clipId: string,
  start: number,
  end: number,
  sourceDuration: number | null
): MovieDocument {
  return updateClip(document, clipId, clip => {
    if (clip.kind !== "video") return clip;
    const limit = sourceDuration ?? Number.POSITIVE_INFINITY;
    const from = round(clamp(finite(start, clip.start), 0, Math.max(0, limit - GAP)));
    const to = round(clamp(finite(end, clip.end), from + GAP, Math.max(limit, from + GAP)));
    return from === clip.start && to === clip.end ? clip : { ...clip, start: from, end: to };
  });
}

export function splitAt(
  document: MovieDocument,
  time: number
): Readonly<{ document: MovieDocument; id: string | null }> {
  const timeline = buildTimeline(document);
  const index = clipIndexAt(timeline, time);
  const clip = document.clips[index];
  if (clip === undefined) return { document, id: null };
  const local = time - (timeline.begins[index] ?? 0);
  const id = newId("c", takenIds(document));
  let first: MovieClip;
  let second: MovieClip;
  if (clip.kind === "video") {
    const cut = round(clip.start + local * clip.speed);
    if (cut - clip.start < MIN_VIDEO_SECONDS || clip.end - cut < MIN_VIDEO_SECONDS) return { document, id: null };
    first = { ...clip, end: cut, dissolve: 0 };
    second = { ...clip, id, start: cut };
  } else {
    const head = round(local);
    if (head < PHOTO_SECONDS.min || clip.duration - head < PHOTO_SECONDS.min) return { document, id: null };
    first = { ...clip, duration: head, dissolve: 0 };
    second = { ...clip, id, duration: round(clip.duration - head) };
  }
  const clips = [...document.clips.slice(0, index), first, second, ...document.clips.slice(index + 1)];
  const titles = document.titles.map(title =>
    title.clip_id === clip.id && title.offset >= local
      ? { ...title, clip_id: id, offset: round(title.offset - local) }
      : title
  );
  return { document: { ...document, clips, titles }, id };
}

export function setSpeed(document: MovieDocument, clipId: string, speed: MovieSpeed): MovieDocument {
  if (!MOVIE_SPEEDS.includes(speed)) return document;
  return updateClip(document, clipId, clip =>
    clip.kind === "video" && clip.speed !== speed ? { ...clip, speed } : clip
  );
}

export function setVolume(document: MovieDocument, clipId: string, volume: number): MovieDocument {
  const value = round(clamp(finite(volume, 1), 0, MAX_VOLUME));
  return updateClip(document, clipId, clip =>
    clip.kind === "video" && clip.volume !== value ? { ...clip, volume: value } : clip
  );
}

export function setFit(document: MovieDocument, clipId: string, fit: MovieFit): MovieDocument {
  return updateClip(document, clipId, clip => (clip.fit === fit ? clip : { ...clip, fit }));
}

export function setPhotoDuration(document: MovieDocument, clipId: string, duration: number): MovieDocument {
  const value = round(clamp(finite(duration, PHOTO_SECONDS.initial), PHOTO_SECONDS.min, PHOTO_SECONDS.max));
  return updateClip(document, clipId, clip =>
    clip.kind === "photo" && clip.duration !== value ? { ...clip, duration: value } : clip
  );
}

export function setDissolve(document: MovieDocument, clipId: string, seconds: number): MovieDocument {
  const value = round(clamp(finite(seconds, 0), 0, MAX_DISSOLVE));
  return updateClip(document, clipId, clip => (clip.dissolve === value ? clip : { ...clip, dissolve: value }));
}

export function setAspect(document: MovieDocument, aspect: MovieAspect): MovieDocument {
  return document.aspect === aspect ? document : { ...document, aspect };
}

function cleanText(text: string): string | null {
  const trimmed = text.trim().slice(0, MAX_TITLE_LENGTH);
  return trimmed.length > 0 ? trimmed : null;
}

export type NewTitle = Readonly<{
  text: string;
  at: number;
  duration?: number;
  size?: MovieTitle["size"];
  position?: MovieTitle["position"];
}>;

function placement(document: MovieDocument, at: number): Readonly<{ clipId: string; offset: number }> | null {
  const timeline = buildTimeline(document);
  const index = clipIndexAt(timeline, clamp(finite(at, 0), 0, timeline.total));
  const clip = document.clips[index];
  if (clip === undefined) return null;
  const local = clamp(at - (timeline.begins[index] ?? 0), 0, timeline.lengths[index] ?? 0);
  return { clipId: clip.id, offset: round(Math.min(local, MOVIE_MAX_SECONDS)) };
}

const FREE_POSITION_ORDER: readonly MovieTitle["position"][] = ["center", "bottom", "top"];

function freePosition(document: MovieDocument, start: number, end: number): MovieTitle["position"] {
  const spans = buildTimeline(document).titles;
  const taken = new Set(
    document.titles
      .filter(other => {
        const span = spans.find(candidate => candidate.titleId === other.id);
        return span !== undefined && span.start < end && start < span.end;
      })
      .map(other => other.position)
  );
  return FREE_POSITION_ORDER.find(position => !taken.has(position)) ?? DEFAULT_TITLE_STYLE.position;
}

export function addTitle(
  document: MovieDocument,
  title: NewTitle
): Readonly<{ document: MovieDocument; id: string | null }> {
  const text = cleanText(title.text);
  const place = placement(document, title.at);
  if (text === null || place === null || document.titles.length >= MOVIE_MAX_TITLES) return { document, id: null };
  const id = newId("t", takenIds(document));
  const duration = round(
    clamp(finite(title.duration ?? TITLE_SECONDS.initial, TITLE_SECONDS.initial), TITLE_SECONDS.min, TITLE_SECONDS.max)
  );
  const start = clamp(finite(title.at, 0), 0, buildTimeline(document).total);
  const added: MovieTitle = {
    id,
    clip_id: place.clipId,
    offset: place.offset,
    duration,
    text,
    size: title.size ?? DEFAULT_TITLE_STYLE.size,
    position: title.position ?? freePosition(document, start, start + duration),
  };
  return { document: { ...document, titles: [...document.titles, added] }, id };
}

function updateTitle(
  document: MovieDocument,
  titleId: string,
  change: (title: MovieTitle) => MovieTitle
): MovieDocument {
  const title = document.titles.find(other => other.id === titleId);
  if (title === undefined) return document;
  const changed = change(title);
  if (changed === title) return document;
  return { ...document, titles: document.titles.map(other => (other.id === titleId ? changed : other)) };
}

export type TitlePatch = Partial<Pick<MovieTitle, "text" | "size" | "position">>;

export function editTitle(document: MovieDocument, titleId: string, patch: TitlePatch): MovieDocument {
  return updateTitle(document, titleId, title => {
    const text = patch.text === undefined ? title.text : cleanText(patch.text);
    if (text === null) return title;
    const next = { ...title, text, size: patch.size ?? title.size, position: patch.position ?? title.position };
    return next.text === title.text && next.size === title.size && next.position === title.position ? title : next;
  });
}

export function moveTitle(document: MovieDocument, titleId: string, start: number): MovieDocument {
  const place = placement(document, start);
  if (place === null) return document;
  return updateTitle(document, titleId, title =>
    title.clip_id === place.clipId && title.offset === place.offset
      ? title
      : { ...title, clip_id: place.clipId, offset: place.offset }
  );
}

export function trimTitle(document: MovieDocument, titleId: string, edge: Edge, delta: number): MovieDocument {
  return updateTitle(document, titleId, title => {
    const by = finite(delta, 0);
    if (edge === "end") {
      const duration = round(clamp(title.duration + by, TITLE_SECONDS.min, TITLE_SECONDS.max));
      return duration === title.duration ? title : { ...title, duration };
    }
    const end = title.offset + title.duration;
    const offset = round(clamp(title.offset + by, Math.max(0, end - TITLE_SECONDS.max), end - TITLE_SECONDS.min));
    return offset === title.offset ? title : { ...title, offset, duration: round(end - offset) };
  });
}

export function removeTitle(document: MovieDocument, titleId: string): MovieDocument {
  return document.titles.some(title => title.id === titleId)
    ? { ...document, titles: document.titles.filter(title => title.id !== titleId) }
    : document;
}

const DEFAULT_MUSIC: MovieMusic = { volume: 0.6, start: 0, fade_out: true };

export function setMusic(document: MovieDocument, music: Partial<MovieMusic> | null): MovieDocument {
  if (music === null) return document.music === null ? document : { ...document, music: null };
  const base = document.music ?? DEFAULT_MUSIC;
  const next: MovieMusic = {
    volume: round(clamp(finite(music.volume ?? base.volume, base.volume), 0, MAX_VOLUME)),
    start: round(clamp(finite(music.start ?? base.start, 0), 0, MOVIE_MAX_SECONDS)),
    fade_out: music.fade_out ?? base.fade_out,
  };
  const same =
    document.music !== null &&
    next.volume === document.music.volume &&
    next.start === document.music.start &&
    next.fade_out === document.music.fade_out;
  return same ? document : { ...document, music: next };
}
