import { sql, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../types";
import { LIBRARY_ASSET_COLUMNS, VISIBLE_SQL, type LibraryAssetRow } from "./library";
import { FRESH_PLACE } from "./places";

export const EVENT_GAP_MS = 36 * 3_600_000;
export const EVENT_MIN_PHOTOS = 2;
export const EVENT_READ_LIMIT = 1000;
export const EVENT_MULTI_DAY_SPAN = 3;

const LATEST = Number.MAX_SAFE_INTEGER;
const KEY_OFFSET_MS = (11 * 60 + 59) * 60_000;
const DAY_MS = 86_400_000;

export function eventPhotoSql(alias = "la"): SQL {
  const a = sql.raw(alias);
  return sql`(${a}.taken_at IS NOT NULL AND ${a}.created_at IS NOT NULL AND ${a}.uri IS NOT NULL
    AND EXISTS (SELECT 1 FROM local_album_asset ev_laa JOIN local_album ev_l ON ev_l.id = ev_laa.album_id
                WHERE ev_laa.asset_id = ${a}.id AND ev_l.source = 'folder'))`;
}

function stackedAwaySql(alias = "la"): SQL {
  const a = sql.raw(alias);
  return sql`(EXISTS (SELECT 1 FROM local_variant ev_v JOIN local_asset ev_vm ON ev_vm.id = ev_v.main_id
                      WHERE ev_v.asset_id = ${a}.id AND ev_vm.hidden = 0 AND ev_vm.trashed_at IS NULL AND ${eventPhotoSql("ev_vm")})
           OR EXISTS (SELECT 1 FROM local_stack_member ev_m JOIN local_stack ev_s ON ev_s.id = ev_m.stack_id
                      JOIN local_asset ev_sp ON ev_sp.id = ev_s.primary_id
                      WHERE ev_m.asset_id = ${a}.id AND ev_s.primary_id <> ${a}.id
                        AND ev_sp.hidden = 0 AND ev_sp.trashed_at IS NULL AND ${eventPhotoSql("ev_sp")}))`;
}

const SHOWN = sql`(${VISIBLE_SQL} AND NOT ${stackedAwaySql()})`;

const GAP = sql.raw(String(EVENT_GAP_MS));
const EVENT_TOWN = sql`CASE WHEN ${FRESH_PLACE} THEN la.place_town END`;

const CLEAR_FIRST = sql`DELETE FROM local_event_range WHERE true`;

const CLEAR = [
  CLEAR_FIRST,
  sql`DELETE FROM local_event_read WHERE true`,
  sql`DELETE FROM local_event_build WHERE true`,
];

const START = sql`INSERT INTO local_event_range (id, lo, p_at)
  SELECT 1, d.lo, (SELECT la.created_at FROM local_asset la WHERE la.created_at < d.lo AND ${eventPhotoSql()}
                   ORDER BY la.created_at DESC LIMIT 1)
  FROM (SELECT MIN(at) AS lo FROM local_event_dirty) d WHERE d.lo IS NOT NULL`;

const HOLDER = sql`UPDATE local_event_range SET (hold_id, hold_start, hold_end, hold_count, hold_shown, hold_cover, hold_open, hold_last) =
  (SELECT e.id, e.start_at, e.end_at, e.photo_count, e.shown_count, e.cover_asset_id, p.event_id IS NOT NULL, p.last_id
   FROM local_event e LEFT JOIN local_event_open p ON p.event_id = e.id
   WHERE e.start_at <= local_event_range.p_at AND e.end_at >= local_event_range.p_at ORDER BY e.start_at DESC LIMIT 1)
  WHERE p_at IS NOT NULL`;

const ANCHOR = sql`UPDATE local_event_range SET
  seeded = (hold_id IS NOT NULL AND hold_end < lo),
  from_at = CASE WHEN hold_id IS NOT NULL AND hold_end >= lo THEN hold_start WHEN hold_id IS NULL AND p_at IS NOT NULL THEN p_at ELSE lo END,
  count_from = CASE WHEN hold_id IS NOT NULL AND hold_end >= lo THEN hold_start ELSE lo END`;

function nth(limit: number): SQL {
  return sql`UPDATE local_event_range SET
  nth_at = (SELECT la.created_at FROM local_asset la WHERE la.created_at >= local_event_range.count_from AND ${eventPhotoSql()}
            ORDER BY la.created_at, la.id LIMIT 1 OFFSET ${limit})`;
}

const CUT = sql`UPDATE local_event_range SET cut =
  (SELECT MIN(la.created_at) FROM local_asset la WHERE la.created_at > local_event_range.nth_at AND ${eventPhotoSql()})
  WHERE nth_at IS NOT NULL`;

const READ = sql`INSERT INTO local_event_read (at, asset_id, town, shown, starts, chain)
  SELECT at, asset_id, town, shown, starts, SUM(starts) OVER (ORDER BY at, asset_id ROWS UNBOUNDED PRECEDING)
  FROM (SELECT at, asset_id, town, shown,
               CASE WHEN at - COALESCE(LAG(at) OVER (ORDER BY at, asset_id), seed_end) < ${GAP} THEN 0 ELSE 1 END AS starts
        FROM (SELECT la.created_at AS at, la.id AS asset_id, ${EVENT_TOWN} AS town, CASE WHEN ${SHOWN} THEN 1 ELSE 0 END AS shown,
                     (SELECT CASE WHEN r.seeded THEN r.hold_end END FROM local_event_range r) AS seed_end
              FROM local_asset la
              WHERE la.created_at >= (SELECT r.from_at FROM local_event_range r)
                AND la.created_at < (SELECT COALESCE(r.cut, ${LATEST}) FROM local_event_range r) AND ${eventPhotoSql()}))
  WHERE true`;

const CHAINS = sql`INSERT INTO local_event_build (chain, start_at, end_at, photo_count, shown_count)
  SELECT chain, MIN(at), MAX(at), COUNT(*), SUM(shown) FROM local_event_read GROUP BY chain`;

const COVER = sql`UPDATE local_event_build SET cover_asset_id =
  (SELECT r.asset_id FROM local_event_read r
   WHERE r.at >= local_event_build.start_at AND r.chain = local_event_build.chain AND r.shown = 1 ORDER BY r.at, r.asset_id LIMIT 1)`;

const OPEN_SEED = sql`INSERT OR IGNORE INTO local_event_build (chain, start_at, end_at, photo_count, shown_count)
  SELECT 0, hold_end, hold_end, 0, 0 FROM local_event_range WHERE seeded AND hold_open IS 1`;

const SEED = sql`UPDATE local_event_build SET start_at = r.hold_start, photo_count = photo_count + r.hold_count,
    shown_count = shown_count + r.hold_shown, cover_asset_id = COALESCE(r.hold_cover, cover_asset_id), event_id = CASE WHEN r.hold_open IS 1 THEN NULL ELSE r.hold_id END
  FROM local_event_range r WHERE local_event_build.chain = 0 AND r.seeded`;

const STOP = sql`UPDATE local_event_range SET
  hik = (SELECT MAX(d.at) FROM local_event_dirty d WHERE d.at <= COALESCE(local_event_range.cut - 1, ${LATEST}))`;

const END = sql`UPDATE local_event_range SET stop_at =
  (SELECT MIN(b.end_at) FROM local_event_build b
   WHERE local_event_range.hik IS NOT NULL AND b.end_at >= local_event_range.hik
     AND (EXISTS (SELECT 1 FROM local_event_build n WHERE n.chain > b.chain)
          OR local_event_range.cut IS NULL OR local_event_range.cut - b.end_at >= ${GAP}))`;

const CAPPED = sql`UPDATE local_event_range SET mark = (cut IS NOT NULL AND stop_at IS NULL),
  open_chain = CASE WHEN cut IS NOT NULL AND stop_at IS NULL THEN (SELECT MAX(b.chain) FROM local_event_build b) END,
  stop_at = COALESCE(stop_at, CASE WHEN cut IS NULL OR NOT EXISTS (SELECT 1 FROM local_event_read) THEN ${LATEST}
                                   ELSE (SELECT MAX(at) FROM local_event_read) END)`;

const MARK = sql`UPDATE local_event_range SET mark = mark OR EXISTS (
    SELECT 1 FROM local_event o WHERE o.end_at > local_event_range.stop_at AND o.start_at <= local_event_range.stop_at
      AND o.end_at >= local_event_range.from_at)
  OR EXISTS (SELECT 1 FROM local_event_old g WHERE g.end_at > local_event_range.stop_at)`;

const OPEN_CHAIN = sql`(SELECT r.open_chain FROM local_event_range r)`;

const STORED = sql`(photo_count >= ${EVENT_MIN_PHOTOS} OR chain IS ${OPEN_CHAIN})`;

const DROP_LATER = sql`DELETE FROM local_event_build WHERE end_at > (SELECT stop_at FROM local_event_range)`;

const HELD_ELSEWHERE = sql`EXISTS (SELECT 1 FROM local_event e, local_event_range r
  WHERE e.id = g.id AND (e.end_at < r.from_at OR e.start_at > r.stop_at) AND NOT (r.seeded AND r.hold_open IS 1 AND e.id = r.hold_id))`;

function candidate(offset: number): SQL {
  return sql`(SELECT c.id FROM (
      SELECT * FROM (SELECT g.id AS id, g.end_at AS end_at FROM local_event_old g
                     WHERE g.end_at >= local_event_build.start_at AND g.start_at <= local_event_build.end_at
                       AND NOT ${HELD_ELSEWHERE} ORDER BY g.end_at LIMIT 2)
      UNION ALL
      SELECT * FROM (SELECT e.id AS id, e.end_at AS end_at FROM local_event e
                     WHERE e.end_at >= local_event_build.start_at AND e.start_at <= local_event_build.end_at
                       AND NOT EXISTS (SELECT 1 FROM local_event_old g WHERE g.id = e.id)
                       AND NOT EXISTS (SELECT 1 FROM local_event_open p WHERE p.event_id = e.id)
                     ORDER BY e.end_at LIMIT 2)) c
    ORDER BY c.end_at, c.id LIMIT 1 OFFSET ${offset})`;
}

const CANDIDATES = sql`UPDATE local_event_build SET first_id = ${candidate(0)}, second_id = ${candidate(1)}
  WHERE event_id IS NULL AND ${STORED}`;

const MATCH = sql`WITH RECURSIVE pick (chain, got, last, prev) AS (
    SELECT -1, NULL, (SELECT CASE WHEN r.hold_open IS 1 THEN r.hold_last WHEN r.seeded THEN r.hold_id END FROM local_event_range r), NULL
    UNION ALL
    SELECT b.chain,
           CASE WHEN b.first_id IS NULL THEN NULL WHEN b.first_id IS NOT pick.last THEN b.first_id ELSE b.second_id END,
           COALESCE(CASE WHEN b.first_id IS NULL THEN NULL WHEN b.first_id IS NOT pick.last THEN b.first_id ELSE b.second_id END, pick.last),
           pick.last
    FROM pick JOIN local_event_build b ON b.chain = (
      SELECT MIN(c.chain) FROM local_event_build c
      WHERE c.chain > pick.chain AND c.event_id IS NULL AND (c.photo_count >= ${EVENT_MIN_PHOTOS} OR c.chain IS ${OPEN_CHAIN})))
  UPDATE local_event_build SET (pick_id, last_id) = (SELECT p.got, p.prev FROM pick p WHERE p.chain = local_event_build.chain)
  WHERE event_id IS NULL AND ${STORED}`;

const PEND = sql`UPDATE local_event_range SET pending = EXISTS (
    SELECT 1 FROM local_event_build b WHERE b.chain = local_event_range.open_chain AND b.event_id IS NULL
      AND (b.pick_id IS NULL OR b.photo_count < ${EVENT_MIN_PHOTOS}))`;

const KEEP_FROM = sql`UPDATE local_event_range SET keep_from = CASE WHEN pending
    THEN (SELECT b.start_at FROM local_event_build b WHERE b.chain = local_event_range.open_chain) ELSE stop_at + 1 END`;

const TAKE = sql`UPDATE local_event_build SET event_id = pick_id WHERE event_id IS NULL AND pick_id IS NOT NULL`;

const REUSE = sql`UPDATE local_event_build SET event_id = r.hold_id FROM local_event_range r
  WHERE local_event_build.chain = 0 AND local_event_build.event_id IS NULL AND r.seeded AND r.hold_open IS 1
    AND (local_event_build.photo_count >= ${EVENT_MIN_PHOTOS} OR (r.pending AND r.open_chain = 0))`;

const REPLACED = sql`(SELECT o.id FROM local_event o, local_event_range r WHERE o.end_at >= r.from_at AND o.start_at <= r.stop_at)`;

const REMEMBER = sql`INSERT OR IGNORE INTO local_event_old (id, start_at, end_at, created_at)
  SELECT e.id, e.start_at, e.end_at, e.created_at FROM local_event e, local_event_range r
  WHERE e.end_at >= r.from_at AND e.start_at <= r.stop_at AND e.end_at >= r.keep_from
    AND NOT EXISTS (SELECT 1 FROM local_event_open p WHERE p.event_id = e.id)`;

const OPEN_HOLD = sql`(SELECT r.hold_id FROM local_event_range r WHERE r.seeded AND r.hold_open IS 1)`;

const SEED_EVENT = sql`(SELECT b.event_id FROM local_event_build b WHERE b.chain = 0)`;

const FORGET_PLACES = [
  sql`DELETE FROM local_event_place WHERE event_id IN ${REPLACED}`,
  sql`DELETE FROM local_event_place WHERE ${OPEN_HOLD} IS NOT NULL AND event_id = ${SEED_EVENT} AND event_id IS NOT ${OPEN_HOLD}`,
  sql`UPDATE local_event_place SET event_id = ${SEED_EVENT} WHERE event_id = ${OPEN_HOLD} AND ${SEED_EVENT} IS NOT NULL`,
];

const DROP_OLD = [
  sql`DELETE FROM local_event WHERE id IN ${REPLACED}
    AND id NOT IN (SELECT b.event_id FROM local_event_build b WHERE b.event_id IS NOT NULL)`,
  sql`DELETE FROM local_event WHERE id = ${OPEN_HOLD} AND id IS NOT ${SEED_EVENT}`,
  sql`DELETE FROM local_event_place WHERE event_id = ${OPEN_HOLD} AND NOT EXISTS (SELECT 1 FROM local_event e WHERE e.id = ${OPEN_HOLD})`,
];

const REVIVE = sql`INSERT INTO local_event (id, start_at, end_at, photo_count, shown_count, cover_asset_id, created_at, places)
  SELECT b.event_id, b.start_at, b.end_at, b.photo_count, b.shown_count, b.cover_asset_id, g.created_at, '[]'
  FROM local_event_build b JOIN local_event_old g ON g.id = b.event_id
  WHERE NOT EXISTS (SELECT 1 FROM local_event e WHERE e.id = b.event_id)`;

const MOVE_KEPT = sql`UPDATE local_event SET start_at = b.start_at, end_at = b.end_at, photo_count = b.photo_count,
    shown_count = b.shown_count, cover_asset_id = b.cover_asset_id
  FROM local_event_build b WHERE b.event_id = local_event.id`;

function insertNew(now: number): SQL {
  return sql`INSERT INTO local_event (start_at, end_at, photo_count, shown_count, cover_asset_id, created_at, places)
    SELECT b.start_at, b.end_at, b.photo_count, b.shown_count, b.cover_asset_id, ${now}, '[]' FROM local_event_build b
    WHERE b.event_id IS NULL AND (b.photo_count >= ${EVENT_MIN_PHOTOS} OR b.chain IS ${OPEN_CHAIN})
    ORDER BY b.start_at`;
}

const NAME_NEW = sql`UPDATE local_event_build SET event_id = (SELECT e.id FROM local_event e WHERE e.start_at = local_event_build.start_at)
  WHERE event_id IS NULL AND ${STORED}`;

const OPEN_KEEP = [
  sql`DELETE FROM local_event_open WHERE event_id IN (SELECT b.event_id FROM local_event_build b WHERE b.event_id IS NOT NULL)
    OR NOT EXISTS (SELECT 1 FROM local_event e WHERE e.id = local_event_open.event_id)`,
  sql`INSERT INTO local_event_open (event_id, last_id)
    SELECT b.event_id, b.last_id FROM local_event_build b, local_event_range r WHERE r.pending AND b.chain = r.open_chain`,
];

const COUNT_PLACES = sql`INSERT INTO local_event_place (event_id, name, photo_count, first_at)
  SELECT b.event_id, t.town, t.n, t.first_at
  FROM (SELECT chain, town, COUNT(*) AS n, MIN(at) AS first_at FROM local_event_read WHERE town IS NOT NULL GROUP BY chain, town) t
  JOIN local_event_build b ON b.chain = t.chain
  WHERE b.event_id IS NOT NULL
  ON CONFLICT (event_id, name) DO UPDATE SET photo_count = photo_count + excluded.photo_count, first_at = MIN(first_at, excluded.first_at)`;

const DESCRIBE = sql`UPDATE local_event SET places = COALESCE((SELECT json_group_array(name) FROM (
    SELECT p.name AS name FROM local_event_place p WHERE p.event_id = local_event.id
    ORDER BY p.photo_count DESC, p.first_at ASC, p.name ASC LIMIT 2)), '[]')
  WHERE id IN (SELECT b.event_id FROM local_event_build b WHERE b.event_id IS NOT NULL)`;

const SETTLE = [
  sql`DELETE FROM local_event_old WHERE end_at < (SELECT keep_from FROM local_event_range)`,
  sql`DELETE FROM local_event_dirty WHERE at <= (SELECT stop_at FROM local_event_range)`,
  sql`INSERT OR IGNORE INTO local_event_dirty (at) SELECT stop_at + 1 FROM local_event_range WHERE mark AND stop_at < ${LATEST}`,
];

function isLeft(row: unknown): boolean {
  return typeof row === "object" && row !== null && "left" in row && row.left === 1;
}

export async function countLocalEventWork(db: AppDatabase): Promise<number> {
  const row = await db.get<{ count: number } | undefined>(sql`SELECT COUNT(*) AS count FROM local_event_dirty`);
  return row?.count ?? 0;
}

export async function rebuildLocalEvents(db: AppDatabase, now = Date.now(), limit = EVENT_READ_LIMIT): Promise<boolean> {
  if ((await countLocalEventWork(db)) === 0) return false;
  const steps = [
    ...CLEAR.slice(1),
    START,
    HOLDER,
    ANCHOR,
    nth(Math.max(1, Math.floor(limit))),
    CUT,
    READ,
    CHAINS,
    COVER,
    OPEN_SEED,
    SEED,
    STOP,
    END,
    CAPPED,
    MARK,
    DROP_LATER,
    CANDIDATES,
    MATCH,
    PEND,
    KEEP_FROM,
    TAKE,
    REUSE,
    REMEMBER,
    ...FORGET_PLACES,
    ...DROP_OLD,
    REVIVE,
    MOVE_KEPT,
    insertNew(now),
    NAME_NEW,
    ...OPEN_KEEP,
    COUNT_PLACES,
    DESCRIBE,
    ...SETTLE,
    ...CLEAR,
  ];
  const results = await db.batch([
    db.run(CLEAR_FIRST),
    ...steps.map((step) => db.run(step)),
    db.get<{ left: number } | undefined>(sql`SELECT EXISTS (SELECT 1 FROM local_event_dirty) AS left`),
  ]);
  return isLeft(results[results.length - 1]);
}

export type LocalEventRow = {
  id: number;
  start_at: number;
  end_at: number;
  photo_count: number;
  places: string;
  cover_id: string | null;
  cover_uri: string | null;
  cover_type: string | null;
  cover_modified_at: number | null;
};

const EVENT_COLUMNS = sql`e.id AS id, e.start_at AS start_at, e.end_at AS end_at, e.shown_count AS photo_count, e.places AS places,
  c.id AS cover_id, c.uri AS cover_uri, c.type AS cover_type, c.modified_at AS cover_modified_at`;

export function localEvents(db: AppDatabase): Promise<LocalEventRow[]> {
  return db.all<LocalEventRow>(
    sql`SELECT ${EVENT_COLUMNS} FROM local_event e LEFT JOIN local_asset c ON c.id = e.cover_asset_id
        WHERE e.shown_count > 0 AND NOT EXISTS (SELECT 1 FROM local_event_open p WHERE p.event_id = e.id)
        ORDER BY e.start_at DESC, e.id DESC`
  );
}

export async function localEventById(db: AppDatabase, id: number): Promise<LocalEventRow | null> {
  const row = await db.get<LocalEventRow | undefined>(
    sql`SELECT ${EVENT_COLUMNS} FROM local_event e LEFT JOIN local_asset c ON c.id = e.cover_asset_id
        WHERE e.id = ${id} AND NOT EXISTS (SELECT 1 FROM local_event_open p WHERE p.event_id = e.id)`
  );
  return row ?? null;
}

export function localEventPhotos(db: AppDatabase, id: number): Promise<LibraryAssetRow[]> {
  return db.all<LibraryAssetRow>(
    sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_event e
        JOIN local_asset la ON la.created_at >= e.start_at AND la.created_at <= e.end_at
        WHERE e.id = ${id} AND ${eventPhotoSql()} AND ${SHOWN}
        ORDER BY la.created_at ASC, la.id ASC`
  );
}

export const LOCAL_EVENT_TIMES_OF_DAY = ["early_morning", "morning", "afternoon", "evening"] as const;
export type LocalEventTimeOfDay = (typeof LOCAL_EVENT_TIMES_OF_DAY)[number];

export type LocalEventTitleParts = {
  weekday: number | null;
  time_of_day: LocalEventTimeOfDay | null;
  span_days: number;
  weekend: boolean;
  people: string[];
  places: string[];
  date: string;
};

const TIME_OF_DAY_UNTIL: readonly [number, LocalEventTimeOfDay][] = [
  [5, "early_morning"],
  [12, "morning"],
  [18, "afternoon"],
  [25, "evening"],
];

export function eventTimeOfDay(hour: number): LocalEventTimeOfDay | null {
  if (hour <= 0) return null;
  return TIME_OF_DAY_UNTIL.find(([until]) => hour < until)?.[1] ?? null;
}

const isoWeekday = (ms: number): number => ((new Date(ms).getUTCDay() + 6) % 7) + 1;
const onWeekend = (ms: number): boolean => isoWeekday(ms) >= 6;

function wallClockDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function parseEventPlaces(places: string): string[] {
  try {
    const parsed: unknown = JSON.parse(places);
    return Array.isArray(parsed) ? parsed.filter((p): p is string => typeof p === "string" && p !== "") : [];
  } catch {
    return [];
  }
}

export function localEventTitleParts(event: { start_at: number; end_at: number; places: string | readonly string[] }): LocalEventTitleParts {
  const first = event.start_at;
  const last = event.end_at;
  return {
    weekday: isoWeekday(first),
    time_of_day: eventTimeOfDay(new Date(first).getUTCHours()),
    span_days: Math.floor((last - first) / DAY_MS),
    weekend: onWeekend(first) && onWeekend(last) && isoWeekday(first) !== isoWeekday(last),
    people: [],
    places: typeof event.places === "string" ? parseEventPlaces(event.places) : [...event.places],
    date: wallClockDate(first - KEY_OFFSET_MS),
  };
}
