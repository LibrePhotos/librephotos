import type { PhotoBookDocument, PhotoBookPhotoMap, PigPhoto } from "@librephotos/api-client";
import { lowResolutionItems } from "../layout/placement";

export type SourcePhoto = Readonly<{
  id: string;
  imageHash: string;
  thumbnailVersion: number;
  takenAt: string | null;
}>;

export type PhotoSourceId = "library" | "book" | `album:${string}`;

export const albumSource = (albumId: string | number): PhotoSourceId => `album:${albumId}`;

export function defaultSource(albumId: string | null, empty: boolean): PhotoSourceId {
  if (albumId !== null) return albumSource(albumId);
  return empty ? "library" : "book";
}

export function albumIdOf(source: PhotoSourceId): string | null {
  return source.startsWith("album:") ? source.slice("album:".length) : null;
}

export function fromPig(photos: readonly PigPhoto[], ownerId: number | null): SourcePhoto[] {
  return photos
    .filter(photo => photo.type !== "video")
    .filter(photo => ownerId === null || photo.owner === undefined || photo.owner.id === ownerId)
    .map(photo => ({
      id: photo.id,
      imageHash: photo.image_hash,
      thumbnailVersion: photo.thumbnail_version ?? 0,
      takenAt: photo.date ?? null,
    }));
}

export function fromBook(ids: readonly string[], photos: PhotoBookPhotoMap): SourcePhoto[] {
  return ids.flatMap(id => {
    const photo = photos[id];
    return photo === undefined
      ? []
      : [{ id, imageHash: photo.image_hash, thumbnailVersion: photo.thumbnail_version, takenAt: photo.taken_at }];
  });
}

export function lowResolutionPhotos(document: PhotoBookDocument, photos: PhotoBookPhotoMap): ReadonlySet<string> {
  const items = new Set(lowResolutionItems(document, photos).map(low => low.itemId));
  const ids = new Set<string>();
  for (const page of document.pages) {
    for (const item of page.items) {
      if (item.kind === "photo" && item.photo_id !== null && items.has(item.id)) ids.add(item.photo_id);
    }
  }
  return ids;
}

export type PhotoFilter = "all" | "unused";

export function filtered(
  photos: readonly SourcePhoto[],
  used: ReadonlySet<string>,
  filter: PhotoFilter
): readonly SourcePhoto[] {
  return filter === "all" ? photos : photos.filter(photo => !used.has(photo.id));
}
