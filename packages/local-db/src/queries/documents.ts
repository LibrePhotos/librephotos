import { sql } from "drizzle-orm";
import { runBatch } from "../batch";
import { isDocument } from "../documents";
import type { AppDatabase } from "../types";

type DueRow = { id: string; due: number; text: string | null; text_area: number | null; things: string };

export const DOCUMENTS_DUE = sql`FROM local_asset_smart s INDEXED BY idx_local_asset_smart_document_due WHERE s.document_due > 0`;

export async function classifyDocuments(db: AppDatabase, limit = 200): Promise<number> {
  const rows = await db.all<DueRow>(
    sql`SELECT s.asset_id AS id, s.document_due AS due,
               t.text AS text, t.text_area AS text_area,
               (SELECT json_group_array(h.thing) FROM local_asset_thing h WHERE h.asset_id = s.asset_id) AS things
        FROM (SELECT s.asset_id, s.document_due ${DOCUMENTS_DUE} LIMIT ${limit}) s
        LEFT JOIN local_asset la ON la.id = s.asset_id
        LEFT JOIN local_asset_text t ON t.asset_id = la.id AND t.size_bytes IS la.size_bytes AND t.modified_at IS la.modified_at`
  );
  if (rows.length === 0) return 0;
  await runBatch(
    db,
    rows.flatMap((r) => {
      const things: unknown = JSON.parse(r.things);
      const value = isDocument({
        text: r.text,
        textArea: r.text_area,
        things: Array.isArray(things) ? things.filter((t): t is string => typeof t === "string") : [],
      });
      const unchanged = sql`s.asset_id = ${r.id} AND s.document_due = ${r.due}`;
      return [
        value
          ? sql`INSERT OR IGNORE INTO local_document (asset_id) SELECT s.asset_id FROM local_asset_smart s WHERE ${unchanged}`
          : sql`DELETE FROM local_document WHERE asset_id IN (SELECT s.asset_id FROM local_asset_smart s WHERE ${unchanged})`,
        sql`UPDATE local_asset_smart AS s SET document_due = 0 WHERE ${unchanged}`,
      ];
    })
  );
  return rows.length;
}

export async function recheckDocuments(db: AppDatabase): Promise<void> {
  await runBatch(db, [
    sql`UPDATE local_asset_smart SET document_due = document_due + 1
        WHERE asset_id IN (SELECT d.asset_id FROM local_document d UNION ALL SELECT s.asset_id ${DOCUMENTS_DUE})`,
  ]);
}
