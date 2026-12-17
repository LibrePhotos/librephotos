import type { MovieSummary } from "@librephotos/api-client";
import { DateTime } from "luxon";
import { mediaUrl } from "../../api_client/media/mediaUrl";
import type { PhotoFile } from "../../api_client/media/savePhotoFile";
import { parseInstant } from "../../util/dateUtils";

export type MadeMovie = Readonly<{ photoId: string; file: PhotoFile }>;

export function movieFileName(title: string): string {
  const safe = title
    .replace(/[\\/:*?"<>|]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return `${safe || "movie"}.mp4`;
}

export function madeMovie(movie: Pick<MovieSummary, "title" | "export">): MadeMovie | null {
  const { state, photo_id: photoId, image_hash: imageHash } = movie.export;
  if (state !== "done" || photoId === null || imageHash === null) return null;
  return { photoId, file: { url: mediaUrl.video(imageHash), name: movieFileName(movie.title), video: true } };
}

export function editedOn(updatedAt: string): string | null {
  const date = parseInstant(updatedAt);
  return date.isValid ? date.toLocaleString(DateTime.DATE_MED) : null;
}
