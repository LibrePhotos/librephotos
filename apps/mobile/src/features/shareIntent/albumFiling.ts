import { sql } from "drizzle-orm";
import { z } from "zod";
import { MAX_ATTEMPTS, setMeta, type AppDatabase } from "@librephotos/local-db";
import { parseJson } from "@/lib/guards";

export const FILING_PREFIX = "share_album_filing:";
export const FILING_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type AlbumTarget = { id: number; title: string } | { id: null; title: string };

export type AlbumFiler = {
  addToAlbum(albumId: number, title: string, photoIds: string[], imageHashes: string[]): Promise<unknown>;
  createAlbum(title: string, photoIds: string[]): Promise<unknown>;
};

const FilingSchema = z.object({
  albumId: z.number().int().positive().nullable(),
  title: z.string().min(1),
  assetIds: z.array(z.string()).min(1),
  createdAt: z.number(),
});
type Filing = z.infer<typeof FilingSchema>;

type AssetRow = {
  asset_id: string;
  state: string | null;
  attempts: number | null;
  photo_id: string | null;
  image_hash: string | null;
};

export type AssetOutcome = { kind: "filed"; photoId: string; imageHash: string } | { kind: "dropped" } | { kind: "waiting" };

export async function rememberAlbumFiling(
  db: AppDatabase,
  target: AlbumTarget,
  assetIds: string[],
  now = Date.now()
): Promise<void> {
  if (assetIds.length === 0) return;
  const filing: Filing = { albumId: target.id, title: target.title, assetIds, createdAt: now };
  await setMeta(db, `${FILING_PREFIX}${now}:${Math.random().toString(36).slice(2)}`, JSON.stringify(filing), now);
}

export function outcomeOf(row: AssetRow): AssetOutcome {
  if (row.state === null) return { kind: "dropped" };
  if (row.state === "done" || row.state === "skipped_exists") {
    return row.photo_id ? { kind: "filed", photoId: row.photo_id, imageHash: row.image_hash ?? "" } : { kind: "waiting" };
  }
  if (row.state === "failed" && (row.attempts ?? 0) >= MAX_ATTEMPTS) return { kind: "dropped" };
  return { kind: "waiting" };
}

async function assetRows(db: AppDatabase, assetIds: string[]): Promise<AssetRow[]> {
  return await db.all<AssetRow>(
    sql`SELECT j.value AS asset_id, uq.state AS state, uq.attempts AS attempts,
               COALESCE(uq.server_photo_id,
                        (SELECT rp.id FROM remote_photo rp
                         WHERE rp.image_hash IN (la.uploaded_hash, la.hash) LIMIT 1)) AS photo_id,
               COALESCE(la.uploaded_hash, la.hash) AS image_hash
        FROM json_each(${JSON.stringify(assetIds)}) j
        LEFT JOIN local_asset la ON la.id = j.value
        LEFT JOIN upload_queue uq ON uq.asset_id = la.id`
  );
}

async function claim(db: AppDatabase, key: string): Promise<boolean> {
  const rows = await db.all<{ key: string }>(sql`DELETE FROM app_meta WHERE key = ${key} RETURNING key`);
  return rows.length > 0;
}

function parsedFiling(value: string | null): Filing | null {
  try {
    const parsed = FilingSchema.safeParse(parseJson(value ?? ""));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function fileOne(db: AppDatabase, key: string, filing: Filing, filer: AlbumFiler, now: number): Promise<boolean> {
  const outcomes = (await assetRows(db, filing.assetIds)).map(outcomeOf);
  const expired = now - filing.createdAt > FILING_MAX_AGE_MS;
  if (!expired && outcomes.some((outcome) => outcome.kind === "waiting")) return false;
  if (!(await claim(db, key))) return false;
  const photos = outcomes.flatMap((outcome) => (outcome.kind === "filed" ? [outcome] : []));
  if (photos.length === 0) return false;
  const photoIds = [...new Set(photos.map((photo) => photo.photoId))];
  if (filing.albumId === null) {
    await filer.createAlbum(filing.title, photoIds);
  } else {
    const hashes = photoIds.map((id) => photos.find((photo) => photo.photoId === id)?.imageHash ?? "");
    await filer.addToAlbum(filing.albumId, filing.title, photoIds, hashes);
  }
  return true;
}

let running: Promise<number> = Promise.resolve(0);

export function fileSharedUploads(db: AppDatabase, filer: AlbumFiler, now = Date.now()): Promise<number> {
  const run = running.then(async () => {
    const rows = await db.all<{ key: string; value: string | null }>(
      sql`SELECT key, value FROM app_meta WHERE substr(key, 1, ${FILING_PREFIX.length}) = ${FILING_PREFIX} ORDER BY key`
    );
    let filed = 0;
    for (const row of rows) {
      const filing = parsedFiling(row.value);
      if (filing === null) {
        await claim(db, row.key);
        continue;
      }
      if (await fileOne(db, row.key, filing, filer, now)) filed += 1;
    }
    return filed;
  });
  running = run.catch(() => 0);
  return run;
}

export async function filingSignal(db: AppDatabase): Promise<string> {
  const row = await db.get<{ filings: number; settled: number; photos: number }>(
    sql`SELECT (SELECT COUNT(*) FROM app_meta WHERE substr(key, 1, ${FILING_PREFIX.length}) = ${FILING_PREFIX}) AS filings,
               (SELECT COUNT(*) FROM upload_queue WHERE state IN ('done', 'skipped_exists', 'failed')) AS settled,
               (SELECT COUNT(*) FROM remote_photo) AS photos`
  );
  return row.filings === 0 ? "" : `${row.filings}:${row.settled}:${row.photos}`;
}
