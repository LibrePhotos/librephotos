/**
 * The timeline (doc 02 §4). Two shapes behind one entry point:
 *
 *  - the REMOTE fast path: a pure keyset scan of remote_photo, fully covered by
 *    the partial index idx_remote_photo_visible on (timestamp, id) — no temp
 *    sort, no full table scan (the performance budget, doc 02 §5).
 *  - the MERGED path: remote photos UNION camera-roll assets whose hash has no
 *    remote counterpart and that belong to a backup-selected (not excluded)
 *    local album. Used only when local timeline assets actually exist (Phase 3).
 *
 * `timelinePage`/`timelineBuckets` dispatch automatically: until Phase 3
 * populates the local tables they take the fast path, matching today's
 * remote-only reality; the union-shape is already proven by fixture tests.
 *
 * ## Why the merged page limits each UNION arm
 *
 * The merged page used to be `SELECT ... FROM (<arm> UNION ALL <arm>) ORDER BY
 * ... LIMIT n`, with no limit inside either arm. SQLite has no way to push the
 * outer LIMIT through a compound select, so it materialised *every* remote photo
 * and *every* eligible camera-roll asset, sorted the lot in a temp B-tree, and
 * then threw all but `n` rows away — synchronously, on the JS thread, growing
 * with the library. On a real 2.8k-asset phone that was the single most
 * expensive read in the app and it was on the critical path of opening the
 * viewer.
 *
 * Each arm now carries its own `ORDER BY … LIMIT n`, so SQLite walks
 * `idx_remote_photo_visible` / `idx_local_asset_timeline` in key order and stops
 * after `n` rows. The only sort left is the outer merge of the two already-sorted
 * arms, which is bounded by `2n` rows regardless of library size. See
 * `explainMergedTimelinePage` and the assertions in `__tests__/explain.test.ts`.
 *
 * ## Archived photos and the filter
 *
 * Archived photos (#545) leave the timeline, as on the web, but stay in albums,
 * search and the flag screens (favorites, videos, ...). Every timeline read here
 * drops them, and so does `idx_remote_photo_visible`.
 *
 * A `TimelineFilter` narrows the timeline offline the way the web timeline's
 * filter popover does (media, favorites only, hide screenshots / documents). It
 * adds terms to both arms; the index still drives the keyset walk.
 */
import { sql, type SQL } from "drizzle-orm";
import type { AppDatabase, MergedTimelineRow, TimelineBucket } from "../types";
import { PROCESSING_ON_SERVER } from "./upload-processing";

export type TimelineCursor = { timestamp: number; sortId: string };
export type TimelinePage = { rows: MergedTimelineRow[]; nextCursor: TimelineCursor | null };

/**
 * Which way a page walks from its cursor. "older" is the timeline's natural
 * newest-first direction; "newer" walks back up towards the top and is what lets
 * the viewer window a slice *around* a photo instead of loading from the top.
 */
export type TimelineDirection = "older" | "newer";

/**
 * The timeline filter (the web's timeline filter popover, offline). "photos" is
 * every still (image or motion photo), "videos" every video.
 */
export type TimelineFilter = {
  media: "all" | "photos" | "videos";
  favorites: boolean;
  hideScreenshots: boolean;
  hideDocuments: boolean;
};

export const NO_TIMELINE_FILTER: TimelineFilter = {
  media: "all",
  favorites: false,
  hideScreenshots: false,
  hideDocuments: false,
};

/** Whether `f` narrows the timeline at all. */
export function isTimelineFilterActive(f: TimelineFilter): boolean {
  return f.media !== "all" || f.favorites || f.hideScreenshots || f.hideDocuments;
}

export type TimelinePageOptions = {
  limit: number;
  cursor?: TimelineCursor | null;
  direction?: TimelineDirection;
  /** Include the cursor row itself. Used to anchor a window on a tapped photo. */
  inclusive?: boolean;
  /** Narrow the timeline; none by default. */
  filter?: TimelineFilter;
};

/** The visible-timeline predicate, shared by every timeline read. */
const VISIBLE = sql`hidden = 0 AND in_trashcan = 0 AND removed = 0 AND archived = 0 AND timestamp IS NOT NULL`;

