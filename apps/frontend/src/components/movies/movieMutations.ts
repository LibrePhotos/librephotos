import { endpoints, movieKeys, useApiClient, type Movie } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { mutationErrorMeta } from "../../api_client/mutationErrors";

export type RenameMovieRequest = Readonly<{ movieId: string; title: string }>;
export type DuplicateMovieRequest = Readonly<{ movieId: string; title: string }>;

export function useRenameMovieMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ movieId, title }: RenameMovieRequest) => {
      const movie = await endpoints.fetchMovie(client, movieId);
      return endpoints.saveMovie(client, movieId, { title, document: movie.document, base_version: movie.version });
    },
    meta: mutationErrorMeta({ reportsErrors: true }),
    onSuccess: (movie: Movie) => {
      queryClient.setQueryData(movieKeys.detail(movie.id), movie);
      void queryClient.invalidateQueries({ queryKey: movieKeys.list() });
    },
  });
}

export function useDuplicateMovieMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ movieId, title }: DuplicateMovieRequest) => {
      const original = await endpoints.fetchMovie(client, movieId);
      const copy = await endpoints.createMovie(client, { title, aspect: original.aspect });
      const document = { ...original.document, music: null };
      return endpoints.saveMovie(client, copy.id, { title, document, base_version: copy.version });
    },
    onSuccess: (movie: Movie) => {
      queryClient.setQueryData(movieKeys.detail(movie.id), movie);
      void queryClient.invalidateQueries({ queryKey: movieKeys.list() });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: movieKeys.list() }),
  });
}
