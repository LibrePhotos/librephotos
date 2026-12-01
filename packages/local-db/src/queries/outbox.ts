import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import type { AppDatabase } from "../types";

export const OUTBOX_MAX_ATTEMPTS = 8;
export const OUTBOX_BACKOFF_MS = 15_000;
export const OUTBOX_MAX_UNCOUNTED_DOUBLINGS = 6;

export type OutboxEntry = {
  id: number;
  created_at: number;
  kind: string;
  payload: string | null;
  state: string;
  attempts: number;
  last_error: string | null;
  next_attempt_at: number | null;
};

export type OutboxCounts = { pending: number; inflight: number; failed: number; rejected: number };

const ENTRY_COLUMNS = sql`id, created_at, kind, payload, state, attempts, last_error, next_attempt_at`;

export async function enqueueOutboxEntry(
  db: AppDatabase,
  kind: string,
  payload: unknown,
  opts: { key?: string; now?: number } = {}
): Promise<number> {
  const now = opts.now ?? Date.now();
  const body = JSON.stringify(opts.key === undefined ? payload : { key: opts.key, payload });
  const insert = db.get<{ id: number } | undefined>(
    sql`INSERT INTO outbox (created_at, kind, payload, state, attempts) VALUES (${now}, ${kind}, ${body}, 'pending', 0)
        RETURNING id`
  );
  if (opts.key === undefined) {
    const row = await insert;
    if (!row) throw new Error("outbox insert returned no id");
    return row.id;
  }
  const [, row] = await db.batch([
    db.run(
      sql`DELETE FROM outbox WHERE kind = ${kind} AND state IN ('pending', 'failed', 'rejected')
          AND json_extract(payload, '$.key') = ${opts.key}`
    ),
    insert,
  ]);
  if (!row) throw new Error("outbox insert returned no id");
  return row.id;
}

export function outboxPayload(entry: Pick<OutboxEntry, "payload">): unknown {
  if (entry.payload == null) return null;
  const value: unknown = JSON.parse(entry.payload);
  if (typeof value === "object" && value !== null && "key" in value && "payload" in value) return value.payload;
  return value;
}

export type OutboxScope = { kind: string; match: Readonly<Record<string, string | number>> };

const FIELD_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

function inScope(scope: OutboxScope | undefined): SQL {
  if (!scope) return sql`1 = 1`;
  const fields = Object.entries(scope.match).map(([field, value]) => {
    if (!FIELD_NAME.test(field)) throw new Error(`not an outbox payload field: ${field}`);
    return sql`json_extract(payload, ${`$.payload.${field}`}) IS ${value}`;
  });
  return sql.join([sql`kind = ${scope.kind}`, sql`json_extract(payload, '$.key') IS NOT NULL`, ...fields], sql` AND `);
}

export async function claimOutboxEntry(
  db: AppDatabase,
  now = Date.now(),
  scope?: OutboxScope
): Promise<OutboxEntry | null> {
  const row = await db.get<OutboxEntry | undefined>(
    sql`UPDATE outbox SET state = 'inflight', inflight_at = ${now}
        WHERE id = (SELECT id FROM outbox
                    WHERE (state = 'pending'
                           OR (state = 'failed' AND attempts < ${OUTBOX_MAX_ATTEMPTS}
                               AND (next_attempt_at IS NULL OR next_attempt_at <= ${now})))
                      AND ${inScope(scope)}
                    ORDER BY id LIMIT 1)
        RETURNING ${ENTRY_COLUMNS}`
  );
  return row ?? null;
}

export async function completeOutboxEntry(db: AppDatabase, id: number): Promise<void> {
  await db.run(sql`DELETE FROM outbox WHERE id = ${id}`);
}

const dropSuperseded = (id: number) =>
  sql`DELETE FROM outbox WHERE id = ${id} AND json_extract(payload, '$.key') IS NOT NULL
      AND EXISTS (SELECT 1 FROM outbox newer WHERE newer.kind = outbox.kind AND newer.id > outbox.id
                  AND json_extract(newer.payload, '$.key') = json_extract(outbox.payload, '$.key'))`;

export async function retryOutboxEntry(
  db: AppDatabase,
  id: number,
  error: string,
  now = Date.now(),
  backoffMs = OUTBOX_BACKOFF_MS,
  opts: { countAttempt?: boolean } = {}
): Promise<void> {
  const counted = opts.countAttempt === false ? 0 : 1;
  const keyed = sql`json_valid(payload) AND json_extract(payload, '$.key') IS NOT NULL`;
  const backoff = sql`COALESCE(CASE WHEN ${keyed} THEN json_extract(payload, '$.backoff') END, 0)`;
  const doublings = counted
    ? sql`MIN(attempts, 10)`
    : sql`MIN(${backoff}, ${OUTBOX_MAX_UNCOUNTED_DOUBLINGS})`;
  const payload = counted
    ? sql`payload`
    : sql`CASE WHEN ${keyed} THEN json_set(payload, '$.backoff', ${backoff} + 1) ELSE payload END`;
  await runBatch(db, [
    dropSuperseded(id),
    sql`UPDATE outbox SET state = 'failed', attempts = attempts + ${counted}, last_error = ${error}, inflight_at = NULL,
          next_attempt_at = ${now} + ${backoffMs} * (1 << ${doublings}), payload = ${payload}
        WHERE id = ${id}`,
  ]);
}