/** The server's media types a "photos" filter keeps (the seed path spells motion photos out). */
const STILL_TYPES = ["image", "motion", "motion_photo"] as const;

/**
 * The filter's terms over remote_photo, each with a leading AND (empty without
 * a filter). `alias` is a constant table prefix ("" or "rp."), never user input;
 * every value is a bound parameter.
 */
function remoteFilter(f: TimelineFilter, alias: "" | "rp."): SQL {
  const col = (name: string) => sql.raw(`${alias}${name}`);
  const terms: SQL[] = [];
  if (f.media === "photos") {
    terms.push(sql`${col("type")} IN (${sql.join(STILL_TYPES.map((t) => sql`${t}`), sql`, `)})`);
  } else if (f.media === "videos") {
    terms.push(sql`${col("type")} = ${"video"}`);
  }
  if (f.favorites) terms.push(sql`${col("is_favorite")} = ${1}`);
  if (f.hideScreenshots) terms.push(sql`${col("is_screenshot")} = ${0}`);
  if (f.hideDocuments) terms.push(sql`${col("is_document")} = ${0}`);
  return andAll(terms);
}

/**
 * The filter's terms over the camera-roll arm. Media goes by the device's own
 * type. A camera-roll-only asset is no favorite on the server, so "favorites
 * only" drops the arm; whether it is a screenshot or a document is not known
 * on the phone, so those two keep it.
 */
function localFilter(f: TimelineFilter): SQL {
  const terms: SQL[] = [];
  if (f.media === "photos") terms.push(sql`la.type IS NOT ${"video"}`);
  else if (f.media === "videos") terms.push(sql`la.type = ${"video"}`);
  if (f.favorites) terms.push(sql`${0} = ${1}`);
  return andAll(terms);
}

function andAll(terms: SQL[]): SQL {
  return terms.length === 0 ? sql`` : sql` AND ${sql.join(terms, sql` AND `)}`;
}

/** True once any backup-selected, not-yet-uploaded local asset exists (Phase 3). */
export async function hasLocalTimelineAssets(db: AppDatabase): Promise<boolean> {
  const row = await db.get<{ x: number } | undefined>(
    sql`SELECT 1 AS x FROM local_asset la
        WHERE EXISTS (SELECT 1 FROM local_album_asset laa JOIN local_album l ON l.id = laa.album_id
                      WHERE laa.asset_id = la.id AND l.backup_selection = 1)
          AND NOT EXISTS (SELECT 1 FROM local_album_asset laa JOIN local_album l ON l.id = laa.album_id
                      WHERE laa.asset_id = la.id AND l.backup_selection = 2)
        LIMIT 1`
  );
  return row != null;
}

/* ---- keyset plumbing --------------------------------------------------- */

/**
 * The keyset predicate for one arm, as an SQLite *row value* comparison.
 * `(ts, id) < (?, ?)` is the form SQLite turns into a plain index range scan;
 * the equivalent `ts < ? OR (ts = ? AND id < ?)` costs an extra OR-decomposition.
 */
function keyset(
  ts: string,
  id: string,
  cursor: TimelineCursor | null,
  direction: TimelineDirection,
  inclusive: boolean
): SQL {
  if (!cursor) return sql`1 = 1`;
  const op = sql.raw(direction === "older" ? (inclusive ? "<=" : "<") : inclusive ? ">=" : ">");
  return sql`(${sql.raw(ts)}, ${sql.raw(id)}) ${op} (${cursor.timestamp}, ${cursor.sortId})`;
}

/** `DESC` walks into the past, `ASC` back towards the newest photo. */
function order(direction: TimelineDirection): SQL {
  return sql.raw(direction === "older" ? "DESC" : "ASC");
}

/* ---- remote fast path (index-covered) --------------------------------- */

