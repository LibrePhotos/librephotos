import { sql } from "drizzle-orm";
import type { AppDatabase } from "../types";
import { chunk, inList } from "../writers";
import { LIBRARY_ASSET_COLUMNS, libraryScope, VISIBLE_SQL, type LibraryAssetRow } from "./library";

export type DuplicateCandidate = LibraryAssetRow & {
  phash: string | null;
  format: string | null;
  camera: string | null;
  taken_at: string | null;
};

export function duplicateCandidates(db: AppDatabase): Promise<DuplicateCandidate[]> {
  return db.all<DuplicateCandidate>(
    sql`SELECT ${LIBRARY_ASSET_COLUMNS}, la.phash AS phash, la.format AS format, la.camera AS camera, la.taken_at AS taken_at
        FROM local_asset la
        WHERE la.uri IS NOT NULL AND (la.md5 IS NOT NULL OR la.phash IS NOT NULL)
          AND NOT EXISTS (SELECT 1 FROM local_variant v WHERE v.asset_id = la.id)
          AND ${VISIBLE_SQL} AND ${libraryScope({})}`
  );
}

export function duplicateCopiesOf(db: AppDatabase, assetId: string): Promise<LibraryAssetRow[]> {
  return db.all<LibraryAssetRow>(
    sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_asset la
        WHERE la.md5 = (SELECT md5 FROM local_asset WHERE id = ${assetId}) AND la.id <> ${assetId}
          AND la.uri IS NOT NULL AND ${VISIBLE_SQL}
        ORDER BY la.uri`
  );
}

export async function dismissedDuplicateGroups(db: AppDatabase): Promise<Set<string>> {
  const rows = await db.all<{ group_key: string }>(sql`SELECT group_key FROM local_duplicate_dismissal`);
  return new Set(rows.map((r) => r.group_key));
}

export async function dismissDuplicateGroup(db: AppDatabase, keys: readonly string[], now = Date.now()): Promise<void> {
  for (const part of chunk(keys, 200)) {
    const values = sql.join(
      part.map((k) => sql`(${k}, ${now})`),
      sql`, `
    );
    await db.run(
      sql`INSERT INTO local_duplicate_dismissal (group_key, dismissed_at) VALUES ${values}
          ON CONFLICT (group_key) DO UPDATE SET dismissed_at = excluded.dismissed_at`
    );
  }
}

export async function undismissDuplicateGroups(db: AppDatabase, groupKeys: readonly string[]): Promise<void> {
  for (const keys of chunk(groupKeys, 500)) {
    await db.run(sql`DELETE FROM local_duplicate_dismissal WHERE group_key IN (${inList(keys)})`);
  }
}
