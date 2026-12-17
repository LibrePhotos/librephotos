import { MOVIE_FPS, type MovieClip, type MovieDocument } from "@librephotos/api-client";

export type TitleSpan = Readonly<{ titleId: string; start: number; end: number }>;

export type Timeline = Readonly<{
  lengths: readonly number[];
  mixes: readonly number[];
  begins: readonly number[];
  total: number;
  titles: readonly TitleSpan[];
}>;

export type Layer = Readonly<{ index: number; local: number; opacity: number; weight: number }>;

export const MIN_VIDEO_SECONDS = 0.1;

export function clipLength(clip: MovieClip): number {
  return clip.kind === "video" ? (clip.end - clip.start) / clip.speed : clip.duration;
}

export function frameAt(seconds: number): number {
  return Math.floor(seconds * MOVIE_FPS + 0.5);
}

export function sampleAt(seconds: number, sampleRate: number): number {
  return Math.floor(seconds * sampleRate + 0.5);
}

export function mixesOf(lengths: readonly number[], dissolves: readonly number[]): number[] {
  return lengths.map((length, index) => {
    const next = lengths[index + 1];
    return next === undefined ? 0 : Math.min(dissolves[index] ?? 0, length / 2, next / 2);
  });
}

export function buildTimeline(document: MovieDocument): Timeline {
  const lengths = document.clips.map(clipLength);
  const mixes = mixesOf(
    lengths,
    document.clips.map(clip => clip.dissolve)
  );
  const begins: number[] = [];
  let position = 0;
  lengths.forEach((length, index) => {
    begins.push(position);
    position += length - (mixes[index] ?? 0);
  });
  const lastBegin = begins.at(-1);
  const lastLength = lengths.at(-1);
  const total = lastBegin === undefined || lastLength === undefined ? 0 : lastBegin + lastLength;
  const beginOf = new Map(document.clips.map((clip, index) => [clip.id, begins[index] ?? 0]));
  const titles: TitleSpan[] = [];
  for (const title of document.titles) {
    const begin = beginOf.get(title.clip_id);
    if (begin === undefined) continue;
    const start = begin + title.offset;
    if (start >= total) continue;
    titles.push({ titleId: title.id, start, end: Math.min(start + title.duration, total) });
  }
  return { lengths, mixes, begins, total, titles };
}

export function clipEnd(timeline: Timeline, index: number): number {
  return (timeline.begins[index] ?? 0) + (timeline.lengths[index] ?? 0);
}

export function clipIndexAt(timeline: Timeline, time: number): number {
  const count = timeline.begins.length;
  if (count === 0) return -1;
  if (time >= timeline.total) return count - 1;
  for (let index = count - 1; index >= 0; index--) {
    if (time >= (timeline.begins[index] ?? 0)) return index;
  }
  return 0;
}

export function layersAt(timeline: Timeline, time: number): Layer[] {
  const index = clipIndexAt(timeline, time);
  if (index < 0) return [];
  const begin = timeline.begins[index] ?? 0;
  const current: Layer = { index, local: Math.max(0, time - begin), opacity: 1, weight: 1 };
  const previous = index - 1;
  const mix = timeline.mixes[previous] ?? 0;
  if (previous < 0 || mix <= 0) return [current];
  const into = time - begin;
  if (into >= mix) return [current];
  const progress = Math.max(0, into / mix);
  const under: Layer = {
    index: previous,
    local: time - (timeline.begins[previous] ?? 0),
    opacity: 1,
    weight: 1 - progress,
  };
  return [under, { ...current, opacity: progress, weight: progress }];
}

export function sourceTime(clip: MovieClip, local: number): number {
  return clip.kind === "video" ? clip.start + local * clip.speed : local;
}

export function titlesAt(timeline: Timeline, time: number): TitleSpan[] {
  return timeline.titles.filter(span => time >= span.start && time < span.end);
}
