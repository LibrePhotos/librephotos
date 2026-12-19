import type { PhotoBookPhoto } from "@librephotos/api-client";

export function aspectFrom(photo: Pick<PhotoBookPhoto, "width" | "height"> | undefined): number | null {
  if (photo === undefined || photo.width === null || photo.height === null) return null;
  return photo.width > 0 && photo.height > 0 ? photo.width / photo.height : null;
}