function remotePageSql(opts: TimelinePageOptions): SQL {
  const { limit, cursor = null, direction = "older", inclusive = false } = opts;
  const dir = order(direction);
  return sql`SELECT id AS remote_id, NULL AS local_id, timestamp, type, aspect_ratio, is_favorite,
               bucket_day, image_hash, NULL AS local_uri, dominant_color, thumbhash, 0 AS processing, owner_id, video_length_ms, id AS sort_id
        FROM remote_photo
        WHERE ${VISIBLE}${remoteFilter(opts.filter ?? NO_TIMELINE_FILTER, "")}
          AND ${keyset("timestamp", "id", cursor, direction, inclusive)}
        ORDER BY timestamp ${dir}, id ${dir}
        LIMIT ${limit}`;
}

export async function remoteTimelinePage(db: AppDatabase, opts: TimelinePageOptions): Promise<TimelinePage> {
  const rows = await db.all<MergedTimelineRow & { sort_id: string }>(remotePageSql(opts));
  return page(rows, opts.limit, opts.direction ?? "older");
}

function remoteBucketsSql(filter: TimelineFilter): SQL {
  return sql`SELECT bucket_day, COUNT(*) AS count FROM remote_photo
        WHERE ${VISIBLE}${remoteFilter(filter, "")} GROUP BY bucket_day ORDER BY bucket_day DESC`;
}

export async function remoteTimelineBuckets(
  db: AppDatabase,
  filter: TimelineFilter = NO_TIMELINE_FILTER
): Promise<TimelineBucket[]> {
  return await db.all<TimelineBucket>(remoteBucketsSql(filter));
}

/* ---- merged path (remote UNION local-only) ---------------------------- */

/**
 * The merged view as one SELECT with a stable column set + keyset `sort_id`.
 * Unbounded — only for whole-timeline aggregates (buckets). Paged reads go
 * through `mergedTimelinePage`, which limits each arm.
 *
 * The remote arm reads its camera-roll counterpart through two correlated
 * scalar subqueries rather than a LEFT JOIN: a join multiplies a remote photo by
 * however many camera-roll copies share its hash, which duplicates the photo in
 * the timeline (real phones do hold the same image twice) and, once the arm is
 * limited, would let those duplicates eat the page. Both subqueries walk
 * `idx_local_asset_hash` the same way, so they agree on which copy they describe
 * without paying for an ORDER BY per row.
 */
const REMOTE_ARM = `
  SELECT rp.id AS remote_id,
         (SELECT la.id FROM local_asset la WHERE la.hash = rp.image_hash LIMIT 1) AS local_id,
         rp.timestamp AS timestamp, rp.type AS type, rp.aspect_ratio AS aspect_ratio,
         rp.is_favorite AS is_favorite, rp.bucket_day AS bucket_day, rp.image_hash AS image_hash,
         (SELECT la.uri FROM local_asset la WHERE la.hash = rp.image_hash LIMIT 1) AS local_uri,
         rp.dominant_color AS dominant_color, rp.thumbhash AS thumbhash, 0 AS processing, rp.owner_id AS owner_id,
         rp.video_length_ms AS video_length_ms, rp.id AS sort_id
  FROM remote_photo rp`;

/**
 * A remote row the server shows somewhere: dated, not hidden, trashed or
 * removed. Archived or not: the camera-roll arm defers to it either way.
 */
const REMOTE_SHOWN = `rp.hidden = 0 AND rp.in_trashcan = 0 AND rp.removed = 0 AND rp.timestamp IS NOT NULL`;

/** The remote arm's rows: shown, and not archived (#545). */
const REMOTE_ARM_WHERE = `${REMOTE_SHOWN} AND rp.archived = 0`;

const LOCAL_ARM = `
  SELECT NULL AS remote_id, la.id AS local_id, la.created_at AS timestamp, la.type AS type,
         CAST(la.width AS REAL) / la.height AS aspect_ratio, 0 AS is_favorite,
         strftime('%Y-%m-%d', la.created_at / 1000, 'unixepoch', 'localtime') AS bucket_day,
         la.hash AS image_hash, la.uri AS local_uri, NULL AS dominant_color, NULL AS thumbhash,
         EXISTS (SELECT 1 FROM upload_queue uq
                 WHERE uq.asset_id = la.id AND ${PROCESSING_ON_SERVER}) AS processing,
         NULL AS owner_id, la.duration_ms AS video_length_ms, la.id AS sort_id
  FROM local_asset la`;

