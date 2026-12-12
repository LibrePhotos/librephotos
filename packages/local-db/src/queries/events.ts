import { sql, type SQL } from "drizzle-orm";
import type { AppDatabase } from "../types";
import { LIBRARY_ASSET_COLUMNS, type LibraryAssetRow } from "./library";
import { FRESH_PLACE } from "./places";

export const EVENT_GAP_MS = 36 * 3_600_000;
export const EVENT_MIN_PHOTOS = 2;
export const EVENT_WINDOW_MS = 90 * 86_400_000;
export const EVENT_MULTI_DAY_SPAN = 3;

const EARLIEST = -Number.MAX_SAFE_INTEGER;
const LATEST = Number.MAX_SAFE_INTEGER;
const KEY_OFFSET_MS = (11 * 60 + 59) * 60_000;
const DAY_MS = 86_400_000;

export function eventPhotoSql(alias = "la"): SQL {
  const a = sql.raw(alias);
  return sql`(${a}.taken_at IS NOT NULL AND ${a}.created_at IS NOT NULL AND ${a}.uri IS NOT NULL
    AND EXISTS (SELECT 1 FROM local_album_asset ev_laa JOIN local_album ev_l ON ev_l.id = ev_laa.album_id
                WHERE ev_laa.asset_id = ${a}.id AND ev_l.source = 'folder'))`;
}

const GAP = sql.raw(String(EVENT_GAP_MS));

const RANGE = sql`d AS (SELECT MIN(at) AS lo FROM local_event_dirty),
  w AS (SELECT d.lo AS lo, (SELECT MAX(x.at) FROM local_event_dirty x WHERE x.at < d.lo + ${EVENT_WINDOW_MS}) AS hi
        FROM d WHERE d.lo IS NOT NULL),
  r AS (SELECT w.lo AS lo, w.hi AS hi,
    COALESCE((SELECT a.created_at FROM local_asset a
              WHERE a.created_at < w.lo AND ${eventPhotoSql("a")}
                AND NOT EXISTS (SELECT 1 FROM local_asset b
                                WHERE b.created_at > a.created_at - ${GAP} AND b.created_at < a.created_at AND ${eventPhotoSql("b")})
              ORDER BY a.created_at DESC LIMIT 1), ${EARLIEST}) AS s,
    COALESCE((SELECT a.created_at FROM local_asset a
              WHERE a.created_at > w.hi AND ${eventPhotoSql("a")}
                AND NOT EXISTS (SELECT 1 FROM local_asset b
                                WHERE b.created_at < a.created_at + ${GAP} AND b.created_at > a.created_at AND ${eventPhotoSql("b")})
              ORDER BY a.created_at ASC LIMIT 1), ${LATEST}) AS e
    FROM w)`;

const FILL_BUILD = sql`WITH ${RANGE},
  pts AS (SELECT la.created_at AS t FROM local_asset la, r WHERE la.created_at >= r.s AND la.created_at <= r.e AND ${eventPhotoSql()}),
  marks AS (SELECT t, CASE WHEN t - LAG(t) OVER (ORDER BY t) < ${GAP} THEN 0 ELSE 1 END AS starts FROM pts),
  isl AS (SELECT t, SUM(starts) OVER (ORDER BY t ROWS UNBOUNDED PRECEDING) AS g FROM marks),
  grp AS (SELECT MIN(t) AS start_at, MAX(t) AS end_at, COUNT(*) AS n FROM isl GROUP BY g HAVING COUNT(*) >= ${EVENT_MIN_PHOTOS}),
  cand AS (SELECT grp.start_at AS start_at, grp.end_at AS end_at, grp.n AS n,
                  (SELECT MIN(o.id) FROM local_event o WHERE o.end_at >= grp.start_at AND o.start_at <= grp.end_at) AS old
           FROM grp)
  INSERT INTO local_event_build (start_at, end_at, photo_count, event_id)
  SELECT start_at, end_at, n,
         CASE WHEN old IS NOT NULL AND ROW_NUMBER() OVER (PARTITION BY old ORDER BY start_at) = 1 THEN old END
  FROM cand WHERE true`;

const DROP_STALE = sql`WITH ${RANGE}
  DELETE FROM local_event
  WHERE id IN (SELECT o.id FROM local_event o, r WHERE o.end_at >= r.s AND o.start_at <= r.e)
    AND id NOT IN (SELECT b.event_id FROM local_event_build b WHERE b.event_id IS NOT NULL)`;

