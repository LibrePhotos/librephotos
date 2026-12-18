import type { MovieSummary } from "@librephotos/api-client";

export function moviePreview(movie: Pick<MovieSummary, "id" | "title" | "clip_count" | "covers">) {
  const cover = movie.covers[0];
  return {
    id: movie.id,
    title: movie.title,
    photoCount: movie.clip_count,
    coverUrl: cover?.image_hash,
    isVideo: cover?.type === "video",
    linkTo: `/movies/${movie.id}`,
  };
}
