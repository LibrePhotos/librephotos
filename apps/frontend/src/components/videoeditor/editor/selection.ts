import type { MovieDocument } from "@librephotos/api-client";

export type Selection =
  | Readonly<{ kind: "none" }>
  | Readonly<{ kind: "clips"; ids: readonly string[] }>
  | Readonly<{ kind: "title"; id: string }>
  | Readonly<{ kind: "music" }>
  | Readonly<{ kind: "cut"; clipId: string }>;

export const NOTHING: Selection = { kind: "none" };

export const clipsSelection = (ids: readonly string[]): Selection =>
  ids.length === 0 ? NOTHING : { kind: "clips", ids };

export function selectedClipIds(selection: Selection): readonly string[] {
  return selection.kind === "clips" ? selection.ids : [];
}

export function isClipSelected(selection: Selection, clipId: string): boolean {
  return selection.kind === "clips" && selection.ids.includes(clipId);
}

export function singleClipId(selection: Selection): string | null {
  return selection.kind === "clips" && selection.ids.length === 1 ? (selection.ids[0] ?? null) : null;
}

export function validSelection(document: MovieDocument, selection: Selection): Selection {
  switch (selection.kind) {
    case "none":
      return selection;
    case "clips": {
      const ids = selection.ids.filter(id => document.clips.some(clip => clip.id === id));
      return ids.length === selection.ids.length ? selection : clipsSelection(ids);
    }
    case "title":
      return document.titles.some(title => title.id === selection.id) ? selection : NOTHING;
    case "music":
      return document.music === null ? NOTHING : selection;
    case "cut": {
      const index = document.clips.findIndex(clip => clip.id === selection.clipId);
      return index >= 0 && index < document.clips.length - 1 ? selection : NOTHING;
    }
  }
}

export function extendSelection(
  document: MovieDocument,
  selection: Selection,
  clipId: string,
  mode: "replace" | "toggle" | "range"
): Selection {
  if (mode === "replace") return clipsSelection([clipId]);
  const current = selectedClipIds(selection);
  if (mode === "toggle") {
    return clipsSelection(current.includes(clipId) ? current.filter(id => id !== clipId) : [...current, clipId]);
  }
  const ids = document.clips.map(clip => clip.id);
  const anchor = current.at(-1);
  const from = anchor === undefined ? -1 : ids.indexOf(anchor);
  const to = ids.indexOf(clipId);
  if (from < 0 || to < 0) return clipsSelection([clipId]);
  const [low, high] = from < to ? [from, to] : [to, from];
  return clipsSelection(ids.slice(low, high + 1));
}