export async function requeueOutboxEntry(db: AppDatabase, id: number): Promise<void> {
  await db.run(sql`UPDATE outbox SET state = 'pending', inflight_at = NULL WHERE id = ${id}`);
}

export async function rejectOutboxEntry(db: AppDatabase, id: number, error: string): Promise<void> {
  await runBatch(db, [
    dropSuperseded(id),
    sql`UPDATE outbox SET state = 'rejected', attempts = attempts + 1, last_error = ${error}, inflight_at = NULL
        WHERE id = ${id}`,
  ]);
}

export async function rewriteOutboxEntry(db: AppDatabase, id: number, payload: unknown, key: string): Promise<boolean> {
  const rows = await db.all<{ id: number }>(
    sql`UPDATE outbox SET payload = ${JSON.stringify({ key, payload })}, state = 'pending', attempts = 0,
          last_error = NULL, next_attempt_at = NULL, inflight_at = NULL
        WHERE id = ${id} AND state <> 'inflight' RETURNING id`
  );
  return rows.length > 0;
}

const stuck = sql`(state = 'rejected' OR (state = 'failed' AND attempts >= ${OUTBOX_MAX_ATTEMPTS}))`;

export async function countStuckOutbox(db: AppDatabase, kind: string): Promise<{ refused: number; gaveUp: number }> {
  const row = await db.get<{ refused: number | null; gave_up: number | null } | undefined>(
    sql`SELECT SUM(state = 'rejected') AS refused, SUM(state = 'failed') AS gave_up FROM outbox
        WHERE kind = ${kind} AND ${stuck}`
  );
  return { refused: row?.refused ?? 0, gaveUp: row?.gave_up ?? 0 };
}

export async function discardStuckOutbox(db: AppDatabase, kind: string): Promise<number> {
  const rows = await db.all<{ id: number }>(sql`DELETE FROM outbox WHERE kind = ${kind} AND ${stuck} RETURNING id`);
  return rows.length;
}

export async function countOutboxWithError(db: AppDatabase, kind: string, error: string): Promise<number> {
  const row = await db.get<{ n: number } | undefined>(
    sql`SELECT COUNT(*) AS n FROM outbox WHERE kind = ${kind} AND state = 'rejected' AND last_error = ${error}`
  );
  return row?.n ?? 0;
}

export async function discardOutboxWithError(db: AppDatabase, kind: string, error: string): Promise<number> {
  const rows = await db.all<{ id: number }>(
    sql`DELETE FROM outbox WHERE kind = ${kind} AND state = 'rejected' AND last_error = ${error} RETURNING id`
  );
  return rows.length;
}

export async function resetInflightOutbox(db: AppDatabase): Promise<number> {
  const rows = await db.all<{ id: number }>(
    sql`UPDATE outbox SET state = 'pending', inflight_at = NULL WHERE state = 'inflight' RETURNING id`
  );
  return rows.length;
}

export async function retryStuckOutbox(db: AppDatabase): Promise<number> {
  const rows = await db.all<{ id: number }>(
    sql`UPDATE outbox SET state = 'pending', attempts = 0, next_attempt_at = NULL
        WHERE state IN ('failed', 'rejected') RETURNING id`
  );
  return rows.length;
}

export async function outboxCounts(db: AppDatabase, kinds?: readonly string[]): Promise<OutboxCounts> {
  const scope = kinds && kinds.length > 0 ? sql`WHERE kind IN (${sql.join(kinds.map((k) => sql`${k}`), sql`, `)})` : sql``;
  const rows = await db.all<{ state: string; c: number }>(
    sql`SELECT state, COUNT(*) AS c FROM outbox ${scope} GROUP BY state`
  );
  const counts: OutboxCounts = { pending: 0, inflight: 0, failed: 0, rejected: 0 };
  for (const r of rows) {
    if (r.state === "pending" || r.state === "inflight" || r.state === "failed" || r.state === "rejected") {
      counts[r.state] = r.c;
    }
  }
  return counts;
}

export function outboxEntries(db: AppDatabase, kinds: readonly string[]): Promise<OutboxEntry[]> {
  return db.all<OutboxEntry>(
    sql`SELECT ${ENTRY_COLUMNS} FROM outbox WHERE kind IN (${sql.join(kinds.map((k) => sql`${k}`), sql`, `)})
        ORDER BY id`
  );
}
