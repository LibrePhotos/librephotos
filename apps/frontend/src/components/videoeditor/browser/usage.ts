import type { MovieDocument, MovieMediaMap } from "@librephotos/api-client";

export type Usage = Readonly<{ from: number; to: number }>;

export function usageOf(document: MovieDocument, media: MovieMediaMap): ReadonlyMap<string, Usage> {
  const usage = new Map<string, Usage>();
  for (const clip of document.clips) {
    const duration = media[clip.photo_id]?.duration ?? null;
    const part: Usage =
      clip.kind === "video" && duration !== null && duration > 0
        ? { from: clip.start / duration, to: clip.end / duration }
        : { from: 0, to: 1 };
    const known = usage.get(clip.photo_id);
    usage.set(
      clip.photo_id,
      known === undefined ? part : { from: Math.min(known.from, part.from), to: Math.max(known.to, part.to) }
    );
  }
  return usage;
}
