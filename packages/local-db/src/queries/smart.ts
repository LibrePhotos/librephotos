import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import type { AppDatabase } from "../types";
import { chunk, inList, BATCH_SIZE } from "../writers";
import { getMeta } from "./app-meta";
import { libraryScope, LIBRARY_ASSET_COLUMNS, VISIBLE_SQL, type LibraryAssetRow, type LibraryScope } from "./library";
import { localSearchFilterSql, type LocalSearchFilter } from "./local-search";
import { recheckDocuments } from "./documents";
import { THINGS_WITH_COUNTS } from "./things";

export type SmartVersion = { model: string; thingsVersion: string };

export type PendingEmbedding = {
  id: string;
  uri: string;
  size_bytes: number | null;
  modified_at: number | null;
  embedding: Uint8Array | null;
};

export type SmartOutcome = "done" | "failed" | "retry";

export type FileVersionOf = { id: string; sizeBytes: number | null; modifiedAt: number | null };

export type EmbeddingResult = FileVersionOf & {
  outcome: SmartOutcome;
  embedding: Uint8Array | null;
  things: readonly string[];
};

export type LocalThing = { thing: string; count: number; cover: LibraryAssetRow };

const SMART_VERSION_KEY = "smart_version";
const CLEAR_STEP = 5000;
const SAME_FILE = sql`e.size_bytes IS la.size_bytes AND e.modified_at IS la.modified_at`;
const PENDING = sql`s.state = 'pending' AND s.shown = 1`;

export async function adoptSmartVersion(db: AppDatabase, version: SmartVersion, now: number = Date.now()): Promise<void> {
  const next = `${version.model}|${version.thingsVersion}`;
  const before = await getMeta(db, SMART_VERSION_KEY);
  if (before === next) return;
  const states = before?.startsWith(`${version.model}|`) ? sql`'done'` : sql`'done', 'failed', 'retry'`;
  await runBatch(db, [
    sql`UPDATE local_asset_smart SET state = 'pending' WHERE state IN (${states})`,
    sql`INSERT INTO app_meta (key, value, updated_at) VALUES (${SMART_VERSION_KEY}, ${next}, ${now})
        ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  ]);
}

export function pendingEmbeddingsSql(model: string, limit: number): SQL {
  return sql`SELECT la.id AS id, la.uri AS uri, la.size_bytes AS size_bytes, la.modified_at AS modified_at,
                    (SELECT e.embedding FROM local_asset_embedding e
                     WHERE e.asset_id = la.id AND e.model = ${model} AND ${SAME_FILE}) AS embedding
             FROM local_asset_smart s CROSS JOIN local_asset la ON la.id = s.asset_id
             WHERE ${PENDING} AND la.uri IS NOT NULL
             ORDER BY s.created_at DESC, s.rowid DESC
             LIMIT ${limit}`;
}

export function pendingEmbeddings(db: AppDatabase, model: string, limit: number): Promise<PendingEmbedding[]> {
  return db.all<PendingEmbedding>(pendingEmbeddingsSql(model, limit));
}

export const COUNT_PENDING_EMBEDDINGS = sql`SELECT COUNT(*) AS count FROM local_asset_smart s WHERE ${PENDING}`;

export function countPendingEmbeddings(db: AppDatabase): Promise<number> {
  return db.get<{ count: number } | undefined>(COUNT_PENDING_EMBEDDINGS).then((row) => row?.count ?? 0);
}

export function sameVersionSql(r: FileVersionOf): SQL {
  return sql`la.id = ${r.id} AND la.size_bytes IS ${r.sizeBytes} AND la.modified_at IS ${r.modifiedAt}
    AND EXISTS (SELECT 1 FROM local_asset_smart s WHERE s.asset_id = la.id)`;
}

function applySql(model: string, r: EmbeddingResult): SQL[] {
  const same = sameVersionSql(r);
  const guard = sql`EXISTS (SELECT 1 FROM local_asset la WHERE ${same})`;
  if (r.outcome === "retry") return [sql`UPDATE local_asset_smart SET state = 'retry' WHERE asset_id = ${r.id} AND ${guard}`];
  const settle = sql`UPDATE local_asset_smart SET state = ${r.outcome}, document_due = document_due + 1 WHERE asset_id = ${r.id} AND ${guard}`;
  const forget = sql`DELETE FROM local_asset_embedding WHERE asset_id = ${r.id} AND ${guard}`;
  const store =
    r.embedding === null
      ? []
      : [
          sql`INSERT INTO local_asset_embedding (asset_id, model, size_bytes, modified_at, embedding)
              SELECT la.id, ${model}, la.size_bytes, la.modified_at, ${r.embedding} FROM local_asset la WHERE ${same}`,
        ];
  return [
    ...(r.embedding !== null || r.outcome === "failed" ? [forget, ...store] : []),
    sql`DELETE FROM local_asset_thing WHERE asset_id = ${r.id} AND ${guard}`,
    sql`INSERT INTO local_asset_thing (asset_id, position, thing, created_at)
        SELECT la.id, j.key, j.value, la.created_at FROM local_asset la, json_each(${JSON.stringify(r.things)}) j WHERE ${same}`,
    settle,
  ];
}

export async function applyEmbeddings(db: AppDatabase, model: string, results: readonly EmbeddingResult[]): Promise<void> {
  await runBatch(db, results.flatMap((r) => applySql(model, r)));
}

export async function retryEmbeddings(db: AppDatabase, rootId: string): Promise<number> {
  const rows = await db.all<{ asset_id: string }>(
    sql`UPDATE local_asset_smart SET state = 'pending'
        WHERE state = 'retry'
          AND EXISTS (SELECT 1 FROM local_album_asset laa WHERE laa.album_id = ${rootId} AND laa.asset_id = local_asset_smart.asset_id)
        RETURNING asset_id`
  );
  return rows.length;
}

export async function emptyTable(db: AppDatabase, name: string): Promise<void> {
  const table = sql.identifier(name);
  const schema = await db.all<{ sql: string }>(
    sql`SELECT sql FROM sqlite_master WHERE tbl_name = ${name} AND sql IS NOT NULL ORDER BY type = 'table' DESC`
  );
  await runBatch(db, [
    sql`DELETE FROM ${table} WHERE rowid = (SELECT MAX(rowid) FROM ${table})`,
    sql`DROP TABLE ${table}`,
    ...schema.map((s) => sql.raw(s.sql)),
  ]);
}

export async function clearEmbeddings(db: AppDatabase): Promise<void> {
  const some = sql`rowid IN (SELECT rowid FROM local_asset_smart WHERE state <> 'pending' LIMIT ${CLEAR_STEP})`;
  for (let reset = CLEAR_STEP; reset === CLEAR_STEP; ) {
    reset = (await db.all(sql`UPDATE local_asset_smart SET state = 'pending' WHERE ${some} RETURNING 1 AS n`)).length;
  }
  await emptyTable(db, "local_asset_thing");
  await emptyTable(db, "local_asset_embedding");
  await recheckDocuments(db);
}

export async function smartCandidates(
  db: AppDatabase,
  ids: readonly string[],
  opts: LibraryScope & { filter?: LocalSearchFilter } = {}
): Promise<LibraryAssetRow[]> {
  const rows = new Map<string, LibraryAssetRow>();
  for (const batch of chunk(ids, BATCH_SIZE)) {
    const found = await db.all<LibraryAssetRow>(
      sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_asset la
          WHERE la.id IN (${inList(batch)})
            AND EXISTS (SELECT 1 FROM local_asset_embedding e WHERE e.asset_id = la.id AND ${SAME_FILE})
            AND ${libraryScope(opts)} AND ${VISIBLE_SQL} AND ${localSearchFilterSql(opts.filter)}`
    );
    for (const row of found) rows.set(row.id, row);
  }
  return ids.flatMap((id) => rows.get(id) ?? []);
}