const MOVE_KEPT = sql`UPDATE local_event SET start_at = b.start_at, end_at = b.end_at, photo_count = b.photo_count
  FROM local_event_build b WHERE b.event_id = local_event.id`;

function insertNew(now: number): SQL {
  return sql`INSERT INTO local_event (start_at, end_at, photo_count, created_at, places)
    SELECT b.start_at, b.end_at, b.photo_count, ${now}, '[]' FROM local_event_build b WHERE b.event_id IS NULL ORDER BY b.start_at`;
}

const PLACE_NAME = sql`COALESCE(la.place_town, la.place_subregion, la.place_region, la.place_country)`;

const DESCRIBE = sql`UPDATE local_event SET
    cover_asset_id = (SELECT la.id FROM local_asset la
                      WHERE la.created_at >= local_event.start_at AND la.created_at <= local_event.end_at AND ${eventPhotoSql()}
                      ORDER BY la.created_at ASC, la.id ASC LIMIT 1),
    places = COALESCE((SELECT json_group_array(name) FROM (
                SELECT ${PLACE_NAME} AS name FROM local_asset la
                WHERE la.created_at >= local_event.start_at AND la.created_at <= local_event.end_at AND ${eventPhotoSql()}
                  AND ${FRESH_PLACE} AND ${PLACE_NAME} IS NOT NULL
                GROUP BY 1 ORDER BY COUNT(*) DESC, MIN(la.created_at) ASC, 1 ASC LIMIT 2)), '[]')
  WHERE start_at IN (SELECT b.start_at FROM local_event_build b)`;

const SETTLE_DIRTY = sql`WITH ${RANGE}
  DELETE FROM local_event_dirty WHERE at >= (SELECT r.lo FROM r) AND at <= (SELECT r.hi FROM r)`;

const CLEAR_BUILD = sql`DELETE FROM local_event_build WHERE true`;

export async function countLocalEventWork(db: AppDatabase): Promise<number> {
  const row = await db.get<{ count: number } | undefined>(sql`SELECT COUNT(*) AS count FROM local_event_dirty`);
  return row?.count ?? 0;
}

export async function rebuildLocalEvents(db: AppDatabase, now = Date.now()): Promise<boolean> {
  if ((await countLocalEventWork(db)) === 0) return false;
  const [, , , , , , , , left] = await db.batch([
    db.run(CLEAR_BUILD),
    db.run(FILL_BUILD),
    db.run(DROP_STALE),
    db.run(MOVE_KEPT),
    db.run(insertNew(now)),
    db.run(DESCRIBE),
    db.run(SETTLE_DIRTY),
    db.run(CLEAR_BUILD),
    db.get<{ left: number } | undefined>(sql`SELECT EXISTS (SELECT 1 FROM local_event_dirty) AS left`),
  ]);
  return (left?.left ?? 0) === 1;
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

const EVENT_COLUMNS = sql`e.id AS id, e.start_at AS start_at, e.end_at AS end_at, e.photo_count AS photo_count, e.places AS places,
  c.id AS cover_id, c.uri AS cover_uri, c.type AS cover_type, c.modified_at AS cover_modified_at`;

export function localEvents(db: AppDatabase): Promise<LocalEventRow[]> {
  return db.all<LocalEventRow>(
    sql`SELECT ${EVENT_COLUMNS} FROM local_event e LEFT JOIN local_asset c ON c.id = e.cover_asset_id
        ORDER BY e.start_at DESC, e.id DESC`
  );
}

export async function localEventById(db: AppDatabase, id: number): Promise<LocalEventRow | null> {
  const row = await db.get<LocalEventRow | undefined>(
    sql`SELECT ${EVENT_COLUMNS} FROM local_event e LEFT JOIN local_asset c ON c.id = e.cover_asset_id WHERE e.id = ${id}`
  );
  return row ?? null;
}

export function localEventPhotos(db: AppDatabase, id: number): Promise<LibraryAssetRow[]> {
  return db.all<LibraryAssetRow>(
    sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_event e
        JOIN local_asset la ON la.created_at >= e.start_at AND la.created_at <= e.end_at
        WHERE e.id = ${id} AND ${eventPhotoSql()}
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
