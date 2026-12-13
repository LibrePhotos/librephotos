import { sql, type SQL } from "drizzle-orm";
import { runBatch } from "../batch";
import { FINGERPRINT_PENDING, HASH_STATE_UNREADABLE } from "../schema";
import type { AppDatabase } from "../types";
import { chunk, inList, BATCH_SIZE } from "../writers";
import { appOnlyHas, clampRating, isFavoriteSql, keywordsJson } from "./local-edits";
import { detachPhotoEditsSql, renamePhotoEditsSql, SHOWN_PHOTO_EDIT } from "./local-photo-edits";

export type FolderRoot = {
  id: string;
  path: string;
  title: string | null;
  backup_selection: number;
  added_at: number | null;
  file_count: number;
  shown_count: number;
  timeline_count: number;
};

export const VISIBLE_SQL = sql`la.hidden = 0 AND la.trashed_at IS NULL`;

export function folderRoots(db: AppDatabase): Promise<FolderRoot[]> {
  return db.all<FolderRoot>(
    sql`SELECT l.id AS id, l.path AS path, l.title AS title, l.backup_selection AS backup_selection,
               l.added_at AS added_at,
               (SELECT COUNT(*) FROM local_album_asset laa WHERE laa.album_id = l.id) AS file_count,
               (SELECT COUNT(*) FROM local_album_asset laa JOIN local_asset la ON la.id = laa.asset_id
                WHERE laa.album_id = l.id AND ${VISIBLE_SQL}) AS shown_count,
               (SELECT COUNT(*) FROM local_album_asset laa JOIN local_asset la ON la.id = laa.asset_id
                WHERE laa.album_id = l.id AND ${VISIBLE_SQL} AND la.archived = 0) AS timeline_count
        FROM local_album l WHERE l.source = 'folder'
        ORDER BY l.path`
  );
}

export async function addFolderRoot(
  db: AppDatabase,
  root: { id: string; path: string; title: string; backup?: boolean },
  now = Date.now()
): Promise<string> {
  const [, existing] = await db.batch([
    db.run(
      sql`INSERT INTO local_album (id, title, source, path, added_at, backup_selection)
          VALUES (${root.id}, ${root.title}, 'folder', ${root.path}, ${now}, ${root.backup ? 1 : 0})
          ON CONFLICT DO NOTHING`
    ),
    db.get<{ id: string } | undefined>(sql`SELECT id FROM local_album WHERE path = ${root.path}`),
  ]);
  return existing?.id ?? root.id;
}

const LIVE_UPLOAD = sql`EXISTS (SELECT 1 FROM upload_queue uq WHERE uq.asset_id = la.id
                                AND uq.state IN ('pending', 'checking', 'uploading'))`;

function orphansOf(rootId: string): SQL {
  return sql`SELECT la.id FROM local_asset la
             JOIN local_album_asset laa ON laa.asset_id = la.id AND laa.album_id = ${rootId}
             WHERE NOT EXISTS (SELECT 1 FROM local_album_asset o WHERE o.asset_id = la.id AND o.album_id <> ${rootId})
               AND NOT ${LIVE_UPLOAD}`;
}

export async function removeFolderRoot(db: AppDatabase, rootId: string): Promise<void> {
  await runBatch(db, [
    sql`DELETE FROM upload_queue WHERE asset_id IN (${orphansOf(rootId)})`,
    sql`DELETE FROM local_asset WHERE id IN (${orphansOf(rootId)})`,
    sql`DELETE FROM local_album_asset WHERE album_id = ${rootId}`,
    sql`DELETE FROM local_album WHERE id = ${rootId}`,
  ]);
}

export async function mergeFolderRoot(db: AppDatabase, fromId: string, toId: string): Promise<void> {
  await runBatch(db, [
    sql`INSERT OR IGNORE INTO local_album_asset (album_id, asset_id)
        SELECT ${toId}, asset_id FROM local_album_asset WHERE album_id = ${fromId}`,
    sql`DELETE FROM local_album_asset WHERE album_id = ${fromId}`,
    sql`DELETE FROM local_album WHERE id = ${fromId}`,
  ]);
}

export async function setFolderBackup(db: AppDatabase, rootId: string, backup: boolean): Promise<void> {
  await db.run(sql`UPDATE local_album SET backup_selection = ${backup ? 1 : 0} WHERE id = ${rootId}`);
}

export type WalkedFile = {
  path: string;
  folder: string;
  name: string;
  size: number;
  mtimeMs: number;
  sidecarMs?: number | null;
  kind: "image" | "raw" | "video";
};

export type FileVersion = { size_bytes: number | null; modified_at: number | null; sidecar_modified_at?: number | null };

function sameVersion(path: string, claimed: ReadonlyMap<string, FileVersion> | undefined): SQL {
  const v = claimed?.get(path);
  if (!v) return sql``;
  const sidecar = v.sidecar_modified_at === undefined ? sql`` : sql` AND sidecar_modified_at IS ${v.sidecar_modified_at}`;
  return sql` AND size_bytes IS ${v.size_bytes} AND modified_at IS ${v.modified_at}${sidecar}`;
}

