import { createFileRoute, useRouter } from "@tanstack/react-router";
import { BookEditor } from "../../components/photobook/BookEditor";

export const Route = createFileRoute("/_protected/photo-books/$id")({
  component: BookEditorPage,
});

function BookEditorPage() {
  const { id } = Route.useParams();
  const router = useRouter();
  const close = () => {
    if (window.history.length > 1) router.history.back();
    else void router.navigate({ to: "/photo-books" });
  };
  return <BookEditor bookId={id} onClose={close} />;
}
