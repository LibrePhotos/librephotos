import type { PhotoBookSummary } from "@librephotos/api-client";

export function coverPhotoHash(book: Pick<PhotoBookSummary, "cover" | "photos">): string | undefined {
  for (const item of book.cover.items) {
    if (item.kind !== "photo" || item.photo_id === null) continue;
    const photo = book.photos[item.photo_id];
    if (photo?.available) return photo.image_hash;
  }
  return undefined;
}

export function photoBookPreview(book: Pick<PhotoBookSummary, "id" | "title" | "photo_count" | "cover" | "photos">) {
  return {
    id: book.id,
    title: book.title,
    photoCount: book.photo_count,
    coverUrl: coverPhotoHash(book),
    isVideo: false,
    linkTo: `/photo-books/${book.id}`,
  };
}