function newAssetId(path: SQL): SQL {
  return sql`CASE WHEN EXISTS (SELECT 1 FROM local_asset taken WHERE taken.id = ${path})
                  THEN ${path} || '#' || lower(hex(randomblob(6))) ELSE ${path} END`;
}

const SEPARATORS = /[\\/]+/;

function trimSeparators(path: string): string {
  return path.replace(/[\\/]+$/, "");
}

export function folderWords(rootPath: string, folder: string): string {
  const root = trimSeparators(rootPath);
  const rootName = root.split(SEPARATORS).pop() ?? root;
  const inside = trimSeparators(folder);
  const rest =
    inside.length > root.length && inside.slice(0, root.length).toLowerCase() === root.toLowerCase()
      ? inside.slice(root.length)
      : "";
  return [rootName, ...rest.split(SEPARATORS).filter((part) => part.length > 0)].join("/");
}

function dirname(path: string): string {
  const parts = trimSeparators(path).split(SEPARATORS);
  const cut = trimSeparators(path).length - (parts[parts.length - 1]?.length ?? 0);
  return trimSeparators(path.slice(0, cut));
}

function basename(path: string): string {
  return trimSeparators(path).split(SEPARATORS).pop() ?? path;
}

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function localDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function wallClockDay(ms: number): string {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function atOrBelow(path: string, column = sql`uri`): SQL {
  const p = trimSeparators(path);
  return sql`(${column} = ${p} OR substr(${column}, 1, ${p.length + 1}) IN (${`${p}/`}, ${`${p}\\`}))`;
}

const WALK_CHUNK = 500;

export function upsertWalkedSql(root: { id: string; path: string }, batch: readonly WalkedFile[], now: number): SQL[] {
  const values = sql.join(
    batch.map(
      (f) =>
        sql`(${f.path}, ${f.name}, ${folderWords(root.path, f.folder)}, ${f.size}, ${f.mtimeMs}, ${f.sidecarMs ?? null}, ${f.kind}, ${localDay(f.mtimeMs)})`
    ),
    sql`, `
  );
  const w = sql`WITH w(path, name, folder, size, mtime, sidecar, kind, day) AS (VALUES ${values})`;
  const changed = sql`(local_asset.size_bytes IS NOT w.size OR local_asset.modified_at IS NOT w.mtime)`;
  const sidecarChanged = sql`(local_asset.sidecar_modified_at IS NOT w.sidecar)`;
  const keptDate = appOnlyHas("takenAt", sql`local_asset.app_only_fields`);
  const movedFrom = sql`(SELECT MIN(o.added_at) FROM local_asset o
                         WHERE o.size_bytes = w.size AND o.modified_at = w.mtime AND o.name = w.name
                           AND NOT EXISTS (SELECT 1 FROM w v WHERE v.path = o.uri))`;
  return [
    sql`${w}
        UPDATE local_asset SET
          name = w.name, folder = w.folder, type = w.kind,
          hash = CASE WHEN ${changed} THEN NULL ELSE local_asset.hash END,
          hashed_at = CASE WHEN ${changed} THEN NULL ELSE local_asset.hashed_at END,
          hash_state = CASE WHEN ${changed} THEN NULL ELSE local_asset.hash_state END,
          md5 = CASE WHEN ${changed} THEN NULL ELSE local_asset.md5 END,
          phash = CASE WHEN ${changed} THEN NULL ELSE local_asset.phash END,
          phash_state = CASE WHEN ${changed} THEN NULL ELSE local_asset.phash_state END,
          meta_state = CASE WHEN ${changed} OR ${sidecarChanged} OR local_asset.folder IS NULL THEN 'pending' ELSE local_asset.meta_state END,
          taken_at = CASE WHEN ${changed} AND NOT ${keptDate} THEN NULL ELSE local_asset.taken_at END,
          created_at = CASE WHEN ${changed} AND NOT ${keptDate} THEN w.mtime ELSE local_asset.created_at END,
          bucket_day = CASE WHEN ${changed} AND NOT ${keptDate} THEN w.day ELSE local_asset.bucket_day END,
          trashed_at = CASE WHEN ${changed} THEN NULL ELSE local_asset.trashed_at END,
          size_bytes = w.size, modified_at = w.mtime, sidecar_modified_at = w.sidecar,
          added_at = COALESCE(local_asset.added_at, ${movedFrom}, ${now})
        FROM w WHERE local_asset.uri = w.path`,
    sql`${w}
        INSERT INTO local_asset (id, uri, name, folder, size_bytes, modified_at, sidecar_modified_at, type, created_at, bucket_day, meta_state, added_at)
        SELECT ${newAssetId(sql`w.path`)}, w.path, w.name, w.folder, w.size, w.mtime, w.sidecar, w.kind, w.mtime, w.day, 'pending',
               COALESCE(${movedFrom}, ${now})
        FROM w
        WHERE NOT EXISTS (SELECT 1 FROM local_asset la WHERE la.uri = w.path)`,
    sql`${w}
        INSERT OR IGNORE INTO local_album_asset (album_id, asset_id)
        SELECT ${root.id}, la.id FROM w JOIN local_asset la ON la.uri = w.path`,
  ];
}

export async function upsertWalkedFiles(
  db: AppDatabase,
  root: { id: string; path: string },
  files: readonly WalkedFile[],
  now = Date.now()
): Promise<number> {
  const unique = [...new Map(files.map((f) => [f.path, f])).values()];
  for (const batch of chunk(unique, WALK_CHUNK)) await runBatch(db, upsertWalkedSql(root, batch, now));
  return files.length;
}

export async function upsertLooseFile(db: AppDatabase, f: WalkedFile): Promise<string> {
  const day = localDay(f.mtimeMs);
  const changed = sql`(size_bytes IS NOT ${f.size} OR modified_at IS NOT ${f.mtimeMs})`;
  const [, , row] = await db.batch([
    db.run(
      sql`UPDATE local_asset SET
            hash = CASE WHEN ${changed} THEN NULL ELSE hash END,
            hashed_at = CASE WHEN ${changed} THEN NULL ELSE hashed_at END,
            hash_state = CASE WHEN ${changed} THEN NULL ELSE hash_state END,
            md5 = CASE WHEN ${changed} THEN NULL ELSE md5 END,
            phash = CASE WHEN ${changed} THEN NULL ELSE phash END,
            phash_state = CASE WHEN ${changed} THEN NULL ELSE phash_state END,
            size_bytes = ${f.size}, modified_at = ${f.mtimeMs}, sidecar_modified_at = ${f.sidecarMs ?? null}
          WHERE uri = ${f.path}`
    ),
    db.run(
      sql`INSERT INTO local_asset (id, uri, name, folder, size_bytes, modified_at, sidecar_modified_at, type, created_at, bucket_day, meta_state)
          SELECT ${newAssetId(sql`${f.path}`)}, ${f.path}, ${f.name}, NULL, ${f.size}, ${f.mtimeMs}, ${f.sidecarMs ?? null}, ${f.kind}, ${f.mtimeMs}, ${day}, 'done'
          WHERE NOT EXISTS (SELECT 1 FROM local_asset WHERE uri = ${f.path})`
    ),
    db.get<{ id: string } | undefined>(sql`SELECT id FROM local_asset WHERE uri = ${f.path}`),
  ]);
  return row?.id ?? f.path;
}

const NO_LIVE_UPLOAD = sql`NOT EXISTS (SELECT 1 FROM upload_queue uq WHERE uq.asset_id = local_asset.id
                                       AND uq.state IN ('pending', 'checking', 'uploading'))`;

export async function carryFlagsOfGone(db: AppDatabase, paths: readonly string[]): Promise<void> {
  for (const batch of chunk(paths, 200)) {
    const gone = sql.join(
      batch.map((p) => atOrBelow(p, sql`g.uri`)),
      sql` OR `
    );
    const leaving = sql.join(
      batch.map((p) => atOrBelow(p, sql`local_asset.uri`)),
      sql` OR `
    );
    await db.run(
      sql`UPDATE local_asset SET hidden = MAX(local_asset.hidden, f.hidden), archived = MAX(local_asset.archived, f.archived)
          FROM (SELECT g.name AS name, g.size_bytes AS size, g.modified_at AS mtime, MAX(g.hidden) AS hidden, MAX(g.archived) AS archived
                FROM local_asset g WHERE (${gone}) AND (g.hidden = 1 OR g.archived = 1)
                GROUP BY g.name, g.size_bytes, g.modified_at) f
          WHERE local_asset.name = f.name AND local_asset.size_bytes = f.size AND local_asset.modified_at = f.mtime
            AND NOT (${leaving})`
    );
  }
}

export async function removeLocalPaths(db: AppDatabase, paths: readonly string[]): Promise<void> {
  for (const batch of chunk(paths, 200)) {
    const anyOf = sql.join(
      batch.map((p) => atOrBelow(p)),
      sql` OR `
    );
    const ids = sql`SELECT id FROM local_asset WHERE ${anyOf}`;
    await runBatch(db, [
      sql`DELETE FROM upload_queue WHERE asset_id IN (${ids}) AND state NOT IN ('pending', 'checking', 'uploading')`,
      sql`DELETE FROM local_album_asset WHERE asset_id IN (${ids})`,
      sql`DELETE FROM local_asset WHERE (${anyOf}) AND ${NO_LIVE_UPLOAD}`,
    ]);
  }
}

export async function renameLocalPaths(
  db: AppDatabase,
  root: { id: string; path: string },
  renames: readonly { from: string; to: string; dir: boolean }[],
  replacedEdits: readonly string[] = []
): Promise<void> {
  const statements: SQL[] = replacedEdits.length > 0 ? [detachPhotoEditsSql(replacedEdits)] : [];
  for (const r of renames) {
    const from = trimSeparators(r.from);
    const to = trimSeparators(r.to);
    statements.push(...renamePhotoEditsSql(from, to, r.dir));
    if (!r.dir) {
      const moving = sql`EXISTS (SELECT 1 FROM local_asset src WHERE src.uri = ${from})`;
      statements.push(
        sql`DELETE FROM local_album_asset WHERE asset_id IN (SELECT id FROM local_asset WHERE uri = ${to} AND uri <> ${from})
            AND ${moving}`,
        sql`DELETE FROM local_asset WHERE uri = ${to} AND uri <> ${from} AND ${moving}`,
        sql`UPDATE local_asset SET uri = ${to}, name = ${basename(to)}, folder = ${folderWords(root.path, dirname(to))}, screenshot = NULL
            WHERE uri = ${from}`
      );
      continue;
    }
    const fromWords = folderWords(root.path, from);
    const toWords = folderWords(root.path, to);
    const replaced = sql`SELECT la.id FROM local_asset la
      WHERE substr(la.uri, 1, ${to.length + 1}) IN (${`${to}/`}, ${`${to}\\`})
        AND EXISTS (SELECT 1 FROM local_asset src WHERE src.uri = ${from} || substr(la.uri, ${to.length + 1}))`;
    statements.push(
      ...(from === to
        ? []
        : [sql`DELETE FROM local_album_asset WHERE asset_id IN (${replaced})`, sql`DELETE FROM local_asset WHERE id IN (${replaced})`]),
      sql`UPDATE local_asset SET
            uri = ${to} || substr(uri, ${from.length + 1}),
            screenshot = NULL,
            folder = CASE
              WHEN folder = ${fromWords} THEN ${toWords}
              WHEN substr(folder, 1, ${fromWords.length + 1}) = ${`${fromWords}/`} THEN ${toWords} || substr(folder, ${fromWords.length + 1})
              ELSE folder END
          WHERE substr(uri, 1, ${from.length + 1}) IN (${`${from}/`}, ${`${from}\\`})`
    );
  }
  await runBatch(db, statements);
}

export async function isKnownFile(db: AppDatabase, f: { path: string; size: number; mtimeMs: number }): Promise<boolean> {
  const row = await db.get<{ id: string } | undefined>(
    sql`SELECT id FROM local_asset WHERE uri = ${f.path} AND size_bytes = ${f.size} AND modified_at = ${f.mtimeMs}`
  );
  return row !== undefined;
}

export function knownFolderFiles(
  db: AppDatabase,
  rootId: string
): Promise<{ id: string; uri: string; size_bytes: number | null; modified_at: number | null; sidecar_modified_at: number | null }[]> {
  return db.all(
    sql`SELECT la.id AS id, la.uri AS uri, la.size_bytes AS size_bytes, la.modified_at AS modified_at,
               la.sidecar_modified_at AS sidecar_modified_at
        FROM local_album_asset laa JOIN local_asset la ON la.id = laa.asset_id
        WHERE laa.album_id = ${rootId}`
  );
}

function directlyIn(dir: string): SQL {
  const d = trimSeparators(dir);
  const rest = sql`substr(la.uri, ${d.length + 2})`;
  return sql`(substr(la.uri, 1, ${d.length + 1}) IN (${`${d}/`}, ${`${d}\\`})
              AND instr(${rest}, '/') = 0 AND instr(${rest}, '\\') = 0)`;
}

export async function knownFilesIn(
  db: AppDatabase,
  rootId: string,
  dirs: readonly string[]
): Promise<{ id: string; uri: string; size_bytes: number | null; modified_at: number | null; sidecar_modified_at: number | null }[]> {
  const out = [];
  for (const batch of chunk(dirs, 50)) {
    out.push(
      ...(await db.all<{ id: string; uri: string; size_bytes: number | null; modified_at: number | null; sidecar_modified_at: number | null }>(
        sql`SELECT la.id AS id, la.uri AS uri, la.size_bytes AS size_bytes, la.modified_at AS modified_at,
                   la.sidecar_modified_at AS sidecar_modified_at
            FROM local_album_asset laa JOIN local_asset la ON la.id = laa.asset_id
            WHERE laa.album_id = ${rootId} AND (${sql.join(batch.map(directlyIn), sql` OR `)})`
      ))
    );
  }
  return out;
}

export type PendingFile = { id: string; uri: string } & FileVersion;

export function pendingMetadata(db: AppDatabase, limit: number): Promise<PendingFile[]> {
  return db.all(
    sql`SELECT id, uri, size_bytes, modified_at, sidecar_modified_at FROM local_asset WHERE meta_state = 'pending' AND uri IS NOT NULL
        ORDER BY modified_at DESC LIMIT ${limit}`
  );
}

export type FileMetadata = {
  path: string;
  format: string | null;
  width: number | null;
  height: number | null;
  takenAt: string | null;
  takenMs: number | null;
  camera: string | null;
  cameraMake?: string | null;
  cameraModel?: string | null;
  lens: string | null;
  iso?: number | null;
  aperture?: number | null;
  focalLength?: number | null;
  focalLength35mm?: number | null;
  shutterSeconds?: number | null;
  lat: number | null;
  lon: number | null;
  durationMs?: number | null;
  rating?: number | null;
  caption?: string | null;
  keywords?: readonly string[] | null;
  subsec?: string | null;
  serial?: string | null;
  imageNumber?: number | null;
  burstMode?: number | null;
  continuousDrive?: number | null;
  sequenceNumber?: number | null;
  sidecarUnread?: boolean;
};

const wholeOrNull = (value: number | null | undefined): number | null =>
  typeof value === "number" && Number.isSafeInteger(value) ? value : null;

function sequenceColumns(m: FileMetadata): SQL[] {
  if (m.subsec === undefined && m.burstMode === undefined && m.sequenceNumber === undefined) return [];
  return [
    sql`subsec = ${m.subsec ?? null}`,
    sql`serial_number = ${m.serial?.trim() ? m.serial.trim() : null}`,
    sql`image_number = ${wholeOrNull(m.imageNumber)}`,
    sql`burst_mode = ${wholeOrNull(m.burstMode)}`,
    sql`continuous_drive = ${wholeOrNull(m.continuousDrive)}`,
    sql`sequence_number = ${wholeOrNull(m.sequenceNumber)}`,
  ];
}

const exposureValue = (value: number | null | undefined): number | null =>
  typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;

const wholeExposureValue = (value: number | null | undefined): number | null => {
  const v = exposureValue(value);
  return v === null ? null : Math.round(v);
};

function exposureColumns(m: FileMetadata): SQL {
  return sql`iso = ${wholeExposureValue(m.iso)}, aperture = ${exposureValue(m.aperture)}, focal_length = ${exposureValue(m.focalLength)},
             focal_length_35mm = ${wholeExposureValue(m.focalLength35mm)}, shutter_seconds = ${exposureValue(m.shutterSeconds)}`;
}

function keptWhenUnread(m: FileMetadata, column: string): SQL {
  return m.sidecarUnread ? sql`${sql.raw(column)} IS NOT NULL` : sql`0`;
}

function fileValue(m: FileMetadata, field: "rating" | "caption" | "keywords", value: SQL): SQL {
  return sql`CASE WHEN ${appOnlyHas(field)} OR ${keptWhenUnread(m, field)} THEN ${sql.raw(field)} ELSE ${value} END`;
}

function editedMetadata(m: FileMetadata): SQL[] {
  const out: SQL[] = [];
  if (m.durationMs !== undefined) out.push(sql`duration_ms = ${m.durationMs}`);
  if (m.rating !== undefined) {
    const rating = fileValue(m, "rating", sql`${m.rating === null ? null : clampRating(m.rating)}`);
    out.push(sql`rating = ${rating}`, sql`is_favorite = ${isFavoriteSql(rating)}`);
  }
  if (m.caption !== undefined) {
    const caption = m.caption?.trim() ? m.caption.trim() : null;
    out.push(sql`caption = ${fileValue(m, "caption", sql`${caption}`)}`);
  }
  if (m.keywords !== undefined) {
    out.push(sql`keywords = ${fileValue(m, "keywords", sql`${keywordsJson(m.keywords)}`)}`);
  }
  return out;
}

export async function applyFileMetadata(
  db: AppDatabase,
  metas: readonly FileMetadata[],
  failed: readonly string[] = [],
  claimed?: ReadonlyMap<string, FileVersion>,
  unread: readonly string[] = []
): Promise<void> {
  for (const batch of chunk(metas, BATCH_SIZE)) {
    await runBatch(
      db,
      batch.map((m) => {
        const dated = m.takenAt != null && m.takenMs != null;
        const kept = sql`(${appOnlyHas("takenAt")} OR ${keptWhenUnread(m, "taken_at")})`;
        const placed = sql`(${appOnlyHas("location")} OR ${keptWhenUnread(m, "latitude")})`;
        const created = dated ? sql`${m.takenMs}` : sql`created_at`;
        const day = dated && m.takenMs != null ? sql`${wallClockDay(m.takenMs)}` : sql`bucket_day`;
        const edited = [...editedMetadata(m), ...sequenceColumns(m)];
        const extra = edited.length > 0 ? sql`, ${sql.join(edited, sql`, `)}` : sql``;
        return sql`UPDATE local_asset SET meta_state = ${m.sidecarUnread ? "retry" : "done"}, screenshot = NULL, width = ${m.width}, height = ${m.height},
                     taken_at = CASE WHEN ${kept} THEN taken_at ELSE ${m.takenAt} END, camera = ${m.camera}, camera_make = ${m.cameraMake ?? null}, camera_model = ${m.cameraModel ?? null}, lens = ${m.lens}, ${exposureColumns(m)},
                     latitude = CASE WHEN ${placed} THEN latitude ELSE ${m.lat} END,
                     longitude = CASE WHEN ${placed} THEN longitude ELSE ${m.lon} END, format = ${m.format},
                     created_at = CASE WHEN ${kept} THEN created_at ELSE ${created} END,
                     bucket_day = CASE WHEN ${kept} THEN bucket_day ELSE ${day} END${extra}
                   WHERE uri = ${m.path}${sameVersion(m.path, claimed)}`;
      })
    );
  }
  for (const batch of chunk(failed, BATCH_SIZE)) {
    await runBatch(
      db,
      batch.map((path) => sql`UPDATE local_asset SET meta_state = 'failed', screenshot = NULL WHERE uri = ${path}${sameVersion(path, claimed)}`)
    );
  }
  for (const batch of chunk(unread, BATCH_SIZE)) {
    await runBatch(
      db,
      batch.map((path) => sql`UPDATE local_asset SET meta_state = 'retry' WHERE uri = ${path}${sameVersion(path, claimed)}`)
    );
  }
}

export async function retryMetadata(db: AppDatabase): Promise<number> {
  const rows = await db.all<{ id: string }>(
    sql`UPDATE local_asset SET meta_state = 'pending' WHERE meta_state = 'retry' AND uri IS NOT NULL RETURNING id`
  );
  return rows.length;
}

export async function requestMetadataReread(db: AppDatabase): Promise<number> {
  const rows = await db.all<{ id: string }>(
    sql`UPDATE local_asset SET meta_state = 'pending' WHERE meta_state IN ('done', 'failed') AND uri IS NOT NULL RETURNING id`
  );
  return rows.length;
}

export async function giveUpMetadata(db: AppDatabase, paths: readonly string[]): Promise<void> {
  for (const batch of chunk(paths, BATCH_SIZE)) {
    await db.run(sql`UPDATE local_asset SET meta_state = 'failed' WHERE meta_state = 'pending' AND uri IN (${inList(batch)})`);
  }
}

export async function setFileHashes(
  db: AppDatabase,
  hashes: readonly { path: string; md5: string }[],
  userId: number,
  now = Date.now(),
  claimed?: ReadonlyMap<string, FileVersion>
): Promise<void> {
  for (const batch of chunk(hashes, BATCH_SIZE)) {
    await runBatch(
      db,
      batch.map(
        (h) =>
          sql`UPDATE local_asset SET hash = ${h.md5 + String(userId)}, md5 = ${h.md5}, hashed_at = ${now}, hash_state = NULL
              WHERE uri = ${h.path}${sameVersion(h.path, claimed)}`
      )
    );
  }
}

export async function markHashUnreadable(db: AppDatabase, paths: readonly string[]): Promise<void> {
  for (const batch of chunk(paths, BATCH_SIZE)) {
    await db.run(
      sql`UPDATE local_asset SET hash_state = ${HASH_STATE_UNREADABLE} WHERE uri IN (${inList(batch)}) AND hash IS NULL`
    );
  }
}

export type LibraryScope = { rootId?: string | null };

export function libraryScope(scope: LibraryScope, row: SQL = sql`la`): SQL {
  return scope.rootId
    ? sql`EXISTS (SELECT 1 FROM local_album_asset laa WHERE laa.asset_id = ${row}.id AND laa.album_id = ${scope.rootId})`
    : sql`EXISTS (SELECT 1 FROM local_album_asset laa JOIN local_album l ON l.id = laa.album_id
                  WHERE laa.asset_id = ${row}.id AND l.source = 'folder')`;
}

const DAY = sql`COALESCE(la.bucket_day, strftime('%Y-%m-%d', la.created_at / 1000, 'unixepoch', 'localtime'))`;

export const LIBRARY_DAY_SQL = DAY;

export type LibraryAssetRow = {
  id: string;
  uri: string | null;
  name: string | null;
  type: string | null;
  width: number | null;
  height: number | null;
  created_at: number | null;
  bucket_day: string | null;
  size_bytes: number | null;
  hash: string | null;
  meta_state: string | null;
  dated: number;
  upload_state: string | null;
  on_server: number;
  modified_at: number | null;
  sidecar_modified_at: number | null;
  in_library: number;
  rating: number | null;
  favorite: number;
  duration_ms: number | null;
  added_at: number | null;
  hidden: number;
  archived: number;
  trashed_at: number | null;
  md5: string | null;
  stack_id: string | null;
  stack_count: number | null;
  raw_variant_count: number;
  edit: string | null;
};

export const LIBRARY_ASSET_COLUMNS = sql`la.id AS id, la.uri AS uri, la.name AS name, la.type AS type,
  la.width AS width, la.height AS height, ${SHOWN_PHOTO_EDIT} AS edit, la.created_at AS created_at, ${DAY} AS bucket_day,
  la.size_bytes AS size_bytes, la.hash AS hash, la.meta_state AS meta_state,
  (la.taken_at IS NOT NULL) AS dated,
  (SELECT uq.state FROM upload_queue uq WHERE uq.asset_id = la.id) AS upload_state,
  (EXISTS (SELECT 1 FROM remote_photo rp WHERE la.hash IS NOT NULL AND rp.image_hash = la.hash)
   OR EXISTS (SELECT 1 FROM upload_queue uq WHERE uq.asset_id = la.id AND uq.state IN ('done', 'skipped_exists'))) AS on_server,
  la.modified_at AS modified_at, la.sidecar_modified_at AS sidecar_modified_at,
  EXISTS (SELECT 1 FROM local_album_asset laa JOIN local_album l ON l.id = laa.album_id
          WHERE laa.asset_id = la.id AND l.source = 'folder') AS in_library,
  la.rating AS rating, COALESCE(${isFavoriteSql(sql`la.rating`)}, 0) AS favorite, la.duration_ms AS duration_ms,
  la.added_at AS added_at, la.hidden AS hidden, la.archived AS archived, la.trashed_at AS trashed_at, la.md5 AS md5,

  (SELECT s.id FROM local_stack s WHERE s.primary_id = la.id) AS stack_id,
  (SELECT s.photo_count FROM local_stack s WHERE s.primary_id = la.id) AS stack_count,
  (SELECT COUNT(*) FROM local_variant v JOIN local_asset r ON r.id = v.asset_id
   WHERE v.main_id = la.id AND r.type = 'raw') AS raw_variant_count`;

export const LIBRARY_ORDERS = ["newest", "oldest", "largest", "smallest"] as const;
export type LibraryOrder = (typeof LIBRARY_ORDERS)[number];

export const LIBRARY_MEDIA = ["all", "photos", "videos"] as const;
export type LibraryMedia = (typeof LIBRARY_MEDIA)[number];

export type LibraryFilter = { media: LibraryMedia; favorites: boolean; raw: boolean };

export const NO_LIBRARY_FILTER: LibraryFilter = { media: "all", favorites: false, raw: false };

export const PHOTOS_VIEWS = ["all", "favorites", "videos", "recent", "undated", "nolocation", "hidden", "archived", "screenshots", "documents", "trash"] as const;
export type PhotosView = (typeof PHOTOS_VIEWS)[number];

export type LibraryQuery = LibraryScope & { order?: LibraryOrder; filter?: LibraryFilter; view?: PhotosView };

function visibleSql(row: SQL): SQL {
  return sql`${row}.hidden = 0 AND ${row}.trashed_at IS NULL`;
}

function photosViewSql(view: PhotosView | undefined, inFolder: boolean, row: SQL = sql`la`): SQL {
  const visible = visibleSql(row);
  switch (view) {
    case "favorites":
      return sql`${visible} AND ${isFavoriteSql(sql`${row}.rating`)} = 1`;
    case "videos":
      return sql`${visible} AND ${row}.type = 'video'`;
    case "undated":
      return sql`${visible} AND ${row}.taken_at IS NULL AND ${row}.meta_state IN ('done', 'failed')`;
    case "nolocation":
      return sql`${visible} AND (${row}.latitude IS NULL OR ${row}.longitude IS NULL) AND ${row}.meta_state IN ('done', 'failed')`;
    case "recent":
      return visible;
    case "hidden":
      return sql`${row}.hidden = 1 AND ${row}.trashed_at IS NULL`;
    case "archived":
      return sql`${visible} AND ${row}.archived = 1`;
    case "screenshots":
      return sql`${visible} AND ${row}.screenshot = 1`;
    case "documents":
      return sql`${visible} AND ${row}.id IN (SELECT asset_id FROM local_document)`;
    case "trash":
      return sql`${row}.trashed_at IS NOT NULL`;
    default:
      return inFolder ? visible : sql`${visible} AND ${row}.archived = 0`;
  }
}

function filterSql(filter: LibraryFilter | undefined, row: SQL = sql`la`): SQL {
  const parts: SQL[] = [];
  if (filter?.media === "photos") parts.push(sql`COALESCE(${row}.type, 'image') <> 'video'`);
  if (filter?.media === "videos") parts.push(sql`${row}.type = 'video'`);
  if (filter?.favorites) parts.push(sql`${isFavoriteSql(sql`${row}.rating`)} = 1`);
  if (filter?.raw) parts.push(sql`${row}.type = 'raw'`);
  return parts.length > 0 ? sql.join(parts, sql` AND `) : sql`1 = 1`;
}

function shownIn(view: LibraryQuery, row: SQL): SQL {
  return sql`${row}.created_at IS NOT NULL AND ${photosViewSql(view.view, Boolean(view.rootId), row)} AND ${filterSql(view.filter, row)} AND ${libraryScope(view, row)}`;
}

export function stackedAway(view: LibraryQuery): SQL {
  if (view.filter?.raw) return sql`1 = 0`;
  return sql`(EXISTS (SELECT 1 FROM local_variant v JOIN local_asset vm ON vm.id = v.main_id
                      WHERE v.asset_id = la.id AND ${shownIn(view, sql`vm`)})
           OR EXISTS (SELECT 1 FROM local_stack_member m JOIN local_stack s ON s.id = m.stack_id
                      JOIN local_asset sp ON sp.id = s.primary_id
                      WHERE m.asset_id = la.id AND s.primary_id <> la.id AND ${shownIn(view, sql`sp`)}))`;
}

type OrderKey = { column: SQL; desc: boolean; name: "created_at" | "size_bytes" | "added_at" };

const ORDER_KEY: Record<LibraryOrder, OrderKey> = {
  newest: { column: sql`la.created_at`, desc: true, name: "created_at" },
  oldest: { column: sql`la.created_at`, desc: false, name: "created_at" },
  largest: { column: sql`la.size_bytes`, desc: true, name: "size_bytes" },
  smallest: { column: sql`la.size_bytes`, desc: false, name: "size_bytes" },
};

const ADDED_KEY: OrderKey = { column: sql`la.added_at`, desc: true, name: "added_at" };

function orderKey(view: LibraryQuery): OrderKey {
  return view.view === "recent" ? ADDED_KEY : ORDER_KEY[view.order ?? "newest"];
}

function viewWhere(view: LibraryQuery): SQL {
  const key = orderKey(view);
  const keyed = key.name === "created_at" ? sql`1 = 1` : sql`${key.column} IS NOT NULL`;
  return sql`la.created_at IS NOT NULL AND ${keyed} AND ${photosViewSql(view.view, Boolean(view.rootId))} AND ${filterSql(view.filter)} AND NOT ${stackedAway(view)} AND ${libraryScope(view)}`;
}

export function localTimelineDays(db: AppDatabase, view: LibraryQuery = {}): Promise<{ bucket_day: string; count: number }[]> {
  return db.all(
    sql`SELECT ${DAY} AS bucket_day, COUNT(*) AS count FROM local_asset la
        WHERE ${viewWhere(view)}
        GROUP BY 1 ORDER BY 1 DESC`
  );
}

export type LocalTimelineCursor = { key: number; id: string };

export type LocalTimelinePageOptions = LibraryQuery & { limit: number; cursor?: LocalTimelineCursor | null };

export function localTimelinePageSql(opts: LocalTimelinePageOptions): SQL {
  const key = orderKey(opts);
  const dir = key.desc ? sql`DESC` : sql`ASC`;
  const after = opts.cursor
    ? key.desc
      ? sql`(${key.column}, la.id) < (${opts.cursor.key}, ${opts.cursor.id})`
      : sql`(${key.column}, la.id) > (${opts.cursor.key}, ${opts.cursor.id})`
    : sql`1 = 1`;
  return sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_asset la
      WHERE ${viewWhere(opts)} AND ${after}
      ORDER BY ${key.column} ${dir}, la.id ${dir}
      LIMIT ${opts.limit}`;
}

export async function localTimelinePage(
  db: AppDatabase,
  opts: LocalTimelinePageOptions
): Promise<{ rows: LibraryAssetRow[]; nextCursor: LocalTimelineCursor | null }> {
  const key = orderKey(opts);
  const rows = await db.all<LibraryAssetRow>(localTimelinePageSql(opts));
  const last = rows[rows.length - 1];
  const lastKey = last ? last[key.name] : null;
  const nextCursor = rows.length === opts.limit && last && lastKey != null ? { key: lastKey, id: last.id } : null;
  return { rows, nextCursor };
}

export async function requestVideoDetails(db: AppDatabase): Promise<number> {
  const rows = await db.all<{ id: string }>(
    sql`UPDATE local_asset SET meta_state = 'pending'
        WHERE meta_state IN ('done', 'failed') AND type = 'video' AND uri IS NOT NULL RETURNING id`
  );
  return rows.length;
}

export function localAssetsByHash(db: AppDatabase, hashes: readonly string[]): Promise<LibraryAssetRow[]> {
  if (hashes.length === 0) return Promise.resolve([]);
  return db.all<LibraryAssetRow>(
    sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_asset la WHERE la.hash IN (${inList(hashes)})
        ORDER BY la.created_at DESC`
  );
}