/*
 * A camera-roll row's `processing` flag: its upload is done but the server is
 * still making the photo's thumbnail (#2740). The tile shows an hourglass
 * instead of the "only on this phone" badge. A remote row is never processing:
 * it only reaches the timeline once the server has dated it.
 */

/**
 * The camera-roll arm suppresses an asset exactly when the remote arm is
 * already showing it — the *same* visibility predicate, not bare existence.
 *
 * Device report: "backed up images disappear from the timeline." The two arms
 * disagreed. The local arm dropped an asset the moment *any* remote_photo row
 * shared its hash, while the remote arm only surfaced rows that were visible
 * (`hidden = 0 AND in_trashcan = 0 AND removed = 0 AND timestamp IS NOT NULL`).
 * A photo whose server row existed but failed that predicate therefore fell
 * through both arms and vanished — on the device, on the server, invisible in
 * the app. The common way in is a freshly uploaded photo whose row syncs back
 * before the server has extracted a timestamp from EXIF: back it up, watch it
 * disappear.
 *
 * The trade-off is deliberate and is the only self-consistent rule: a photo the
 * user hid or trashed *on the server* comes back to the timeline as a plain
 * camera-roll photo for as long as the file is still on the phone. It is on the
 * device; the app must not pretend otherwise.
 *
 * Archiving is the one exception: it is not something the server failed to do
 * but the user asking for the photo to leave the timeline, and the photo is
 * still in the library (albums, search). So an archived remote row suppresses
 * its camera-roll copy (`REMOTE_SHOWN`, not `REMOTE_ARM_WHERE`) and the photo
 * leaves the phone's timeline just as it leaves the web's.
 */
const LOCAL_ARM_SUPPRESSED = `la.hash IS NOT NULL
   AND EXISTS (SELECT 1 FROM remote_photo rp
               WHERE rp.image_hash = la.hash AND ${REMOTE_SHOWN})`;

const LOCAL_ARM_WHERE = `
  NOT (${LOCAL_ARM_SUPPRESSED})
  AND EXISTS (SELECT 1 FROM local_album_asset laa
              JOIN local_album l ON l.id = laa.album_id
              WHERE laa.asset_id = la.id AND l.backup_selection = 1)
  AND NOT EXISTS (SELECT 1 FROM local_album_asset laa
              JOIN local_album l ON l.id = laa.album_id
              WHERE laa.asset_id = la.id AND l.backup_selection = 2)`;

/** Unbounded merged view — aggregates only. */
function mergedSelect(filter: TimelineFilter): SQL {
  return sql`
  ${sql.raw(REMOTE_ARM)}
  WHERE ${sql.raw(REMOTE_ARM_WHERE)}${remoteFilter(filter, "rp.")}
  UNION ALL
  ${sql.raw(LOCAL_ARM)}
  WHERE ${sql.raw(LOCAL_ARM_WHERE)}${localFilter(filter)}
`;
}

/** The arm-limited merged page, as SQL (shared by the reader and EXPLAIN). */
function mergedPageSql(opts: TimelinePageOptions): SQL {
  const { limit, cursor = null, direction = "older", inclusive = false } = opts;
  const filter = opts.filter ?? NO_TIMELINE_FILTER;
  const dir = order(direction);
  return sql`
    SELECT remote_id, local_id, timestamp, type, aspect_ratio, is_favorite,
           bucket_day, image_hash, local_uri, dominant_color, thumbhash, processing, owner_id, video_length_ms, sort_id
    FROM (
      SELECT * FROM (
        ${sql.raw(REMOTE_ARM)}
        WHERE ${sql.raw(REMOTE_ARM_WHERE)}${remoteFilter(filter, "rp.")}
          AND ${keyset("rp.timestamp", "rp.id", cursor, direction, inclusive)}
        ORDER BY rp.timestamp ${dir}, rp.id ${dir}
        LIMIT ${limit}
      )
      UNION ALL
      SELECT * FROM (
        ${sql.raw(LOCAL_ARM)}
        WHERE ${sql.raw(LOCAL_ARM_WHERE)}${localFilter(filter)}
          AND ${keyset("la.created_at", "la.id", cursor, direction, inclusive)}
        ORDER BY la.created_at ${dir}, la.id ${dir}
        LIMIT ${limit}
      )
    )
    ORDER BY timestamp ${dir}, sort_id ${dir}
    LIMIT ${limit}`;
}

