import { MOVIE_MAX_CLIPS, useCreateMovieMutation, type MovieAspect } from "@librephotos/api-client";
import { useNavigate } from "@tanstack/react-router";
import { DateTime } from "luxon";
import { useCallback } from "react";
import { reportSaveFailure } from "../../api_client/mutationErrors";
import { byCaptureTime, defaultMovieTitle, type MovieSource } from "./movieDraft";

export type NewMovie = Readonly<{
  start: (sources: readonly MovieSource[], aspect?: MovieAspect) => void;
  pending: boolean;
}>;

export function useNewMovie(): NewMovie {
  const navigate = useNavigate();
  const create = useCreateMovieMutation();
  const { mutateAsync } = create;
  const start = useCallback(
    (sources: readonly MovieSource[], aspect?: MovieAspect) => {
      const ordered = byCaptureTime(sources).slice(0, MOVIE_MAX_CLIPS);
      const title = defaultMovieTitle(ordered, DateTime.now());
      mutateAsync({ title, photo_ids: ordered.map(source => source.id), aspect }).then(
        movie => navigate({ to: "/movies/$id", params: { id: movie.id } }),
        reportSaveFailure
      );
    },
    [mutateAsync, navigate]
  );
  return { start, pending: create.isPending };
}
