import {
  endpoints,
  useApiClient,
  type PhotoBook,
  type PhotoBookDocument,
  type PhotoBookPhotoMap,
} from "@librephotos/api-client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { canRedo, canUndo } from "../../videoeditor/history/history";
import { useEditorHistory } from "../../videoeditor/history/useEditorHistory";
import { useAutosave } from "../../videoeditor/persistence/useAutosave";
import { addPhotoItems } from "../document/photos";
import { usedPhotoIds } from "../document/query";
import type { Point } from "../layout/sizes";
import { spreadsOf } from "../layout/spreads";
import { exportBook, type ExportOptions, type ExportResult } from "../pdf/export";
import { bookSaver, pictureLoader, type BookDraft } from "./bookSaver";
import { aspectFrom } from "./photoAspect";
import { selectItems, START, validSelection, type BookSelection } from "./selection";

export type AddPhotosResult = Readonly<{ added: number; refused: number }>;

export function useBookEditor(book: PhotoBook, reload: () => Promise<PhotoBook | null>) {
  const client = useApiClient();
  const [history, commands] = useEditorHistory<PhotoBookDocument, BookSelection>(book.document, START);
  const document = history.present.document;
  const selection = validSelection(document, history.present.selection);
  const spreads = useMemo(() => spreadsOf(document), [document]);
  const [title, setTitle] = useState(book.title);
  const [photos, setPhotos] = useState<PhotoBookPhotoMap>(book.photos);
  const save = useAutosave<BookDraft>(bookSaver(client, book.id), book.version);

  const gesture = history.gesture !== null;
  const sent = useRef<BookDraft>({ document: book.document, title: book.title });
  useEffect(() => {
    if (gesture) return;
    if (sent.current.document === document && sent.current.title === title) return;
    sent.current = { document, title };
    save.autosave.edit({ title, document });
  }, [document, title, gesture, save.autosave]);

  const latest = useRef({ document, photos, selection, title });
  useEffect(() => {
    latest.current = { document, photos, selection, title };
  });

  const addPhotos = useCallback(
    async (photoIds: readonly string[]): Promise<PhotoBookPhotoMap> => {
      const missing = [...new Set(photoIds)].filter(id => latest.current.photos[id] === undefined);
      if (missing.length === 0) return latest.current.photos;
      const answer = await endpoints.fetchPhotoBookPhotos(client, missing);
      const known = { ...latest.current.photos, ...answer.photos };
      latest.current = { ...latest.current, photos: known };
      setPhotos(known);
      return known;
    },
    [client]
  );

  const addPhotosToPage = useCallback(
    async (pageId: string, photoIds: readonly string[], at?: Point): Promise<AddPhotosResult> => {
      const known = await addPhotos(photoIds);
      const entries = photoIds
        .filter(id => known[id] !== undefined)
        .map(id => ({ id, aspectRatio: aspectFrom(known[id]), focus: known[id]?.focus ?? null }));
      const current = latest.current.document;
      const result = addPhotoItems(current, pageId, entries, id => aspectFrom(known[id]), at);
      if (result.ids.length > 0) {
        commands.change(() => result.document, selectItems(result.document, latest.current.selection, result.ids));
      }
      return { added: result.ids.length, refused: photoIds.length - result.ids.length };
    },
    [addPhotos, commands]
  );

  const reloadFromServer = useCallback(async () => {
    const fresh = await reload();
    if (fresh === null) return;
    sent.current = { document: fresh.document, title: fresh.title };
    commands.reset(fresh.document, START);
    setTitle(fresh.title);
    setPhotos(fresh.photos);
    save.autosave.reloaded({ title: fresh.title, document: fresh.document }, fresh.version);
  }, [reload, commands, save.autosave]);

  const exportPdf = useCallback(
    (
      options: ExportOptions,
      onProgress: (done: number, total: number) => void,
      signal: AbortSignal
    ): Promise<ExportResult> =>
      exportBook({
        document: latest.current.document,
        photos: latest.current.photos,
        title: latest.current.title,
        options,
        loadPicture: pictureLoader(client),
        onProgress,
        signal,
      }),
    [client]
  );

  return {
    bookId: book.id,
    document,
    selection,
    spreads,
    commands,
    canUndo: canUndo(history),
    canRedo: canRedo(history),
    gesture,
    title,
    rename: setTitle,
    photos,
    usedPhotoIds: useMemo(() => usedPhotoIds(document), [document]),
    addPhotos,
    addPhotosToPage,
    save,
    reloadFromServer,
    exportPdf,
  };
}

export type BookEditorModel = ReturnType<typeof useBookEditor>;