export async function mergedTimelinePage(db: AppDatabase, opts: TimelinePageOptions): Promise<TimelinePage> {
  const rows = await db.all<MergedTimelineRow & { sort_id: string }>(mergedPageSql(opts));
  return page(rows, opts.limit, opts.direction ?? "older");
}

export async function mergedTimelineBuckets(
  db: AppDatabase,
  filter: TimelineFilter = NO_TIMELINE_FILTER
): Promise<TimelineBucket[]> {
  return await db.all<TimelineBucket>(
    sql`SELECT bucket_day, COUNT(*) AS count FROM (${mergedSelect(filter)})
        GROUP BY bucket_day ORDER BY bucket_day DESC`
  );
}

function undatedWhere(filter: TimelineFilter): SQL {
  return sql`rp.hidden = 0 AND rp.in_trashcan = 0 AND rp.removed = 0 AND rp.archived = 0 AND rp.timestamp IS NULL
    ${remoteFilter(filter, "rp.")}
    AND NOT EXISTS (SELECT 1 FROM local_asset la WHERE la.hash = rp.image_hash AND ${sql.raw(LOCAL_ARM_WHERE)})`;
}

export async function undatedTimelineRows(
  db: AppDatabase,
  opts: { limit: number; filter?: TimelineFilter }
): Promise<MergedTimelineRow[]> {
  return await db.all<MergedTimelineRow>(
    sql`SELECT rp.id AS remote_id, NULL AS local_id, rp.timestamp AS timestamp, rp.type AS type,
               rp.aspect_ratio AS aspect_ratio, rp.is_favorite AS is_favorite, rp.bucket_day AS bucket_day,
               rp.image_hash AS image_hash, NULL AS local_uri, rp.dominant_color AS dominant_color,
               rp.thumbhash AS thumbhash,
               0 AS processing, rp.owner_id AS owner_id, rp.video_length_ms AS video_length_ms
        FROM remote_photo rp
        WHERE ${undatedWhere(opts.filter ?? NO_TIMELINE_FILTER)}
        ORDER BY rp.added_on DESC, rp.id DESC
        LIMIT ${opts.limit}`
  );
}

export async function undatedTimelineCount(
  db: AppDatabase,
  filter: TimelineFilter = NO_TIMELINE_FILTER
): Promise<number> {
  const row = await db.get<{ c: number } | undefined>(
    sql`SELECT COUNT(*) AS c FROM remote_photo rp WHERE ${undatedWhere(filter)}`
  );
  return row?.c ?? 0;
}

/* ---- dispatch --------------------------------------------------------- */

/** One keyset page of the timeline. Fast remote path unless local assets exist. */
export async function timelinePage(db: AppDatabase, opts: TimelinePageOptions): Promise<TimelinePage> {
  return (await hasLocalTimelineAssets(db)) ? mergedTimelinePage(db, opts) : remoteTimelinePage(db, opts);
}

/** Section headers / scrubber buckets over the (optionally filtered) timeline. */
export async function timelineBuckets(
  db: AppDatabase,
  filter: TimelineFilter = NO_TIMELINE_FILTER
): Promise<TimelineBucket[]> {
  return (await hasLocalTimelineAssets(db))
    ? mergedTimelineBuckets(db, filter)
    : remoteTimelineBuckets(db, filter);
}

/**
 * A timeline row's identity. Every row comes from remote_photo (`remote_id` is
 * its primary key) or from local_asset (`local_id` is its primary key), so one
 * of the two is always set; the hash and the empty string only cover a row the
 * queries above cannot produce.
 */
export function timelineRowKey(r: MergedTimelineRow): string {
  return r.remote_id ?? r.local_id ?? r.image_hash ?? "";
}

