import type { PigPhoto } from "@librephotos/api-client";
import { useMemo } from "react";
import { useSearchPhotosQuery } from "../../../api_client/search/hooks";

export type LibraryKind = "videos" | "photos";

export type LibraryItem = Readonly<{
  id: string;
  imageHash: string;
  thumbnailVersion: number;
  video: boolean;
  seconds: number | null;
  takenAt: string | null;
}>;

function itemOf(photo: PigPhoto): LibraryItem {
  const seconds = photo.video_length === undefined ? null : Number.parseFloat(photo.video_length);
  return {
    id: photo.id,
    imageHash: photo.image_hash,
    thumbnailVersion: photo.thumbnail_version ?? 0,
    video: photo.type === "video",
    seconds: seconds !== null && Number.isFinite(seconds) ? seconds : null,
    takenAt: photo.date ?? null,
  };
}

export function useLibrary(kind: LibraryKind, term: string) {
  const query = useSearchPhotosQuery(term.trim(), kind, {}, "newest");
  const items = useMemo(() => (query.data?.photosFlat ?? []).map(itemOf), [query.data]);
  return {
    items,
    loading: query.isPending && query.fetchStatus !== "idle",
    failed: query.isError,
    retry: query.refetch,
  };
}
