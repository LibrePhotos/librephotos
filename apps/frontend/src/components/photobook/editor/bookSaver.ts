import { endpoints, type ApiClient, type PhotoBookDocument } from "@librephotos/api-client";
import type { SaveDraft } from "../../videoeditor/persistence/autosave";
import { saveWith } from "../../videoeditor/persistence/saveOutcome";

export type BookDraft = Readonly<{ title: string; document: PhotoBookDocument }>;

export function bookSaver(client: ApiClient, bookId: string): SaveDraft<BookDraft> {
  return (draft, baseVersion) =>
    saveWith(() =>
      endpoints.savePhotoBook(client, bookId, {
        title: draft.title,
        document: draft.document,
        base_version: baseVersion,
      })
    );
}

export function pictureLoader(client: ApiClient): (photoId: string, signal: AbortSignal) => Promise<Blob> {
  return async (photoId, signal) => {
    if (signal.aborted) throw new DOMException("aborted", "AbortError");
    return endpoints.fetchPhotoBookPicture(client, photoId);
  };
}
