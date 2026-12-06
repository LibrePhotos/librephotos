import { sql } from "drizzle-orm";
import type { AppDatabase } from "../types";

export const THUMB_TOUCH_INTERVAL_MS = 60 * 60 * 1000;

export type ThumbPathRow = { photo_id: string; file_path: string };

export async function clearThumbRows(db: AppDatabase): Promise<string[]> {
  const rows = await db.all<{ file_path: string }>(sql`DELETE FROM thumb_cache WHERE true RETURNING file_path`);
  return rows.map((r) => r.file_path);
}

export async function thumbPathRows(db: AppDatabase): Promise<ThumbPathRow[]> {
  return await db.all<ThumbPathRow>(sql`SELECT photo_id, file_path FROM thumb_cache`);
}

export async function setThumbPath(db: AppDatabase, photoId: string, filePath: string): Promise<void> {
  await db.run(sql`UPDATE thumb_cache SET file_path = ${filePath} WHERE photo_id = ${photoId}`);
}

export async function touchThumbs(db: AppDatabase, photoIds: readonly string[], now: number): Promise<void> {
  if (photoIds.length === 0) return;
  await db.run(
    sql`UPDATE thumb_cache SET last_used = ${now}
        WHERE last_used < ${now - THUMB_TOUCH_INTERVAL_MS}
          AND photo_id IN (${sql.join(
            photoIds.map((id) => sql`${id}`),
            sql`, `
          )})`
  );
}
