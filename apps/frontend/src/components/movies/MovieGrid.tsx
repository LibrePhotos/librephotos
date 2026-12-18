import type { MovieSummary } from "@librephotos/api-client";
import React from "react";
import { aspectRatioOf } from "./movieAspect";
import { MovieCard } from "./MovieCard";
import classes from "./MovieGrid.module.css";

const COVER_WIDTH = 360;

function cellStyle(aspect: number): React.CSSProperties {
  return { flexGrow: aspect, flexBasis: `calc(var(--movie-row) * ${aspect.toFixed(4)})` };
}

type Props = Readonly<{
  movies: readonly MovieSummary[];
  onRename: (movie: MovieSummary) => void;
  onDuplicate: (movie: MovieSummary) => void;
  onDelete: (movie: MovieSummary) => void;
}>;

export function MovieGrid({ movies, onRename, onDuplicate, onDelete }: Props) {
  return (
    <ul className={classes.grid}>
      {movies.map(movie => {
        const aspect = aspectRatioOf(movie.aspect);
        return (
          <li key={movie.id} className={classes.cell} style={cellStyle(aspect)}>
            <MovieCard
              movie={movie}
              width={Math.round(COVER_WIDTH * aspect)}
              onRename={onRename}
              onDuplicate={onDuplicate}
              onDelete={onDelete}
            />
          </li>
        );
      })}
    </ul>
  );
}
