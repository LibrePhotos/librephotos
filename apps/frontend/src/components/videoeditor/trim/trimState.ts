import { TRIM_MIN_LENGTH } from "@librephotos/api-client";

export type TrimRange = Readonly<{ start: number; end: number; exact: boolean }>;

export type TrimHistory = Readonly<{
  past: readonly TrimRange[];
  present: TrimRange;
  future: readonly TrimRange[];
}>;

export type TrimAction =
  | Readonly<{ type: "set"; range: TrimRange }>
  | Readonly<{ type: "undo" }>
  | Readonly<{ type: "redo" }>
  | Readonly<{ type: "reset"; range: TrimRange }>;

const round = (time: number) => Math.round(time * 1000) / 1000;

export function sameRange(a: TrimRange, b: TrimRange): boolean {
  return Math.abs(a.start - b.start) < 0.0005 && Math.abs(a.end - b.end) < 0.0005 && a.exact === b.exact;
}

export function wholeVideo(duration: number, exact = false): TrimRange {
  return { start: 0, end: round(duration), exact };
}

export function isWhole(range: TrimRange, duration: number): boolean {
  return range.start <= 0.0005 && range.end >= duration - 0.0005;
}

export function clampRange(range: TrimRange, duration: number, moved: "start" | "end"): TrimRange {
  const limit = Math.max(duration, TRIM_MIN_LENGTH);
  if (moved === "start") {
    const start = round(Math.min(Math.max(0, range.start), range.end - TRIM_MIN_LENGTH));
    return { ...range, start: Math.max(0, start) };
  }
  const end = round(Math.max(Math.min(limit, range.end), range.start + TRIM_MIN_LENGTH));
  return { ...range, end: Math.min(limit, end) };
}

export function fitsOtherEdge(range: TrimRange, edge: "start" | "end", time: number): boolean {
  return edge === "start" ? time <= range.end - TRIM_MIN_LENGTH : time >= range.start + TRIM_MIN_LENGTH;
}

export function trimHistory(range: TrimRange): TrimHistory {
  return { past: [], present: range, future: [] };
}

export function trimReducer(history: TrimHistory, action: TrimAction): TrimHistory {
  switch (action.type) {
    case "set":
      if (sameRange(history.present, action.range)) return history;
      return { past: [...history.past, history.present], present: action.range, future: [] };
    case "undo": {
      const previous = history.past.at(-1);
      if (previous === undefined) return history;
      return { past: history.past.slice(0, -1), present: previous, future: [history.present, ...history.future] };
    }
    case "redo": {
      const [next, ...rest] = history.future;
      if (next === undefined) return history;
      return { past: [...history.past, history.present], present: next, future: rest };
    }
    case "reset":
      return trimHistory(action.range);
  }
}

const KEYFRAME_EDGE = 0.05;

export function cutsExactly(range: TrimRange, keyframe: number | null, duration: number): boolean {
  if (range.exact) return true;
  return keyframe !== null && keyframe <= KEYFRAME_EDGE && range.end >= duration - KEYFRAME_EDGE;
}

export function cutStart(range: TrimRange, keyframe: number | null, duration: number): number {
  if (cutsExactly(range, keyframe, duration)) return range.start;
  return keyframe !== null && keyframe < range.start ? keyframe : range.start;
}

export type CutNote = "encodes" | "keyframe" | null;

export function cutNoteOf(range: TrimRange, keyframe: number | null, duration: number): CutNote {
  if (isWhole(range, duration)) return null;
  if (range.exact) return "encodes";
  if (keyframe === null) return null;
  if (cutsExactly(range, keyframe, duration)) return "encodes";
  return range.start - keyframe > 0.005 ? "keyframe" : null;
}

export function keptLength(range: TrimRange, keyframe: number | null, duration: number): number {
  return range.end - cutStart(range, keyframe, duration);
}
