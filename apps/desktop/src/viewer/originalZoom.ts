import type { Photo } from "@librephotos/api-client/core";

const DRAWABLE = new Set(["image/jpeg", "image/png", "image/webp", "image/avif", "image/gif"]);

export type OriginalFacts = Pick<Photo, "video" | "width" | "height" | "original_mime_type" | "local_orientation" | "edit">;

export function serverOriginalLongEdge(photo: OriginalFacts): number | null {
  if (photo.video) return null;
  const edit = photo.edit;
  if (edit && edit.rendition !== "none") return edit.rendition === "ready" ? Math.max(edit.width, edit.height) : null;
  if (!DRAWABLE.has(photo.original_mime_type ?? "")) return null;
  if ((photo.local_orientation ?? 1) !== 1) return null;
  return photo.width && photo.height ? Math.max(photo.width, photo.height) : null;
}
