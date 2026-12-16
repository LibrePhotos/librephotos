import { sql, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../types";
import { inList } from "../writers";

const NAMES = sql`thing_names(thing) AS (
      SELECT MIN(t.thing) FROM local_asset_thing t
      UNION ALL
      SELECT (SELECT MIN(t.thing) FROM local_asset_thing t WHERE t.thing > thing_names.thing)
      FROM thing_names WHERE thing_names.thing IS NOT NULL)`;

export const THINGS_WITH_COUNTS = sql`${NAMES},
    unshown(thing, n) AS MATERIALIZED (
      SELECT t.thing, COUNT(*) FROM local_asset_smart s CROSS JOIN local_asset_thing t ON t.asset_id = s.asset_id
      WHERE s.shown = 0 GROUP BY t.thing),
    thing_counts(thing, n) AS MATERIALIZED (
      SELECT names.thing, (SELECT COUNT(*) FROM local_asset_thing t WHERE t.thing = names.thing) - COALESCE(unshown.n, 0)
      FROM thing_names names LEFT JOIN unshown ON unshown.thing = names.thing
      WHERE names.thing IS NOT NULL)`;

export async function thingNames(db: AppDatabase): Promise<string[]> {
  const rows = await db.all<{ thing: string }>(sql`WITH RECURSIVE ${NAMES} SELECT thing FROM thing_names WHERE thing IS NOT NULL`);
  return rows.map((r) => r.thing);
}

export async function thingCounts(db: AppDatabase): Promise<{ value: string; count: number }[]> {
  return await db.all<{ value: string; count: number }>(
    sql`WITH RECURSIVE ${THINGS_WITH_COUNTS} SELECT thing AS value, n AS count FROM thing_counts WHERE n > 0 ORDER BY n DESC, thing`
  );
}

export function showsThingSql(things: readonly string[]): SQL {
  return sql`la.id IN (SELECT t.asset_id FROM local_asset_thing t WHERE t.thing IN (${inList(things)}))`;
}

export function rowsWithThingSql(things: readonly string[]): SQL {
  return sql`SELECT x.rowid FROM local_asset_thing t CROSS JOIN local_asset x ON x.id = t.asset_id WHERE t.thing IN (${inList(things)})`;
}
