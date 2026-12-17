import type { MovieClip, MovieDocument, MovieMusic } from "@librephotos/api-client";
import { clipIndexAt, layersAt, sourceTime, type Timeline } from "../document/timeline";

export type PlannedLayer = Readonly<{
  clip: MovieClip;
  index: number;
  local: number;
  source: number;
  opacity: number;
  weight: number;
}>;

export type Plan = Readonly<{
  layers: readonly PlannedLayer[];
  upcoming: readonly MovieClip[];
  music: Readonly<{ time: number; gain: number }> | null;
}>;

export const MUSIC_FADE_SECONDS = 2;
export const LOOKAHEAD_SECONDS = 4;

export function musicAt(music: MovieMusic | null, total: number, time: number) {
  if (music === null || time >= total) return null;
  const fade = music.fade_out ? Math.min(1, Math.max(0, (total - time) / MUSIC_FADE_SECONDS)) : 1;
  return { time: music.start + time, gain: music.volume * fade };
}

export function planAt(document: MovieDocument, timeline: Timeline, time: number, solo: string | null = null): Plan {
  const mixed = layersAt(timeline, time).flatMap(layer => {
    const clip = document.clips[layer.index];
    if (clip === undefined) return [];
    return [
      {
        clip,
        index: layer.index,
        local: layer.local,
        source: sourceTime(clip, layer.local),
        opacity: layer.opacity,
        weight: layer.weight,
      },
    ];
  });
  const alone = solo === null ? undefined : mixed.find(layer => layer.clip.id === solo);
  const layers = alone === undefined ? mixed : [{ ...alone, opacity: 1, weight: 1 }];
  const after = Math.max(clipIndexAt(timeline, time), ...mixed.map(layer => layer.index));
  const hidden = alone === undefined ? [] : mixed.filter(layer => layer !== alone).map(layer => layer.clip);
  const upcoming: MovieClip[] = [...hidden];
  for (let index = after + 1; index < document.clips.length && upcoming.length < 2 + hidden.length; index++) {
    const clip = document.clips[index];
    if (clip === undefined || (timeline.begins[index] ?? 0) - time > LOOKAHEAD_SECONDS) break;
    upcoming.push(clip);
  }
  return { layers, upcoming, music: musicAt(document.music, timeline.total, time) };
}

export function firstSource(clip: MovieClip): number {
  return clip.kind === "video" ? clip.start : 0;
}
