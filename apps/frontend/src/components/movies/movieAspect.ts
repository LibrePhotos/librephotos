import { MOVIE_FRAME_SIZES, type MovieAspect } from "@librephotos/api-client";

export function aspectRatioOf(aspect: MovieAspect): number {
  const [width, height] = MOVIE_FRAME_SIZES[aspect];
  return width / height;
}
