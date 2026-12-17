import { createFileRoute } from "@tanstack/react-router";
import { MoviesPage } from "../../components/movies/MoviesPage";

export const Route = createFileRoute("/_protected/movies/")({
  component: MoviesPage,
});
