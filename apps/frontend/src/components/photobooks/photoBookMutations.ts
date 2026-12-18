import { endpoints, photoBookKeys, useApiClient, type PhotoBook, type PhotoBookCreate } from "@librephotos/api-client";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { mutationErrorMeta } from "../../api_client/mutationErrors";

export type RenamePhotoBookRequest = Readonly<{ bookId: string; title: string }>;

function useStoreBook() {
  const queryClient = useQueryClient();
  return (book: PhotoBook) => {
    queryClient.setQueryData(photoBookKeys.detail(book.id), book);
    void queryClient.invalidateQueries({ queryKey: photoBookKeys.list() });
  };
}

export function useRenamePhotoBookMutation() {
  const client = useApiClient();
  const store = useStoreBook();
  return useMutation({
    mutationFn: async ({ bookId, title }: RenamePhotoBookRequest) => {
      const book = await endpoints.fetchPhotoBook(client, bookId);
      return endpoints.savePhotoBook(client, bookId, { title, document: book.document, base_version: book.version });
    },
    meta: mutationErrorMeta({ reportsErrors: true }),
    onSuccess: store,
  });
}

export function useCreateBookInDialogMutation() {
  const client = useApiClient();
  const store = useStoreBook();
  return useMutation({
    mutationFn: (book: PhotoBookCreate) => endpoints.createPhotoBook(client, book),
    meta: mutationErrorMeta({ reportsErrors: true }),
    onSuccess: store,
  });
}
