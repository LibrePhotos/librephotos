import { useMovieQuery, type Movie } from "@librephotos/api-client";
import { useCallback, useEffect, useState } from "react";

export function useOpenedMovie(movieId: string) {
  const query = useMovieQuery(movieId);
  const [initial, setInitial] = useState<Movie | null>(null);
  const { refetch } = query;
  useEffect(() => {
    let live = true;
    void refetch().then(answer => {
      if (live && answer.isSuccess) setInitial(current => current ?? answer.data);
    });
    return () => {
      live = false;
    };
  }, [refetch]);
  if (initial === null && query.isSuccess && query.isFetchedAfterMount) setInitial(query.data);
  const reload = useCallback(async () => {
    const answer = await refetch();
    return answer.data ?? null;
  }, [refetch]);
  return { query, initial, reload };
}