type ThingRow = LibraryAssetRow & { thing: string; thing_count: number };

export const LOCAL_THINGS = sql`WITH RECURSIVE ${THINGS_WITH_COUNTS},
    covers(thing, n, asset_id) AS MATERIALIZED (
      SELECT c.thing, c.n, (SELECT t.asset_id FROM local_asset_thing t JOIN local_asset_smart s ON s.asset_id = t.asset_id
                       WHERE t.thing = c.thing AND s.shown = 1
                       ORDER BY t.created_at DESC, t.asset_id DESC LIMIT 1)
      FROM thing_counts c WHERE c.n > 0)
  SELECT ${LIBRARY_ASSET_COLUMNS}, c.thing AS thing, c.n AS thing_count
  FROM covers c CROSS JOIN local_asset la ON la.id = c.asset_id
  ORDER BY thing_count DESC, c.thing`;

export async function localThings(db: AppDatabase): Promise<LocalThing[]> {
  const rows = await db.all<ThingRow>(LOCAL_THINGS);
  return rows.map(({ thing, thing_count: count, ...cover }) => ({ thing, count, cover }));
}

export async function localAssetThings(db: AppDatabase, uri: string): Promise<string[]> {
  const rows = await db.all<{ thing: string }>(
    sql`SELECT t.thing AS thing FROM local_asset la
        JOIN local_asset_embedding e ON e.asset_id = la.id AND ${SAME_FILE}
        JOIN local_asset_thing t ON t.asset_id = la.id
        WHERE la.uri = ${uri}
        ORDER BY t.position`
  );
  return rows.map((r) => r.thing);
}
