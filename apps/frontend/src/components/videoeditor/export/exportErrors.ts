import { ApiError, type MovieDocument, type MovieMediaMap } from "@librephotos/api-client";

export type ExportProblem =
  | Readonly<{ kind: "missing"; numbers: readonly number[] }>
  | Readonly<{ kind: "empty" }>
  | Readonly<{ kind: "running" }>
  | Readonly<{ kind: "unsaved" }>
  | Readonly<{ kind: "failed"; code: string; reason: string | null }>;

export function missingClipNumbers(document: MovieDocument, media: MovieMediaMap, ids?: readonly string[]): number[] {
  const numbers: number[] = [];
  document.clips.forEach((clip, index) => {
    const gone = ids === undefined ? media[clip.photo_id]?.available !== true : ids.includes(clip.id);
    if (gone) numbers.push(index + 1);
  });
  return numbers;
}

function clipIdsOf(body: unknown): string[] {
  if (typeof body !== "object" || body === null || !("errors" in body)) return [];
  const errors: unknown = body.errors;
  const entry: unknown = Array.isArray(errors) ? errors.at(0) : null;
  if (typeof entry !== "object" || entry === null || !("clip_ids" in entry)) return [];
  return typeof entry.clip_ids === "string" ? entry.clip_ids.split(",").filter(Boolean) : [];
}

export function problemOf(error: unknown, document: MovieDocument, media: MovieMediaMap): ExportProblem {
  if (!(error instanceof ApiError)) return { kind: "failed", code: "network", reason: null };
  switch (error.serverCode) {
    case "clips_missing":
      return { kind: "missing", numbers: missingClipNumbers(document, media, clipIdsOf(error.body)) };
    case "empty_movie":
      return { kind: "empty" };
    case "export_running":
      return { kind: "running" };
    case "movie_moved_on":
      return { kind: "unsaved" };
    case null:
    default:
      return { kind: "failed", code: error.serverCode ?? `http_${error.status}`, reason: error.serverMessage };
  }
}
