import { sql } from "drizzle-orm";
import { runBatch } from "../batch";
import { FINGERPRINT_PENDING, HASH_STATE_RETRY, HASH_STATE_UNREADABLE, PHASH_STATE_FAILED, PHASH_STATE_RETRY } from "../schema";
import type { AppDatabase } from "../types";
import { chunk, inList, BATCH_SIZE } from "../writers";
import { libraryScope, type FileVersion } from "./library";

export type PendingFingerprint = {
  id: string;
  uri: string;
  type: string | null;
  size_bytes: number | null;
  modified_at: number | null;
  needs_md5: number;
  needs_phash: number;
};

export function pendingFingerprints(db: AppDatabase, limit: number): Promise<PendingFingerprint[]> {
  return db.all<PendingFingerprint>(
    sql`SELECT la.id AS id, la.uri AS uri, la.type AS type, la.size_bytes AS size_bytes, la.modified_at AS modified_at,
               (la.md5 IS NULL AND la.hash_state IS NULL) AS needs_md5,
               (la.phash IS NULL AND la.phash_state IS NULL AND la.type IN ('image', 'raw')) AS needs_phash
        FROM local_asset la
        WHERE (${sql.raw(FINGERPRINT_PENDING)}) AND la.uri IS NOT NULL AND ${libraryScope({})}
        ORDER BY needs_md5 DESC, la.modified_at DESC LIMIT ${limit}`
  );
}

export type FingerprintResult = {
  path: string;
  md5?: string;
  md5Failed?: boolean;
  md5Retry?: boolean;
  phash?: string;
  phashFailed?: boolean;
  phashRetry?: boolean;
};

function sameFile(path: string, claimed: ReadonlyMap<string, FileVersion> | undefined) {
  const v = claimed?.get(path);
  return v ? sql` AND size_bytes IS ${v.size_bytes} AND modified_at IS ${v.modified_at}` : sql``;
}

export async function setFingerprints(
  db: AppDatabase,
  results: readonly FingerprintResult[],
  now = Date.now(),
  claimed?: ReadonlyMap<string, FileVersion>
): Promise<void> {
  const statements = results.flatMap((r) => {
    const out = [];
    if (r.md5 !== undefined) {
      out.push(
        sql`UPDATE local_asset SET md5 = ${r.md5}, hashed_at = ${now}, hash_state = NULL
            WHERE uri = ${r.path}${sameFile(r.path, claimed)}`
      );
    } else if (r.md5Failed || r.md5Retry) {
      const state = r.md5Retry ? HASH_STATE_RETRY : HASH_STATE_UNREADABLE;
      out.push(sql`UPDATE local_asset SET hash_state = ${state} WHERE uri = ${r.path} AND md5 IS NULL${sameFile(r.path, claimed)}`);
    }
    if (r.phash !== undefined) {
      out.push(sql`UPDATE local_asset SET phash = ${r.phash}, phash_state = NULL WHERE uri = ${r.path}${sameFile(r.path, claimed)}`);
    } else if (r.phashFailed || r.phashRetry) {
      const state = r.phashRetry ? PHASH_STATE_RETRY : PHASH_STATE_FAILED;
      out.push(sql`UPDATE local_asset SET phash_state = ${state} WHERE uri = ${r.path} AND phash IS NULL${sameFile(r.path, claimed)}`);
    }
    return out;
  });
  for (const batch of chunk(statements, BATCH_SIZE)) await runBatch(db, batch);
}

export async function markFingerprintUnreadable(
  db: AppDatabase,
  paths: readonly string[],
  claimed?: ReadonlyMap<string, FileVersion>
): Promise<void> {
  for (const batch of chunk(paths, BATCH_SIZE)) {
    await runBatch(
      db,
      batch.map(
        (path) =>
          sql`UPDATE local_asset SET hash_state = CASE WHEN md5 IS NULL THEN ${HASH_STATE_UNREADABLE} ELSE hash_state END,
                phash_state = CASE WHEN phash IS NULL THEN ${PHASH_STATE_FAILED} ELSE phash_state END
              WHERE uri = ${path}${sameFile(path, claimed)}`
      )
    );
  }
}

export async function fillServerHashes(db: AppDatabase, userId: number, uris?: readonly string[]): Promise<number> {
  const hash = sql`md5 || ${String(userId)}`;
  const base = sql`UPDATE local_asset SET hash = ${hash}, hashed_at = COALESCE(hashed_at, ${Date.now()})
                   WHERE md5 IS NOT NULL AND hash IS NOT ${hash} AND uri IS NOT NULL`;
  if (uris === undefined) {
    const rows = await db.all<{ id: string }>(sql`${base} RETURNING id`);
    return rows.length;
  }
  let changed = 0;
  for (const batch of chunk(uris, 500)) {
    const rows = await db.all<{ id: string }>(sql`${base} AND uri IN (${inList(batch)}) RETURNING id`);
    changed += rows.length;
  }
  return changed;
}

export async function retryFingerprints(db: AppDatabase): Promise<void> {
  await db.batch([
    db.run(sql`UPDATE local_asset SET phash_state = NULL WHERE phash_state = ${PHASH_STATE_RETRY}`),
    db.run(sql`UPDATE local_asset SET hash_state = NULL WHERE hash_state = ${HASH_STATE_RETRY} AND md5 IS NULL`),
  ]);
}
