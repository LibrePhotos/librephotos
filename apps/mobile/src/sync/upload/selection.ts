import { excludedAlbumIds, isSharedUpload, type AppDatabase } from "@librephotos/local-db";
import { linkAlbumAssets } from "@/sync/device/media-store";
import type { MediaProvider } from "@/sync/device/types";

export type ExcludedAlbumCheck = (assetId: string) => Promise<boolean>;

export function createExcludedAlbumCheck(db: AppDatabase, provider: MediaProvider): ExcludedAlbumCheck {
  return async (assetId) => {
    const excluded = await excludedAlbumIds(db);
    if (excluded.length === 0 || (await isSharedUpload(db, assetId))) return false;
    const location = await provider.locate(assetId, excluded);
    const holding = (location?.albumIds ?? []).filter((id) => excluded.includes(id));
    for (const albumId of holding) await linkAlbumAssets(db, albumId, [assetId]);
    return holding.length > 0;
  };
}
