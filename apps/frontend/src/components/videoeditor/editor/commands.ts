import type { MovieClip, MovieDocument, MovieMediaMap } from "@librephotos/api-client";
import { newId } from "../document/ids";
import { removeClips, removeTitle, setMusic, trimEdge, type Edge } from "../document/operations";
import { buildTimeline, clipIndexAt, type Timeline } from "../document/timeline";
import { clipsSelection, NOTHING, selectedClipIds, type Selection } from "./selection";

export type Edit = Readonly<{ document: MovieDocument; selection: Selection }>;

export function sourceDurationOf(media: MovieMediaMap, clip: MovieClip | undefined): number | null {
  if (clip === undefined) return null;
  return media[clip.photo_id]?.duration ?? null;
}

export function deleteSelection(document: MovieDocument, selection: Selection): Edit {
  switch (selection.kind) {
    case "clips":
      return { document: removeClips(document, selection.ids), selection: NOTHING };
    case "title":
      return { document: removeTitle(document, selection.id), selection: NOTHING };
    case "music":
      return { document: setMusic(document, null), selection: NOTHING };
    case "cut":
      return {
        document: {
          ...document,
          clips: document.clips.map(clip => (clip.id === selection.clipId ? { ...clip, dissolve: 0 } : clip)),
        },
        selection,
      };
    case "none":
      return { document, selection };
  }
}

export function duplicateClips(document: MovieDocument, selection: Selection): Edit {
  const ids = selectedClipIds(selection);
  if (ids.length === 0) return { document, selection };
  const taken = new Set([...document.clips.map(clip => clip.id), ...document.titles.map(title => title.id)]);
  const copies: MovieClip[] = [];
  for (const clip of document.clips) {
    if (!ids.includes(clip.id)) continue;
    const id = newId("c", taken);
    taken.add(id);
    copies.push({ ...clip, id });
  }
  const last = Math.max(...ids.map(id => document.clips.findIndex(clip => clip.id === id)));
  if (document.clips.length + copies.length > 200) return { document, selection };
  const clips = [...document.clips.slice(0, last + 1), ...copies, ...document.clips.slice(last + 1)];
  return { document: { ...document, clips }, selection: clipsSelection(copies.map(clip => clip.id)) };
}

export function trimToPlayhead(
  document: MovieDocument,
  selection: Selection,
  media: MovieMediaMap,
  time: number,
  edge: Edge
): MovieDocument {
  const timeline = buildTimeline(document);
  const ids = selectedClipIds(selection);
  const index = ids.length === 1 ? document.clips.findIndex(clip => clip.id === ids[0]) : clipIndexAt(timeline, time);
  const clip = document.clips[index];
  if (clip === undefined) return document;
  const begin = timeline.begins[index] ?? 0;
  const end = begin + (timeline.lengths[index] ?? 0);
  if (time <= begin || time >= end) return document;
  const delta = edge === "start" ? time - begin : time - end;
  return trimEdge(document, clip.id, edge, delta, sourceDurationOf(media, clip));
}

export function cutTimes(timeline: Timeline): number[] {
  const times = new Set<number>([0, timeline.total]);
  timeline.begins.forEach((begin, index) => {
    if (index > 0) times.add(begin + (timeline.mixes[index - 1] ?? 0) / 2);
  });
  return [...times].sort((a, b) => a - b);
}

export function neighbourCut(timeline: Timeline, time: number, direction: 1 | -1): number {
  const times = cutTimes(timeline);
  const epsilon = 1e-3;
  if (direction > 0) return times.find(cut => cut > time + epsilon) ?? timeline.total;
  return [...times].reverse().find(cut => cut < time - epsilon) ?? 0;
}

export function clipAt(document: MovieDocument, time: number): MovieClip | undefined {
  return document.clips[clipIndexAt(buildTimeline(document), time)];
}
