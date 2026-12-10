import type { QueryClient } from "@tanstack/react-query";
import { sql } from "drizzle-orm";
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

const OWNED_CHUNK = 400;

export async function ownedServerHashes(
  db: AppDatabase,
  imageHashes: readonly string[],
  userId: number | null
): Promise<string[]> {
  if (userId === null) return [];
  const owned = new Set<string>();
  for (let start = 0; start < imageHashes.length; start += OWNED_CHUNK) {
    const part = imageHashes.slice(start, start + OWNED_CHUNK);
    const rows = await db.all<{ image_hash: string }>(
      sql`SELECT DISTINCT image_hash FROM remote_photo WHERE owner_id = ${userId} AND image_hash IN (${sql.join(
        part.map((hash) => sql`${hash}`),
        sql`, `
      )})`
    );
    for (const row of rows) owned.add(row.image_hash);
  }
  return imageHashes.filter((hash) => owned.has(hash));
}
