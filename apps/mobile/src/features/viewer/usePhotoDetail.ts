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

const OVERTAKEN_ANSWERS = 3;

async function keepDetail(db: AppDatabase, imageHash: string, photo: Photo, requestedAt: number): Promise<boolean> {
  const photoId = await remotePhotoIdByHash(db, imageHash);
  return photoId === null || (await putPhotoDetail(db, photoId, JSON.stringify(photo), requestedAt));
}

export async function fetchIntoCache(client: ApiClient, db: AppDatabase, imageHash: string): Promise<Photo> {
  for (let overtaken = 0; overtaken < OVERTAKEN_ANSWERS; overtaken += 1) {
    const requestedAt = Date.now();
    const photo = await endpoints.fetchPhotoDetails(client, imageHash);
    if (await keepDetail(db, imageHash, photo, requestedAt).catch(() => true)) return photo;
  }
  throw new Error("the photo kept changing while its details were loaded");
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