export async function localAssetByUri(db: AppDatabase, uri: string): Promise<LibraryAssetRow | null> {
  const row = await db.get<LibraryAssetRow | undefined>(
    sql`SELECT ${LIBRARY_ASSET_COLUMNS} FROM local_asset la WHERE la.uri = ${uri} LIMIT 1`
  );
  return row ?? null;
}

export async function libraryProgress(
  db: AppDatabase
): Promise<{ files: number; pendingMetadata: number; pendingHashes: number }> {
  const row = await db.get<{ files: number; pending_meta: number | null; pending_hash: number | null } | undefined>(
    sql`SELECT COUNT(*) AS files, SUM(la.meta_state = 'pending') AS pending_meta,
               SUM(${sql.raw(FINGERPRINT_PENDING)}) AS pending_hash
        FROM local_asset la WHERE ${libraryScope({})}`
  );
  return { files: row?.files ?? 0, pendingMetadata: row?.pending_meta ?? 0, pendingHashes: row?.pending_hash ?? 0 };
}

export function pendingHashes(
  db: AppDatabase,
  limit: number
): Promise<({ id: string; uri: string } & { size_bytes: number | null; modified_at: number | null })[]> {
  return db.all(
    sql`SELECT la.id AS id, la.uri AS uri, la.size_bytes AS size_bytes, la.modified_at AS modified_at FROM local_asset la
        WHERE la.hash IS NULL AND la.hash_state IS NULL AND la.uri IS NOT NULL AND ${libraryScope({})}
        ORDER BY la.modified_at DESC LIMIT ${limit}`
  );
}
