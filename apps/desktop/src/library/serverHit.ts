import type { PigPhoto } from "@librephotos/api-client/core";

export type ServerHit = {
  imageHash: string;
  date: string | null;
  video: boolean;
  videoMs: number | null;
  rating: number;
  favorite: boolean;
  thumbhash: string | null;
};

function videoMsOf(length: string | undefined): number | null {
  const seconds = Number(length);
  return length && Number.isFinite(seconds) ? seconds * 1000 : null;
}

export function hitOf(photo: PigPhoto, favoriteMin: number): ServerHit {
  return {
    imageHash: photo.image_hash,
    date: photo.date ?? null,
    video: photo.type === "video",
    videoMs: photo.type === "video" ? videoMsOf(photo.video_length) : null,
    rating: photo.rating,
    favorite: photo.rating >= favoriteMin,
    thumbhash: photo.thumbhash ?? null,
  };
}
