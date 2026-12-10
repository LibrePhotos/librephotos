import type { DuplicateDetail, DuplicatePhoto } from "@librephotos/api-client";

const pixels = (photo: DuplicatePhoto) => (photo.width ?? 0) * (photo.height ?? 0);

export function initialKeep(group: Pick<DuplicateDetail, "photos" | "suggested_photo_hash">): string | null {
  const kept = group.photos.find((photo) => photo.is_kept === true);
  if (kept) return kept.id;
  const suggested = group.photos.find((photo) => photo.image_hash === group.suggested_photo_hash);
  if (suggested) return suggested.id;
  const best = [...group.photos].sort((a, b) => pixels(b) - pixels(a) || b.size - a.size)[0];
  return best?.id ?? null;
}

export function fileName(path: string | null): string | null {
  if (!path) return null;
  const parts = path.split(/[\\/]/);
  return parts[parts.length - 1] || path;
}
