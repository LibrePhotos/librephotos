import { useDuplicatePhotoBookMutation, type PhotoBookSummary } from "@librephotos/api-client";
import { useTranslation } from "react-i18next";

export function useDuplicatePhotoBook(): (book: Pick<PhotoBookSummary, "id" | "title">) => void {
  const { t } = useTranslation();
  const { mutate } = useDuplicatePhotoBookMutation();
  return book => mutate({ bookId: book.id, title: t("photoBooks.copyOf", { title: book.title }).slice(0, 200) });
}
