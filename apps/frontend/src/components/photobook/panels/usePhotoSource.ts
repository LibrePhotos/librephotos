import { useMemo } from "react";
import { useFetchUserAlbumQuery } from "../../../api_client/albums/hooks/useFetchUserAlbumQuery";
import { useCurrentUserSelfDetailsQuery } from "../../../api_client/user/hooks/useCurrentUserSelfDetailsQuery";
import { useLibrary } from "../../videoeditor/browser/useLibrary";
import { useBook } from "../editor/EditorContext";
import { albumIdOf, fromBook, fromPig, type PhotoSourceId, type SourcePhoto } from "./photoSource";

export type PhotoSourceState = Readonly<{
  photos: readonly SourcePhoto[];
  loading: boolean;
  failed: boolean;
  retry: () => void;
}>;

export function usePhotoSource(source: PhotoSourceId, term: string): PhotoSourceState {
  const editor = useBook();
  const user = useCurrentUserSelfDetailsQuery();
  const ownerId = user.data?.id ?? null;
  const library = useLibrary("photos", source === "library" ? term : "");
  const albumId = albumIdOf(source);
  const album = useFetchUserAlbumQuery(albumId ?? "");
  const libraryPhotos = useMemo(
    () =>
      library.items
        .filter(item => !item.video)
        .map(item => ({
          id: item.id,
          imageHash: item.imageHash,
          thumbnailVersion: item.thumbnailVersion,
          takenAt: item.takenAt,
        })),
    [library.items]
  );
  const albumPhotos = useMemo(
    () =>
      fromPig(
        (album.data?.grouped_photos ?? []).flatMap(group => group.items),
        ownerId
      ),
    [album.data, ownerId]
  );
  const bookPhotos = useMemo(() => fromBook(editor.usedPhotoIds, editor.photos), [editor.usedPhotoIds, editor.photos]);
  if (source === "book") return { photos: bookPhotos, loading: false, failed: false, retry: () => undefined };
  if (albumId !== null) {
    return {
      photos: albumPhotos,
      loading: album.isPending && album.fetchStatus !== "idle",
      failed: album.isError,
      retry: () => void album.refetch(),
    };
  }
  return {
    photos: libraryPhotos,
    loading: library.loading,
    failed: library.failed,
    retry: () => void library.retry(),
  };
}
