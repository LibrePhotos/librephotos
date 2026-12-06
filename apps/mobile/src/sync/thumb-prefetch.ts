/**
 * Explicit thumbnail prefetch to on-device storage (doc 01). Grid-size
 * thumbnails are downloaded to a cache directory, recorded in thumb_cache, and
 * kept under an LRU byte cap (default 2 GB, configurable in the settings store).
 * Grid cells read the local file when present and fall back to network
 * expo-image otherwise. App-only (expo-file-system); the LRU policy itself is
 * unit-tested in ./thumbs.
 */
import * as FileSystem from "expo-file-system/legacy";
import { sql } from "drizzle-orm";
import { mediaHeaders, squareThumbnailUrl } from "@librephotos/api-client";
import type { AppDatabase } from "@librephotos/local-db";
import { contentType, isMedia } from "@/lib/download";
import { limited } from "@/lib/requests";
import {
  clearThumbs,
  createThumbLock,
  DEFAULT_THUMB_CAP_BYTES,
  evictForCap,
  getThumb,
  recordThumb,
  sweepThumbFiles,
  touchThumb,
  type ThumbFiles,
} from "./thumbs";

const THUMB_DIR = `${FileSystem.cacheDirectory ?? ""}thumbs/`;

async function ensureDir(): Promise<void> {
  const info = await FileSystem.getInfoAsync(THUMB_DIR);
  if (!info.exists) await FileSystem.makeDirectoryAsync(THUMB_DIR, { intermediates: true });
}

export async function deleteThumbFiles(): Promise<void> {
  await FileSystem.deleteAsync(THUMB_DIR, { idempotent: true });
}

const thumbFiles: ThumbFiles = {
  dir: THUMB_DIR,
  async list() {
    const info = await FileSystem.getInfoAsync(THUMB_DIR);
    if (!info.exists) return [];
    return await FileSystem.readDirectoryAsync(THUMB_DIR);
  },
  async remove(path) {
    await FileSystem.deleteAsync(path, { idempotent: true });
  },
};

const withThumbLock = createThumbLock();

let swept: Promise<unknown> | null = null;

function sweepOnce(db: AppDatabase): Promise<unknown> {
  swept ??= withThumbLock(() => sweepThumbFiles(db, thumbFiles)).catch(() => {
    swept = null;
  });
  return swept;
}

export async function clearThumbCacheFiles(db: AppDatabase): Promise<void> {
  await withThumbLock(() => clearThumbs(db, thumbFiles));
}

function pathFor(photoId: string): string {
  return `${THUMB_DIR}${photoId}.jpg`;
}

/** Local file uri for a prefetched thumb, or null if not cached. Touches LRU. */
export async function cachedThumbUri(db: AppDatabase, photoId: string, now = Date.now()): Promise<string | null> {
  const row = await getThumb(db, photoId);
  if (!row) return null;
  await touchThumb(db, photoId, now);
  return row.file_path;
}

/**
 * Prefetch one grid thumbnail. No-op if already cached. Enforces the LRU cap
 * (evicting oldest entries + their files) before recording the new entry.
 */
async function fetchThumb(
  db: AppDatabase,
  args: {
    photoId: string;
    imageHash: string;
    serverAddress: string;
    accessToken: string | null;
    capBytes?: number;
    signal?: AbortSignal;
  }
): Promise<string | null> {
  const now = Date.now();
  const existing = await cachedThumbUri(db, args.photoId, now);
  if (existing) return existing;

  await ensureDir();
  const dest = pathFor(args.photoId);
  const url = squareThumbnailUrl(args.serverAddress, args.imageHash);
  const download = FileSystem.createDownloadResumable(url, dest, { headers: mediaHeaders(args.accessToken) });
  const result = await limited(args.signal, (signal) => {
    signal.addEventListener("abort", () => void download.cancelAsync().catch(() => undefined), { once: true });
    return download.downloadAsync();
  });
  if (result?.status !== 200 || !isMedia(contentType(result))) {
    await FileSystem.deleteAsync(dest, { idempotent: true });
    return null;
  }
  const info = await FileSystem.getInfoAsync(dest);
  const size = info.exists && !info.isDirectory ? info.size : 0;

  await enforceCap(db, size, args.capBytes ?? DEFAULT_THUMB_CAP_BYTES, args.photoId);
  await recordThumb(db, { photoId: args.photoId, filePath: dest, sizeBytes: size, now });
  return dest;
}

export async function prefetchThumb(db: AppDatabase, args: Parameters<typeof fetchThumb>[1]): Promise<string | null> {
  return await withThumbLock(() => fetchThumb(db, args));
}

/**
 * Sync step 6 (doc 03 §1): best-effort prefetch of grid thumbnails for the most
 * recent visible remote photos that aren't cached yet, so a freshly-synced
 * timeline scrolls without network. Bounded and cancellable; per-item failures
 * are swallowed (a missing thumb just falls back to network expo-image).
 */
export async function prefetchNewThumbs(
  db: AppDatabase,
  args: {
    serverAddress: string;
    accessToken: string | null;
    capBytes?: number;
    limit?: number;
    signal?: AbortSignal;
  }
): Promise<number> {
  if (!args.serverAddress) return 0;
  await sweepOnce(db);
  const limit = args.limit ?? 60;
  const rows = await db.all<{ id: string; image_hash: string }>(
    sql`SELECT rp.id AS id, rp.image_hash AS image_hash
        FROM remote_photo rp
        LEFT JOIN thumb_cache tc ON tc.photo_id = rp.id
        WHERE tc.photo_id IS NULL
          AND rp.hidden = 0 AND rp.in_trashcan = 0 AND rp.removed = 0 AND rp.archived = 0
          AND rp.timestamp IS NOT NULL
        ORDER BY rp.timestamp DESC
        LIMIT ${limit}`
  );

  let fetched = 0;
  for (const row of rows) {
    if (args.signal?.aborted) break;
    try {
      const uri = await prefetchThumb(db, {
        photoId: row.id,
        imageHash: row.image_hash,
        serverAddress: args.serverAddress,
        accessToken: args.accessToken,
        capBytes: args.capBytes,
        signal: args.signal,
      });
      if (uri) fetched += 1;
    } catch {
      // Best-effort — ignore and continue.
    }
  }
  return fetched;
}

export async function enforceCap(
  db: AppDatabase,
  incomingBytes: number,
  capBytes: number,
  keepPhotoId?: string
): Promise<void> {
  await evictForCap(db, thumbFiles, incomingBytes, capBytes, keepPhotoId);
}
