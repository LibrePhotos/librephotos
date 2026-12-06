import { DatabaseSync } from "node:sqlite";
import {
  createDatabase,
  MIGRATIONS,
  MIGRATIONS_TABLE,
  type AppDatabase,
  type SqlExecutor,
  type SqlResult,
  type SqlStatement,
  type SqlValue,
} from "@librephotos/local-db";

function execute(sqlite: DatabaseSync, { sql, params, method }: SqlStatement): SqlResult {
  const stmt = sqlite.prepare(sql);
  const columns = stmt.columns().map(c => c.name);
  if (columns.length === 0) {
    const info = stmt.run(...params);
    return { rows: method === "get" ? undefined : [], changes: Number(info.changes), lastInsertRowId: Number(info.lastInsertRowid) };
  }
  const rows: SqlValue[][] = stmt.all(...params).map(r => columns.map(c => r[c] ?? null));
  if (method === "get") return { columns, rows: rows[0] };
  return method === "run" ? { rows: [] } : { columns, rows };
}

export type NodeDb = { db: AppDatabase; sqlite: DatabaseSync; rows(sql: string, ...params: SqlValue[]): Record<string, unknown>[] };

const tick = () => new Promise<void>(resolve => setImmediate(resolve));

export function createNodeDb(): NodeDb {
  const sqlite = new DatabaseSync(":memory:");
  sqlite.exec(`CREATE TABLE IF NOT EXISTS \`${MIGRATIONS_TABLE}\` (tag TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`);
  for (const m of MIGRATIONS) {
    for (const s of m.statements) sqlite.exec(s);
    sqlite.prepare(`INSERT INTO \`${MIGRATIONS_TABLE}\` (tag, applied_at) VALUES (?, ?)`).run(m.tag, 0);
  }
  const executor: SqlExecutor = {
    async exec(sql, params, method) {
      await tick();
      return execute(sqlite, { sql, params, method });
    },
    async batch(statements) {
      await tick();
      sqlite.exec("BEGIN IMMEDIATE");
      try {
        const out = statements.map(s => execute(sqlite, s));
        sqlite.exec("COMMIT");
        return out;
      } catch (e) {
        sqlite.exec("ROLLBACK");
        throw e;
      }
    },
  };
  return {
    db: createDatabase(executor),
    sqlite,
    rows: (sql, ...params) => sqlite.prepare(sql).all(...params).map(r => ({ ...r })),
  };
}

export async function settle(rounds = 80): Promise<void> {
  for (let i = 0; i < rounds; i++) await tick();
}

let shared: NodeDb | null = null;

export function sharedNodeDb(): NodeDb {
  shared ??= createNodeDb();
  return shared;
}
