import { useMoviesQuery, type MovieSummary } from "@librephotos/api-client";
import { Skeleton } from "@mantine/core";
import { IconMovie } from "@tabler/icons-react";
import cx from "clsx";
import React, { useState } from "react";
import { useTranslation } from "react-i18next";
import { EmptyState } from "../common/EmptyState";
import { ErrorState } from "../common/ErrorState";
import { useListFailure } from "../common/useListFailure";
import { PageBody } from "../PageBody";
import { PageHeader } from "../PageHeader";
import { DeleteMovieModal, RenameMovieModal } from "./MovieDialogs";
import { MovieGrid } from "./MovieGrid";
import gridClasses from "./MovieGrid.module.css";
import { useDuplicateMovieMutation } from "./movieMutations";
import { NewMovieButton } from "./NewMovieButton";
import { useNewMovie } from "./useNewMovie";

function LoadingGrid() {
  return (
    <div className={gridClasses.grid} aria-hidden>
      {[1, 2, 3, 4, 5, 6].map(key => (
        <Skeleton key={key} className={cx(gridClasses.cell, gridClasses.loading)} radius={12} h={196} />
      ))}
    </div>
  );
}

export function MoviesPage() {
  const { t } = useTranslation();
  const query = useMoviesQuery();
  const failure = useListFailure(query);
  const movies = query.data;
  const newMovie = useNewMovie();
  const duplicate = useDuplicateMovieMutation();
  const [renaming, setRenaming] = useState<MovieSummary | null>(null);
  const [deleting, setDeleting] = useState<MovieSummary | null>(null);
  const startEmpty = () => newMovie.start([]);
  const onDuplicate = (movie: MovieSummary) =>
    duplicate.mutate({ movieId: movie.id, title: t("movies.copyOf", { title: movie.title }) });

  return (
    <>
      <PageHeader
        title={t("movies.title")}
        subtitle={movies && movies.length > 0 ? t("movies.count", { count: movies.length }) : undefined}
        loading={query.isFetching && !query.isLoading}
        actions={
          movies && movies.length > 0 ? <NewMovieButton onClick={startEmpty} loading={newMovie.pending} /> : null
        }
      />
      <PageBody pt={12}>
        {query.isLoading ? (
          <LoadingGrid />
        ) : failure ? (
          <ErrorState failure={failure} />
        ) : !movies || movies.length === 0 ? (
          <EmptyState
            icon={<IconMovie />}
            title={t("movies.empty")}
            description=""
            actionLabel={t("movies.new")}
            actionLoading={newMovie.pending}
            onAction={startEmpty}
          />
        ) : (
          <MovieGrid movies={movies} onRename={setRenaming} onDuplicate={onDuplicate} onDelete={setDeleting} />
        )}
      </PageBody>
      <RenameMovieModal movie={renaming} onClose={() => setRenaming(null)} />
      <DeleteMovieModal movie={deleting} onClose={() => setDeleting(null)} />
    </>
  );
}
