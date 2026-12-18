import { createFileRoute } from "@tanstack/react-router";
import { PhotoBooksPage } from "../../components/photobooks/PhotoBooksPage";

export const Route = createFileRoute("/_protected/photo-books/")({
  component: PhotoBooksPage,
});
