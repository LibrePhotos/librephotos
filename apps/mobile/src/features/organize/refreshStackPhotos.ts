import type { QueryClient } from "@tanstack/react-query";
import { photoKeys, stackKeys, type ApiClient, type Photo } from "@librephotos/api-client";
import { getPhotoDetail, remotePhotoIdByHash, type AppDatabase } from "@librephotos/local-db";
import { fetchIntoCache } from "@/features/viewer/usePhotoDetail";
import { mapLimited } from "./stackLookup";

const REFRESH_CONCURRENCY = 4;

export type StackRefreshDeps = { queryClient: QueryClient; client: ApiClient; db: AppDatabase };

export function freshDetail({ queryClient, client, db }: StackRefreshDeps, imageHash: string): Promise<Photo> {
  return queryClient.fetchQuery<Photo>({
    queryKey: photoKeys.detail(imageHash),
    queryFn: () => fetchIntoCache(client, db, imageHash),
    staleTime: 0,
  });
}

async function isShown({ queryClient, db }: StackRefreshDeps, imageHash: string): Promise<boolean> {
  if (queryClient.getQueryData(photoKeys.detail(imageHash)) !== undefined) return true;
  const photoId = await remotePhotoIdByHash(db, imageHash);
  return photoId !== null && (await getPhotoDetail(db, photoId)) !== null;
}

export async function refreshStackPhotos(deps: StackRefreshDeps, imageHashes: Iterable<string>): Promise<void> {
  void deps.queryClient.invalidateQueries({ queryKey: stackKeys.all });
  const hashes = [...new Set(imageHashes)];
  await mapLimited(hashes, REFRESH_CONCURRENCY, async (hash) => {
    try {
      if (await isShown(deps, hash)) await freshDetail(deps, hash);
    } catch {
      await deps.queryClient.invalidateQueries({ queryKey: photoKeys.detail(hash) });
    }
  });
}

export function stackPhotoHashes(details: readonly Pick<Photo, "image_hash" | "stacks">[]): string[] {
  return details.flatMap((detail) => [detail.image_hash, ...(detail.stacks ?? []).flatMap((stack) => stack.photos.map((photo) => photo.image_hash))]);
}

export async function serverHashes(db: AppDatabase, imageHashes: readonly string[]): Promise<string[]> {
  const known = await Promise.all(imageHashes.map(async (hash) => ((await remotePhotoIdByHash(db, hash)) ? hash : null)));
  return known.filter((hash): hash is string => hash !== null);
}
