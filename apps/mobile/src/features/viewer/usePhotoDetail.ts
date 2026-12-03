import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { endpoints, Photo, photoKeys, useApiClient, type ApiClient } from "@librephotos/api-client";
import { useDb, useReactiveQuery } from "@/db/provider";
import { parseJson } from "@/lib/guards";
import { getPhotoDetail, putPhotoDetail, remotePhotoIdByHash, type AppDatabase } from "@librephotos/local-db";

export type PhotoDetailState = {
  detail: Photo | null;
  isLoading: boolean;
  isError: boolean;
  fromCache: boolean;
};

async function keepDetail(db: AppDatabase, imageHash: string, photo: Photo, requestedAt: number): Promise<void> {
  const photoId = await remotePhotoIdByHash(db, imageHash);
  if (photoId) await putPhotoDetail(db, photoId, JSON.stringify(photo), requestedAt);
}

async function fetchIntoCache(client: ApiClient, db: AppDatabase, imageHash: string): Promise<Photo> {
  const requestedAt = Date.now();
  const photo = await endpoints.fetchPhotoDetails(client, imageHash);
  await keepDetail(db, imageHash, photo, requestedAt).catch(() => undefined);
  return photo;
}

export function usePhotoDetail(imageHash: string | undefined): PhotoDetailState {
  const db = useDb();
  const client = useApiClient();
  const { data: payload } = useReactiveQuery(
    ["photo-detail-cache", imageHash ?? null],
    async (d) => {
      const photoId = imageHash ? await remotePhotoIdByHash(d, imageHash) : null;
      return photoId ? ((await getPhotoDetail(d, photoId))?.payload ?? null) : null;
    },
    null,
    { tables: ["remote_photo", "remote_photo_detail"] }
  );

  const cached = useMemo<Photo | null>(() => {
    if (!payload) return null;
    const parsed = Photo.safeParse(parseJson(payload));
    return parsed.success ? parsed.data : null;
  }, [payload]);

  const query = useQuery({
    queryKey: photoKeys.detail(imageHash ?? ""),
    queryFn: () => {
      if (!imageHash) throw new Error("no photo");
      return fetchIntoCache(client, db, imageHash);
    },
    enabled: !!imageHash,
  });

  return {
    detail: cached ?? query.data ?? null,
    isLoading: query.isLoading && !cached,
    isError: query.isError && !cached,
    fromCache: !query.data && !!cached,
  };
}
