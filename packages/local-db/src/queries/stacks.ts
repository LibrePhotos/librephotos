import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import type { AppDatabase } from "../types";
import { chunk } from "../writers";
import { LIBRARY_ASSET_COLUMNS, libraryScope, VISIBLE_SQL, type LibraryAssetRow } from "./library";

export type StackCandidate = {
  id: string;
  uri: string;
  type: string | null;
  created_at: number | null;
  taken_at: string | null;
  subsec: string | null;
  camera_model: string | null;
  serial_number: string | null;
  image_number: number | null;
  burst_mode: number | null;
  continuous_drive: number | null;
  sequence_number: number | null;
  added_at: number | null;
  md5: string | null;
};

export function stackCandidates(db: AppDatabase): Promise<StackCandidate[]> {
  return db.all<StackCandidate>(
    sql`SELECT la.id AS id, la.uri AS uri, la.type AS type, la.created_at AS created_at, la.taken_at AS taken_at,
               la.subsec AS subsec, la.camera_model AS camera_model, la.serial_number AS serial_number,
               la.image_number AS image_number, la.burst_mode AS burst_mode, la.continuous_drive AS continuous_drive,
               la.sequence_number AS sequence_number, la.added_at AS added_at, la.md5 AS md5
        FROM local_asset la
        WHERE la.uri IS NOT NULL AND ${VISIBLE_SQL} AND ${libraryScope({})}`
  );
}

export type VariantLink = { assetId: string; mainId: string };
export type StackPlan = { id: string; kind: string; primaryId: string; members: readonly string[] };
export type StackLayout = { variants: readonly VariantLink[]; stacks: readonly StackPlan[] };

export async function storedStackLayout(db: AppDatabase): Promise<StackLayout> {
  const [variants, stacks, members] = await db.batch([
    db.all<{ asset_id: string; main_id: string }>(sql`SELECT asset_id, main_id FROM local_variant`),
    db.all<{ id: string; kind: string; primary_id: string }>(sql`SELECT id, kind, primary_id FROM local_stack`),
    db.all<{ asset_id: string; stack_id: string; position: number }>(
      sql`SELECT asset_id, stack_id, position FROM local_stack_member ORDER BY stack_id, position`
    ),
  ]);
  const byStack = new Map<string, string[]>();
  for (const m of members) {
    const list = byStack.get(m.stack_id) ?? [];
    list.push(m.asset_id);
    byStack.set(m.stack_id, list);
  }
  return {
    variants: variants.map((v) => ({ assetId: v.asset_id, mainId: v.main_id })),
    stacks: stacks.map((s) => ({ id: s.id, kind: s.kind, primaryId: s.primary_id, members: byStack.get(s.id) ?? [] })),
  };
}

const ROWS_PER_INSERT = 300;

const sameStack = (a: StackPlan, b: StackPlan) =>
  a.kind === b.kind && a.primaryId === b.primaryId && a.members.length === b.members.length && a.members.every((m, i) => b.members[i] === m);

export function stackLayoutChanges(before: StackLayout, after: StackLayout): SQL[] {
  const out: SQL[] = [];
  const oldVariant = new Map(before.variants.map((v) => [v.assetId, v.mainId]));
  const newVariant = new Map(after.variants.map((v) => [v.assetId, v.mainId]));
  const goneVariants = [...oldVariant.keys()].filter((id) => !newVariant.has(id));
  const putVariants = after.variants.filter((v) => oldVariant.get(v.assetId) !== v.mainId);
  for (const ids of chunk(goneVariants, ROWS_PER_INSERT)) {
    out.push(sql`DELETE FROM local_variant WHERE asset_id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`);
  }
  for (const rows of chunk(putVariants, ROWS_PER_INSERT)) {
    out.push(
      sql`INSERT OR REPLACE INTO local_variant (asset_id, main_id)
          VALUES ${sql.join(rows.map((v) => sql`(${v.assetId}, ${v.mainId})`), sql`, `)}`
    );
  }
  const oldStacks = new Map(before.stacks.map((s) => [s.id, s]));
  const newStacks = new Map(after.stacks.map((s) => [s.id, s]));
  const goneStacks = before.stacks.filter((s) => {
    const next = newStacks.get(s.id);
    return next === undefined || !sameStack(s, next);
  });
  const putStacks = after.stacks.filter((s) => {
    const prev = oldStacks.get(s.id);
    return prev === undefined || !sameStack(s, prev);
  });
  for (const stacks of chunk(goneStacks, ROWS_PER_INSERT)) {
    const ids = sql.join(stacks.map((s) => sql`${s.id}`), sql`, `);
    out.push(sql`DELETE FROM local_stack_member WHERE stack_id IN (${ids})`, sql`DELETE FROM local_stack WHERE id IN (${ids})`);
  }
  const members = putStacks.flatMap((s) => s.members.map((assetId, position) => ({ assetId, stackId: s.id, position })));
  for (const ids of chunk(members.map((m) => m.assetId), ROWS_PER_INSERT)) {
    out.push(sql`DELETE FROM local_stack_member WHERE asset_id IN (${sql.join(ids.map((id) => sql`${id}`), sql`, `)})`);
  }
  for (const stacks of chunk(putStacks, ROWS_PER_INSERT)) {
    out.push(
      sql`INSERT OR REPLACE INTO local_stack (id, kind, primary_id, photo_count)
          VALUES ${sql.join(stacks.map((s) => sql`(${s.id}, ${s.kind}, ${s.primaryId}, ${s.members.length})`), sql`, `)}`
    );
  }
  for (const rows of chunk(members, ROWS_PER_INSERT)) {
    out.push(
      sql`INSERT INTO local_stack_member (asset_id, stack_id, position)
          VALUES ${sql.join(rows.map((m) => sql`(${m.assetId}, ${m.stackId}, ${m.position})`), sql`, `)}`
    );
  }
  return out;
}

export async function writeStackLayout(db: AppDatabase, before: StackLayout, after: StackLayout): Promise<number> {
  const statements = stackLayoutChanges(before, after);
  await runBatch(db, statements);
  return statements.length;
}

export function stackMembersOf(db: AppDatabase, assetId: string): Promise<(LibraryAssetRow & { stack_kind: string })[]> {
  return db.all(
    sql`SELECT ${LIBRARY_ASSET_COLUMNS}, s.kind AS stack_kind
        FROM local_stack_member mine
        JOIN local_stack s ON s.id = mine.stack_id
        JOIN local_stack_member m ON m.stack_id = s.id
        JOIN local_asset la ON la.id = m.asset_id
        WHERE mine.asset_id = ${assetId} AND ${VISIBLE_SQL}
        ORDER BY m.position`
  );
}

export function formatGroupOf(db: AppDatabase, assetId: string): Promise<LibraryAssetRow[]> {
  const main = sql`COALESCE((SELECT main_id FROM local_variant WHERE asset_id = ${assetId}), ${assetId})`;
  return db.all(
    sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_asset la
        WHERE (la.id = ${main} OR la.id IN (SELECT v.asset_id FROM local_variant v WHERE v.main_id = ${main})) AND ${VISIBLE_SQL}
        ORDER BY la.id <> ${main}, la.uri`
  );
}
