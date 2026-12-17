import { MOVIE_MAX_CLIPS, useCreateMovieMutation, type MovieAspect } from "@librephotos/api-client";
import { useNavigate } from "@tanstack/react-router";
import { DateTime } from "luxon";
import { useCallback } from "react";
import { byCaptureTime, defaultMovieTitle, type MovieSource } from "./movieDraft";

export type NewMovie = Readonly<{
  start: (sources: readonly MovieSource[], aspect?: MovieAspect) => void;
  pending: boolean;
}>;

export function useNewMovie(): NewMovie {
  const navigate = useNavigate();
  const create = useCreateMovieMutation();
  const { mutate } = create;
  const start = useCallback(
    (sources: readonly MovieSource[], aspect?: MovieAspect) => {
      const ordered = byCaptureTime(sources).slice(0, MOVIE_MAX_CLIPS);
      const title = defaultMovieTitle(ordered, DateTime.now());
      mutate(
        { title, photo_ids: ordered.map(source => source.id), aspect },
        { onSuccess: movie => void navigate({ to: "/movies/$id", params: { id: movie.id } }) }
      );
    },
    [mutate, navigate]
  );
  return { start, pending: create.isPending };
}
