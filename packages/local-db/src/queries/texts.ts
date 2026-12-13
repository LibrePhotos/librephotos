import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import { isArray, parseJson } from "../guards";
import type { AppDatabase } from "../types";
import { getMeta } from "./app-meta";
import { recheckDocuments } from "./documents";
import { emptyTable, sameVersionSql, type FileVersionOf, type SmartOutcome } from "./smart";

export type PendingText = { id: string; uri: string; size_bytes: number | null; modified_at: number | null };

export type TextBlock = { text: string; box: [number, number][] };

export type FoundText = { text: string; blocks: readonly TextBlock[]; textArea: number };

export type TextResult = FileVersionOf & { outcome: SmartOutcome; found: FoundText | null };

const TEXT_VERSION_KEY = "text_version";
const CLEAR_STEP = 5000;
const PENDING = sql`s.text_state = 'pending' AND s.shown = 1`;
const WORD_ENDINGS = ["", "s", "es", "e", "en", "n", "er"] as const;

export async function adoptTextVersion(db: AppDatabase, model: string, now: number = Date.now()): Promise<void> {
  if ((await getMeta(db, TEXT_VERSION_KEY)) === model) return;
  await runBatch(db, [
    sql`UPDATE local_asset_smart SET text_state = 'pending' WHERE text_state IN ('done', 'failed', 'retry')`,
    sql`INSERT INTO app_meta (key, value, updated_at) VALUES (${TEXT_VERSION_KEY}, ${model}, ${now})
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ]);
}

export function pendingTextsSql(limit: number): SQL {
  return sql`SELECT la.id AS id, la.uri AS uri, la.size_bytes AS size_bytes, la.modified_at AS modified_at
             FROM local_asset_smart s CROSS JOIN local_asset la ON la.id = s.asset_id
             WHERE ${PENDING} AND la.uri IS NOT NULL
             ORDER BY s.created_at DESC, s.rowid DESC
             LIMIT ${limit}`;
}

export function pendingTexts(db: AppDatabase, limit: number): Promise<PendingText[]> {
  return db.all<PendingText>(pendingTextsSql(limit));
}

export const COUNT_PENDING_TEXTS = sql`SELECT COUNT(*) AS count FROM local_asset_smart s WHERE ${PENDING}`;

export function countPendingTexts(db: AppDatabase): Promise<number> {
  return db.get<{ count: number } | undefined>(COUNT_PENDING_TEXTS).then((row) => row?.count ?? 0);
}

function applySql(r: TextResult): SQL[] {
  const same = sameVersionSql(r);
  const guard = sql`EXISTS (SELECT 1 FROM local_asset la WHERE ${same})`;
  if (r.outcome === "retry") return [sql`UPDATE local_asset_smart SET text_state = 'retry' WHERE asset_id = ${r.id} AND ${guard}`];
  const store =
    r.found === null || r.found.blocks.length === 0
      ? []
      : [
          sql`INSERT INTO local_asset_text (asset_id, size_bytes, modified_at, text, blocks, text_area)
              SELECT la.id, la.size_bytes, la.modified_at, ${r.found.text}, ${JSON.stringify(r.found.blocks)}, ${r.found.textArea}
              FROM local_asset la WHERE ${same}`,
        ];
  return [
    sql`DELETE FROM local_asset_text WHERE asset_id = ${r.id} AND ${guard}`,
    ...store,
    sql`UPDATE local_asset_smart SET text_state = ${r.outcome}, document_due = document_due + 1 WHERE asset_id = ${r.id} AND ${guard}`,
  ];
}

export async function applyTexts(db: AppDatabase, results: readonly TextResult[]): Promise<void> {
  await runBatch(db, results.flatMap(applySql));
}

export async function retryTexts(db: AppDatabase, rootId: string): Promise<number> {
  const rows = await db.all<{ asset_id: string }>(
    sql`UPDATE local_asset_smart SET text_state = 'pending'
        WHERE text_state = 'retry'
          AND EXISTS (SELECT 1 FROM local_album_asset laa WHERE laa.album_id = ${rootId} AND laa.asset_id = local_asset_smart.asset_id)
        RETURNING asset_id`
  );
  return rows.length;
}

export async function clearTexts(db: AppDatabase): Promise<void> {
  const some = sql`rowid IN (SELECT rowid FROM local_asset_smart WHERE text_state IN ('done', 'failed', 'retry') LIMIT ${CLEAR_STEP})`;
  for (let reset = CLEAR_STEP; reset === CLEAR_STEP; ) {
    reset = (await db.all(sql`UPDATE local_asset_smart SET text_state = 'pending' WHERE ${some} RETURNING 1 AS n`)).length;
  }
  await emptyTable(db, "local_text_fts");
  await emptyTable(db, "local_asset_text");
  await recheckDocuments(db);
}

const isCorner = (value: unknown): value is [number, number] =>
  isArray(value) && value.length === 2 && value.every((at) => typeof at === "number");

const isTextBlock = (value: unknown): value is TextBlock =>
  typeof value === "object" &&
  value !== null &&
  "text" in value &&
  typeof value.text === "string" &&
  "box" in value &&
  isArray(value.box) &&
  value.box.every(isCorner);

export async function localAssetTextBlocks(db: AppDatabase, uri: string, modifiedAt: number): Promise<TextBlock[]> {
  const row = await db.get<{ blocks: string } | undefined>(
    sql`SELECT t.blocks AS blocks FROM local_asset la
        JOIN local_asset_text t ON t.asset_id = la.id AND t.size_bytes IS la.size_bytes AND t.modified_at IS la.modified_at
        WHERE la.uri = ${uri} AND t.modified_at = ${modifiedAt}`
  );
  if (!row) return [];
  const blocks = parseJson(row.blocks);
  return isArray(blocks) ? blocks.filter(isTextBlock) : [];
}

export function wordEndingsMatch(word: string): string {
  return WORD_ENDINGS.map((end) => `"${word}${end}"`).join(" OR ");
}

export function rowsWithWordInPictureSql(word: string): SQL {
  return sql`SELECT x.rowid FROM local_text_fts f CROSS JOIN local_asset_text t ON t.seq = f.rowid
             CROSS JOIN local_asset x ON x.id = t.asset_id AND t.size_bytes IS x.size_bytes AND t.modified_at IS x.modified_at
             WHERE f.text MATCH ${wordEndingsMatch(word)}`;
}
