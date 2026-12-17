import { createFileRoute, useRouter } from "@tanstack/react-router";
import { MovieEditor } from "../../components/videoeditor/MovieEditor";

export const Route = createFileRoute("/_protected/movies_/$id")({
  component: MovieEditorPage,
});

function MovieEditorPage() {
  const { id } = Route.useParams();
  const router = useRouter();
  const close = () => {
    if (window.history.length > 1) router.history.back();
    else void router.navigate({ to: "/" });
  };
  return <MovieEditor movieId={id} onClose={close} />;
}