/**
 * Where a photo sits in the timeline's sort order, from any identity the app
 * routes with: a remote photo id, an image hash, or a local asset id. This is
 * the anchor a windowed pager needs — with it the viewer can read a slice
 * *around* the tapped photo instead of paging down from the top of the library.
 *
 * A camera-roll asset whose hash is already on the server is represented in the
 * timeline by its *remote* row (the local arm excludes it), so a local id
 * resolves through the hash first and only then falls back to the local arm.
 * An archived photo is in neither arm, so it has no cursor at all.
 */
export async function timelineCursorFor(db: AppDatabase, id: string): Promise<TimelineCursor | null> {
  const remote = await db.get<{ timestamp: number; sort_id: string } | undefined>(
    sql`SELECT rp.timestamp AS timestamp, rp.id AS sort_id
        FROM remote_photo rp
        WHERE (rp.id = ${id} OR rp.image_hash = ${id}
               OR rp.image_hash = (SELECT la.hash FROM local_asset la WHERE la.id = ${id}))
          AND ${sql.raw(REMOTE_ARM_WHERE)}
        LIMIT 1`
  );
  if (remote) return { timestamp: remote.timestamp, sortId: remote.sort_id };

  const local = await db.get<{ timestamp: number; sort_id: string } | undefined>(
    sql`SELECT la.created_at AS timestamp, la.id AS sort_id
        FROM local_asset la
        WHERE (la.id = ${id} OR la.hash = ${id}) AND la.created_at IS NOT NULL
          AND NOT (${sql.raw(LOCAL_ARM_SUPPRESSED)})
        ORDER BY la.id LIMIT 1`
  );
  return local ? { timestamp: local.timestamp, sortId: local.sort_id } : null;
}

/* ---- EXPLAIN helpers (test-only budget assertions) -------------------- */

/** The plan of the remote fast-path page (the real query, optionally filtered). */
export async function explainTimelinePage(
  db: AppDatabase,
  filter: TimelineFilter = NO_TIMELINE_FILTER
): Promise<{ detail: string }[]> {
  return await db.all<{ detail: string; }>(sql`EXPLAIN QUERY PLAN ${remotePageSql({ limit: 200, filter })}`);
}

export async function explainTimelineBuckets(
  db: AppDatabase,
  filter: TimelineFilter = NO_TIMELINE_FILTER
): Promise<{ detail: string }[]> {
  return await db.all<{ detail: string }>(sql`EXPLAIN QUERY PLAN ${remoteBucketsSql(filter)}`);
}

/** The plan of the arm-limited merged page — the viewer's hot read. */
export async function explainMergedTimelinePage(
  db: AppDatabase,
  opts: TimelinePageOptions
): Promise<{ detail: string }[]> {
  return await db.all<{ detail: string }>(sql`EXPLAIN QUERY PLAN ${mergedPageSql(opts)}`);
}

/** The plan of the unbounded merged view, kept to document what it costs. */
export async function explainMergedTimelineUnbounded(db: AppDatabase): Promise<{ detail: string }[]> {
  return await db.all<{ detail: string }>(
    sql`EXPLAIN QUERY PLAN
        SELECT * FROM (${mergedSelect(NO_TIMELINE_FILTER)}) ORDER BY timestamp DESC, sort_id DESC LIMIT 500`
  );
}

/* ---- internals -------------------------------------------------------- */

function page(
  rows: (MergedTimelineRow & { sort_id: string })[],
  limit: number,
  direction: TimelineDirection
): TimelinePage {
  // A "newer" page is read ascending so the index can stop early; the timeline
  // is always handed back newest-first.
  const ordered = direction === "newer" ? [...rows].reverse() : rows;
  const edge = direction === "newer" ? ordered[0] : ordered[ordered.length - 1];
  const nextCursor =
    rows.length === limit && edge && edge.timestamp != null
      ? { timestamp: edge.timestamp, sortId: edge.sort_id }
      : null;
  return { rows: ordered.map(stripSortId), nextCursor };
}

function stripSortId(r: MergedTimelineRow & { sort_id: string }): MergedTimelineRow {
  const { sort_id: _sortId, ...rest } = r;
  return rest;
}
