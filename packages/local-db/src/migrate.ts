import { getTableConfig } from "drizzle-orm/sqlite-core";
import migrationsJson from "../migrations/migrations.json";
import { rowsOf, rowsToObjects, type SqlExecutor, type SqlStatement, type SqlValue } from "./executor";
import { META_ACCOUNT, META_LOGOUT_PENDING } from "./queries/app-meta";
import { localMyAlbum, localMyAlbumAsset, localPhotoEdit, outbox, uploadQueue } from "./schema";

export type Migration = { tag: string; statements: string[] };

export const MIGRATIONS: readonly Migration[] = migrationsJson;

export const MIGRATIONS_TABLE = "__local_db_migrations";

export const PRESERVED_TABLES = ["outbox", "upload_queue", "local_my_album", "local_my_album_asset", "local_photo_edit"] as const;

const PRESERVED_COLUMNS: Record<(typeof PRESERVED_TABLES)[number], ReadonlySet<string>> = {
  outbox: new Set(getTableConfig(outbox).columns.map((c) => c.name)),
  upload_queue: new Set(getTableConfig(uploadQueue).columns.map((c) => c.name)),
  local_my_album: new Set(getTableConfig(localMyAlbum).columns.map((c) => c.name)),
  local_my_album_asset: new Set(getTableConfig(localMyAlbumAsset).columns.map((c) => c.name)),
  local_photo_edit: new Set(getTableConfig(localPhotoEdit).columns.map((c) => c.name)),
};

export const PRESERVED_META_KEYS = [META_ACCOUNT, META_LOGOUT_PENDING] as const;

export type MigrationResult = { applied: string[]; wiped: boolean };

const CREATE_BOOKKEEPING = `CREATE TABLE IF NOT EXISTS \`${MIGRATIONS_TABLE}\` (tag TEXT PRIMARY KEY, applied_at INTEGER NOT NULL)`;

function run(sql: string, params: SqlValue[] = []): SqlStatement {
  return { sql, params, method: "run" };
}

function applyStatements(migration: Migration, now: number): SqlStatement[] {
  return [
    ...migration.statements.map((sql) => run(sql)),
    run(`INSERT INTO \`${MIGRATIONS_TABLE}\` (tag, applied_at) VALUES (?, ?)`, [migration.tag, now]),
  ];
}

async function appliedTags(executor: SqlExecutor): Promise<Set<string>> {
  const result = await executor.exec(`SELECT tag FROM \`${MIGRATIONS_TABLE}\``, [], "all");
  return new Set(rowsOf(result).map((row) => String(row[0])));
}

type MigrateOptions = { migrations?: readonly Migration[]; now?: number; onWipe?: (error: unknown) => void };

const running = new WeakMap<SqlExecutor, Promise<MigrationResult>>();

export function runMigrations(executor: SqlExecutor, opts: MigrateOptions = {}): Promise<MigrationResult> {
  const current = running.get(executor);
  if (current) return current;
  const run = migrate(executor, opts).finally(() => running.delete(executor));
  running.set(executor, run);
  return run;
}

async function applyMigration(executor: SqlExecutor, migration: Migration, now: number): Promise<boolean> {
  try {
    await executor.batch(applyStatements(migration, now));
    return true;
  } catch (error) {
    if ((await appliedTags(executor)).has(migration.tag)) return false;
    throw error;
  }
}

async function migrate(executor: SqlExecutor, opts: MigrateOptions): Promise<MigrationResult> {
  const migrations = opts.migrations ?? MIGRATIONS;
  const now = opts.now ?? Date.now();
  try {
    await executor.exec(CREATE_BOOKKEEPING, [], "run");
    const done = await appliedTags(executor);
    const applied: string[] = [];
    for (const migration of migrations) {
      if (done.has(migration.tag)) continue;
      if (await applyMigration(executor, migration, now)) applied.push(migration.tag);
    }
    return { applied, wiped: false };
  } catch (error) {
    opts.onWipe?.(error);
    await wipeAndRebuild(executor, { migrations, now });
    return { applied: migrations.map((m) => m.tag), wiped: true };
  }
}

type SchemaObject = { type: string; name: string };

async function schemaObjects(executor: SqlExecutor): Promise<SchemaObject[]> {
  const result = await executor.exec(
    `SELECT type, name, sql FROM sqlite_master
     WHERE type IN ('table', 'view') AND name NOT LIKE 'sqlite_%'`,
    [],
    "all"
  );
  const objects = rowsToObjects(result).map((row) => ({
    type: String(row.type),
    name: String(row.name),
    sql: typeof row.sql === "string" ? row.sql : "",
  }));
  const virtual = objects.filter((o) => /^CREATE VIRTUAL TABLE/i.test(o.sql)).map((o) => o.name);
  const isShadow = (name: string) => virtual.some((v) => name !== v && name.startsWith(`${v}_`));
  return objects.filter((o) => !isShadow(o.name));
}

async function readRows(executor: SqlExecutor, table: string): Promise<Record<string, SqlValue>[]> {
  try {
    return rowsToObjects(await executor.exec(`SELECT * FROM \`${table}\``, [], "all"));
  } catch {
    return [];
  }
}

async function preservedMeta(executor: SqlExecutor): Promise<SqlStatement[]> {
  const keys = new Set<string>(PRESERVED_META_KEYS);
  const rows = (await readRows(executor, "app_meta")).filter((row) => typeof row.key === "string" && keys.has(row.key));
  return rows.map((row) =>
    run("INSERT OR REPLACE INTO `app_meta` (key, value, updated_at) VALUES (?, ?, ?)", [
      row.key ?? null,
      row.value ?? null,
      row.updated_at ?? null,
    ])
  );
}

function restoreStatements(preserved: { table: (typeof PRESERVED_TABLES)[number]; rows: Record<string, SqlValue>[] }[]): SqlStatement[] {
  return preserved.flatMap(({ table, rows }) => {
    const keep = PRESERVED_COLUMNS[table];
    return rows.flatMap((row) => {
      const cols = Object.keys(row).filter((c) => keep.has(c));
      if (cols.length === 0) return [];
      return [
        run(
          `INSERT OR IGNORE INTO \`${table}\` (${cols.map((c) => `\`${c}\``).join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`,
          cols.map((c) => row[c] ?? null)
        ),
      ];
    });
  });
}

export async function wipeAndRebuild(
  executor: SqlExecutor,
  opts: { migrations?: readonly Migration[]; now?: number } = {}
): Promise<void> {
  const migrations = opts.migrations ?? MIGRATIONS;
  const now = opts.now ?? Date.now();
  const preserved = await Promise.all(PRESERVED_TABLES.map(async (t) => ({ table: t, rows: await readRows(executor, t) })));
  const meta = await preservedMeta(executor);
  const objects = await schemaObjects(executor);

  const drops: SqlStatement[] = [
    ...objects.filter((o) => o.type === "view").map((o) => run(`DROP VIEW IF EXISTS \`${o.name}\``)),
    ...objects.filter((o) => o.type === "table").map((o) => run(`DROP TABLE IF EXISTS \`${o.name}\``)),
  ];
  const rebuild = migrations.flatMap((m) => applyStatements(m, now));
  await executor.batch([...drops, run(CREATE_BOOKKEEPING), ...rebuild, ...meta, ...restoreStatements(preserved)]);
}
