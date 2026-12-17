import { useDuplicateMovieMutation, type MovieSummary } from "@librephotos/api-client";
import { useTranslation } from "react-i18next";

export function useDuplicateMovie(): (movie: Pick<MovieSummary, "id" | "title">) => void {
  const { t } = useTranslation();
  const { mutate } = useDuplicateMovieMutation();
  return movie => mutate({ movieId: movie.id, title: t("movies.copyOf", { title: movie.title }) });
}
