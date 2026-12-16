/**
 * No expo imports: the app wires the real expo-media-library provider in
 * sync/run; the Node tests drive a fake provider.
 *
 * ## Why this module is written the way it is (device-run regression)
 *
 * The first physical-device run froze the whole app the moment photo-library
 * permission was granted. Three compounding causes, all fixed here — do not
 * undo any of them:
 *
 *  1. **Smart albums multiplied the work.** iOS reports ~20 overlapping smart
 *     albums (Recents, Favorites, Screenshots, Selfies, Live Photos, …) that
 *     mostly contain the *same* assets, so enumeration was O(albums × assets)
 *     with near-total duplication. We now enumerate the whole library **once**
 *     as a synthetic album ({@link LIBRARY_ALBUM_ID}) and skip smart albums —
 *     their assets are already covered — keeping only user-created albums for
 *     per-album backup selection.
 *  2. **Nothing yielded.** The page loop and the SQLite writes ran to
 *     exhaustion inside one JS task, starving the UI thread. Every page now
 *     streams: fetch → write → `await yield()`. The default yield is a
 *     macrotask, so React can commit and the live queries can repaint — which
 *     is also what makes the first screenful of photos appear long before the
 *     library finishes.
 *  3. **Everything was buffered in memory.** `fetchAll` accumulated the entire
 *     library into one array and wrote it in a single giant transaction. Pages
 *     are now written as they arrive, so rows land in the mirror incrementally.
 *
 * Two further guards: assets already written this run are never re-written
 * (`seen`), and `maxAssetsPerRun` bounds the initial pass — the fast path runs
 * `ascending` and stores a watermark, so a truncated run simply resumes where
 * it stopped on the next sync.
 */
import { z } from "zod";
import {
  albumAssetStates,
  albumMembersNotSeen,
  finishMediaScanPass,
  getMediaDiffState,
  getMediaScanPass,
  linkedAlbumsMissingFrom,
  markAlbumAssetsSeen,
  setMediaScanPass,
  unlinkVanishedAlbum,
  type AppDatabase,
  type MediaDiffState,
  type SyncLogEntry,
} from "@librephotos/local-db";
import { parseJson } from "@/lib/guards";
import type { MediaAlbum, MediaAsset, MediaLocation, MediaPage, MediaPermission, MediaProvider } from "./types";
import {
  existingAssetIds,
  getAlbumWatermark,
  getLocalAlbum,
  linkAlbumAssets,
  setAlbumWatermark,
  setMediaAccess,
  setMediaLocation,
  sweepOrphanAssets,
  unlinkAlbumAssets,
  upsertLocalAlbum,
  upsertLocalAssets,
} from "./media-store";

/** Synthetic album id used for the iOS "limited" fallback (whole selection). */
export const LIMITED_ALBUM_ID = "__limited__";
/**
 * Synthetic album id for "everything in the camera roll". Enumerated once per
 * run instead of walking every overlapping iOS smart album; it is also what the
 * user selects on the Backup screen to back up their whole library.
 */
export const LIBRARY_ALBUM_ID = "__library__";

/** True for the two synthetic albums, which query the library unscoped. */
function isSyntheticAlbum(id: string): boolean {
  return id === LIMITED_ALBUM_ID || id === LIBRARY_ALBUM_ID;
}

/**
 * Assets per provider page. Small enough that one page's native fetch + SQLite
 * write stays well inside a frame budget, large enough not to spam the bridge.
 *
 * Lowered from 200: a page is the unit between yields, so it is also the longest
 * the UI thread can be held during a scan. 100 assets is ~200 SQLite row writes,
 * which an iPhone 11 clears in a few milliseconds.
 */
const PAGE = 100;

/** Default cap on assets enumerated in a single run (the rest resumes next run). */
const MAX_ASSETS_PER_RUN = 20_000;

/** SQLite tolerates ~999 bound variables; stay comfortably under it. */
const ID_CHUNK = 400;

const defaultYield = () => new Promise<void>((r) => setTimeout(r, 0));

export class MediaAccessChangedError extends Error {
  constructor() {
    super("photo library access changed during the scan");
    this.name = "MediaAccessChangedError";
  }
}

export class DeviceSyncAbortedError extends Error {
  constructor() {
    super("device sync aborted");
    this.name = "DeviceSyncAbortedError";
  }
}

/** Coarse progress for the UI while a big library is being enumerated. */
export type DeviceSyncProgress = {
  /** Album title currently being scanned. */
  album: string;
  albumIndex: number;
  albums: number;
  /** Assets enumerated so far this run. */
  scanned: number;
  /** Best-known total for the run (sum of album counts); 0 when unknown. */
  total: number;
};

export type DeviceSyncOptions = {
  signal?: AbortSignal;
  now?: number;
  /** Page size for metadata fetches. */
  pageSize?: number;
  /** Hard cap on assets enumerated this run; the remainder resumes next run. */
  maxAssetsPerRun?: number;
  /** Title stored for the synthetic whole-library album. */
  libraryTitle?: string;
  log?: (entry: SyncLogEntry) => void;
  onProgress?: (progress: DeviceSyncProgress) => void;
  /** Yield hook between pages (defaults to a macrotask yield). */
  yield?: () => Promise<void>;
};

export type DeviceSyncResult = {
  access: "all" | "limited" | "none";
  albums: number;
  /** Distinct assets newly inserted into the mirror. */
  added: number;
  /** Distinct assets whose bytes changed (hash invalidated). */
  updated: number;
  /** Distinct assets unlinked from at least one album. */
  removed: number;
  /** Assets deleted from the device (orphaned across every album). */
  deleted: number;
  /** Asset rows written (＜ scanned when albums overlap — the dedupe metric). */
  upserted: number;
  /** Asset records read from the provider this run. */
  scanned: number;
  /** False when `maxAssetsPerRun` cut the run short; it resumes next sync. */
  complete: boolean;
  diffDue: boolean;
};

/** Mutable per-run state threaded through the album walk. */
type RunContext = {
  db: AppDatabase;
  provider: MediaProvider;
  now: number;
  pageSize: number;
  budget: number;
  freeReads: number;
  signal?: AbortSignal;
  log?: (entry: SyncLogEntry) => void;
  onProgress?: (progress: DeviceSyncProgress) => void;
  yield: () => Promise<void>;
  /** Asset ids already written this run — the cross-album dedupe. */
  seen: Set<string>;
  addedIds: Set<string>;
  updatedIds: Set<string>;
  removedIds: Set<string>;
  scanned: number;
  upserted: number;
  truncated: boolean;
  /** Progress bookkeeping. */
  album: string;
  albumIndex: number;
  albums: number;
  total: number;
  pass: ScanPass;
  access: "all" | "limited";
  userAlbumIds: string[];
  locations: Map<string, MediaLocation | null | "unknown">;
};

export const MEDIA_DIFF_INTERVAL_MS = 24 * 60 * 60 * 1000;

const PASS_ALBUMS_TTL_MS = 10 * 60 * 1000;

export const FREE_READS_PER_BUDGET = 4;

const CONFIRM_BATCH = 25;

const DiffRoundSchema = z.object({
  last: z.number().nullable(),
  cursor: z.object({ after: z.string(), createdAfter: z.number().nullable() }).nullable(),
  confirming: z.boolean(),
});

type DiffRound = z.infer<typeof DiffRoundSchema>;

const ScanPassSchema = z.object({
  startedAt: z.number(),
  requests: z.number(),
  diff: z.boolean(),
  diffed: z.array(z.string()),
  rounds: z.record(z.string(), DiffRoundSchema),
});

type ScanPass = z.infer<typeof ScanPassSchema>;

type PassAlbums = { startedAt: number; fetchedAt: number; access: "all" | "limited"; albums: MediaAlbum[] };

const passAlbums = new WeakMap<AppDatabase, PassAlbums>();

function mediaDiffDue(state: MediaDiffState, now: number): boolean {
  if (state.doneAt == null || state.requests > state.served) return true;
  return state.doneAt > now || now - state.doneAt >= MEDIA_DIFF_INTERVAL_MS;
}

function parseScanPass(raw: string): ScanPass | null {
  try {
    const parsed = ScanPassSchema.safeParse(parseJson(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function loadScanPass(db: AppDatabase, now: number): Promise<ScanPass> {
  const raw = await getMediaScanPass(db);
  const stored = raw == null ? null : parseScanPass(raw);
  if (stored) return stored;
  const state = await getMediaDiffState(db);
  const pass: ScanPass = {
    startedAt: now,
    requests: state.requests,
    diff: mediaDiffDue(state, now),
    diffed: [],
    rounds: {},
  };
  await setMediaScanPass(db, JSON.stringify(pass), now);
  return pass;
}

async function saveScanPass(ctx: RunContext): Promise<void> {
  await setMediaScanPass(ctx.db, JSON.stringify(ctx.pass), ctx.now);
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DeviceSyncAbortedError();
}

/**
 * Page through a query, handing each page to `onPage` and yielding to the event
 * loop in between so the UI thread keeps running. Stops early (and marks the run
 * truncated) once the per-run asset budget is spent.
 */
async function streamAssets(
  ctx: RunContext,
  base: { albumId?: string; createdAfter?: number; ascending?: boolean },
  onPage: (assets: MediaAsset[], page: MediaPage) => Promise<number | void>,
  resumeAfter?: string
): Promise<boolean | "rejected"> {
  let after = resumeAfter;
  for (;;) {
    throwIfAborted(ctx.signal);
    const remaining = ctx.budget - ctx.scanned;
    if (remaining <= 0) {
      ctx.truncated = true;
      return false;
    }
    let page: MediaPage;
    try {
      page = await ctx.provider.getAssets({
        ...base,
        first: Math.min(ctx.pageSize, remaining),
        after,
      });
    } catch (err) {
      if (resumeAfter != null && after === resumeAfter) return "rejected";
      throw err;
    }
    if (page.assets.length > 0) {
      const charged = await onPage(page.assets, page);
      ctx.scanned += charged ?? page.assets.length;
      ctx.freeReads += page.assets.length - (charged ?? page.assets.length);
      ctx.onProgress?.({
        album: ctx.album,
        albumIndex: ctx.albumIndex,
        albums: ctx.albums,
        scanned: ctx.scanned,
        total: ctx.total,
      });
    }
    await ctx.yield();
    if (!page.hasNextPage || page.assets.length === 0) return true;
    after = page.endCursor;
    if (ctx.scanned >= ctx.budget || ctx.freeReads >= ctx.budget * FREE_READS_PER_BUDGET) {
      ctx.truncated = true;
      return false;
    }
  }
}

/**
 * Write one page: upsert the assets we have not already written this run, then
 * link the requested ids to the album. Returns nothing — counters live on `ctx`.
 */
async function writeAssets(ctx: RunContext, albumId: string, assets: MediaAsset[], linkIds: string[]): Promise<void> {
  const fresh = assets.filter((a) => !ctx.seen.has(a.id));
  if (fresh.length > 0) {
    // "New to the mirror" has to be decided before the upsert, so the reported
    // `added` count means inserts rather than inserts-plus-updates.
    const known = await existingAssetIds(
      ctx.db,
      fresh.map((a) => a.id),
      ID_CHUNK
    );
    for (const a of fresh) {
      ctx.seen.add(a.id);
      if (!known.has(a.id)) ctx.addedIds.add(a.id);
    }
    await upsertLocalAssets(ctx.db, fresh);
    ctx.upserted += fresh.length;
  }
  if (linkIds.length > 0) (await linkAlbumAssets(ctx.db, albumId, linkIds));
}

async function syncAlbum(ctx: RunContext, album: MediaAlbum): Promise<void> {
  const stored = await getLocalAlbum(ctx.db, album.id);
  await upsertLocalAlbum(ctx.db, {
    id: album.id,
    title: album.title,
    assetCount: album.assetCount,
    modifiedAt: ctx.now,
  });

  const watermark = await getAlbumWatermark(ctx.db, album.id);
  const isFirstSync = stored == null || watermark == null;
  const albumId = isSyntheticAlbum(album.id) ? undefined : album.id;

  // ---- fast path: additions since the watermark --------------------------
  // Ascending on purpose: the watermark then advances monotonically, so a run
  // cut short by the budget resumes exactly where it stopped.
  let maxCreated = watermark ?? 0;
  let sawAny = false;
  await streamAssets(
    ctx,
    { albumId, createdAfter: isFirstSync ? undefined : (watermark ?? undefined), ascending: true },
    async (assets) => {
      sawAny = true;
      await writeAssets(
        ctx,
        album.id,
        assets,
        assets.map((a) => a.id)
      );
      if (ctx.pass.diff) {
        await markAlbumAssetsSeen(
          ctx.db,
          album.id,
          assets.map((a) => a.id),
          ctx.pass.startedAt
        );
      }
      for (const a of assets) maxCreated = Math.max(maxCreated, a.creationTime);
    }
  );
  if (sawAny) (await setAlbumWatermark(ctx.db, album.id, maxCreated, ctx.now));
  else if (isFirstSync) (await setAlbumWatermark(ctx.db, album.id, 0, ctx.now));

  if (ctx.truncated || !ctx.pass.diff || ctx.pass.diffed.includes(album.id)) return;
  if (isFirstSync) {
    ctx.pass.diffed.push(album.id);
    await saveScanPass(ctx);
    return;
  }
  await fullDiff(ctx, album, albumId);
}

function creationOf(asset: MediaAsset): number {
  return Number.isFinite(asset.creationTime) && asset.creationTime > 0 ? asset.creationTime : 0;
}

async function fullDiff(ctx: RunContext, album: MediaAlbum, albumId: string | undefined): Promise<void> {
  const round = (ctx.pass.rounds[album.id] ??= { last: null, cursor: null, confirming: false });
  if (!round.confirming) {
    if (!(await readAlbum(ctx, album, albumId, round))) return;
    round.cursor = null;
    round.confirming = true;
    await saveScanPass(ctx);
  }
  if (!(await confirmMissing(ctx, album))) return;
  delete ctx.pass.rounds[album.id];
  ctx.pass.diffed.push(album.id);
  await saveScanPass(ctx);
}

async function readAlbum(
  ctx: RunContext,
  album: MediaAlbum,
  albumId: string | undefined,
  round: DiffRound
): Promise<boolean> {
  const roundId = ctx.pass.startedAt;
  let addedLinks = 0;
  let changed = 0;

  const readPage = async (assets: MediaAsset[], page: MediaPage, createdAfter: number | null): Promise<number> => {
    const states = await albumAssetStates(
      ctx.db,
      album.id,
      assets.map((a) => a.id),
      roundId
    );
    const fresh = assets.filter((a) => states.get(a.id)?.seen !== true);
    const toWrite: MediaAsset[] = [];
    const toLink: string[] = [];
    for (const a of fresh) {
      const prev = states.get(a.id);
      if (prev === undefined) {
        toWrite.push(a);
        toLink.push(a.id);
        addedLinks += 1;
      } else if (prev.modified !== a.modificationTime) {
        toWrite.push(a);
        ctx.updatedIds.add(a.id);
        changed += 1;
      }
    }
    await writeAssets(ctx, album.id, toWrite, toLink);
    await markAlbumAssetsSeen(
      ctx.db,
      album.id,
      fresh.map((a) => a.id),
      roundId
    );
    for (const a of assets) round.last = Math.max(round.last ?? 0, creationOf(a));
    round.cursor = page.hasNextPage ? { after: page.endCursor, createdAfter } : null;
    await saveScanPass(ctx);
    return fresh.length;
  };

  const fromTime = (): Promise<boolean | "rejected"> => {
    const createdAfter = round.last == null || round.last <= 0 ? null : round.last - 1;
    return streamAssets(
      ctx,
      { albumId, ascending: true, createdAfter: createdAfter ?? undefined },
      (assets, page) => readPage(assets, page, createdAfter)
    );
  };

  let done: boolean | "rejected" = "rejected";
  if (round.cursor) {
    const { after, createdAfter } = round.cursor;
    done = await streamAssets(
      ctx,
      { albumId, ascending: true, createdAfter: createdAfter ?? undefined },
      (assets, page) => readPage(assets, page, createdAfter),
      after
    );
  }
  if (done === "rejected") done = await fromTime();
  if (addedLinks > 0 || changed > 0) {
    ctx.log?.({ op: "device", level: "info", message: `fullDiff ${album.title}: +${addedLinks} ~${changed}` });
  }
  return done === true;
}

async function locateAsset(ctx: RunContext, assetId: string): Promise<MediaLocation | null | "unknown"> {
  const known = ctx.locations.get(assetId);
  if (known !== undefined) return known;
  let location: MediaLocation | null | "unknown";
  try {
    location = await ctx.provider.locate(assetId, ctx.userAlbumIds);
  } catch {
    location = "unknown";
  }
  ctx.locations.set(assetId, location);
  return location;
}

function leftAlbum(location: MediaLocation | null, albumId: string): boolean {
  if (location == null) return true;
  if (isSyntheticAlbum(albumId)) return !location.inLibrary;
  return location.albumIds != null && !location.albumIds.includes(albumId);
}

async function confirmMissing(ctx: RunContext, album: MediaAlbum): Promise<boolean> {
  const roundId = ctx.pass.startedAt;
  let removed = 0;
  let kept = 0;
  for (;;) {
    throwIfAborted(ctx.signal);
    const remaining = ctx.budget - ctx.scanned;
    const batch = await albumMembersNotSeen(ctx.db, album.id, roundId, Math.min(CONFIRM_BATCH, Math.max(1, remaining)));
    if (batch.length === 0) break;
    if (remaining <= 0) {
      ctx.truncated = true;
      return false;
    }

    const states = await albumAssetStates(ctx.db, album.id, batch, roundId);
    const gone: string[] = [];
    const stay: string[] = [];
    const found: MediaAsset[] = [];
    for (const id of batch) {
      const location = await locateAsset(ctx, id);
      if (location !== "unknown" && leftAlbum(location, album.id)) {
        gone.push(id);
        continue;
      }
      stay.push(id);
      const asset = location === "unknown" ? null : location?.asset;
      if (asset && asset.modificationTime !== states.get(id)?.modified) {
        found.push(asset);
        ctx.updatedIds.add(id);
      }
    }
    if (gone.length > 0) {
      const access = await ctx.provider.getPermissions();
      if (!access.granted || access.accessPrivileges !== ctx.access) throw new MediaAccessChangedError();
      await unlinkAlbumAssets(ctx.db, album.id, gone);
      for (const id of gone) ctx.removedIds.add(id);
    }
    await writeAssets(ctx, album.id, found, []);
    await markAlbumAssetsSeen(ctx.db, album.id, stay, roundId);
    ctx.scanned += batch.length;
    removed += gone.length;
    kept += stay.length;
    await ctx.yield();
  }
  if (removed > 0 || kept > 0) {
    ctx.log?.({
      op: "device",
      level: "info",
      message: `fullDiff ${album.title}: -${removed}, ${kept} not read but still there`,
    });
  }
  return true;
}

async function unlinkVanishedAlbums(ctx: RunContext, albums: readonly MediaAlbum[]): Promise<void> {
  for (const albumId of await linkedAlbumsMissingFrom(ctx.db, albums.map((a) => a.id))) {
    throwIfAborted(ctx.signal);
    let gone: boolean;
    try {
      gone = await ctx.provider.albumGone(albumId);
    } catch {
      continue;
    }
    if (!gone) continue;
    const access = await ctx.provider.getPermissions();
    if (!access.granted || access.accessPrivileges !== ctx.access) throw new MediaAccessChangedError();
    for (const id of await unlinkVanishedAlbum(ctx.db, albumId)) ctx.removedIds.add(id);
    ctx.log?.({ op: "device", level: "info", message: `album ${albumId} is gone from the phone: its photos follow their other albums` });
  }
}

/**
 * Build the album list to reconcile. Under full access that is the synthetic
 * whole-library album plus the user's own albums; iOS smart albums are dropped
 * because they duplicate the library pass. Under iOS "limited" access the album
 * structure is hidden, so we sync the shown selection as one synthetic album
 * (doc 03 §4 — "sync what we're shown").
 */
async function resolveAlbums(
  provider: MediaProvider,
  access: "all" | "limited",
  libraryTitle: string
): Promise<MediaAlbum[]> {
  const head = await provider.getAssets({ first: 1, ascending: false });
  if (access === "limited") {
    return [{ id: LIMITED_ALBUM_ID, title: "Selected", assetCount: head.totalCount }];
  }
  const library: MediaAlbum = {
    id: LIBRARY_ALBUM_ID,
    title: libraryTitle,
    assetCount: head.totalCount,
  };
  const userAlbums = (await provider.getAlbums()).filter(
    (a) => a.isSmart !== true && !isSyntheticAlbum(a.id)
  );
  return [library, ...userAlbums];
}

async function listAlbums(db: AppDatabase, albums: MediaAlbum[], now: number): Promise<void> {
  for (const album of albums) {
    await upsertLocalAlbum(db, { id: album.id, title: album.title, assetCount: album.assetCount, modifiedAt: now });
  }
}

async function currentPermission(provider: MediaProvider): Promise<MediaPermission> {
  const perm = await provider.getPermissions();
  if (!perm.canAskAgain || (perm.granted && perm.location !== false)) return perm;
  if (!perm.granted) return provider.requestPermissions();
  return provider.requestPermissions().catch(() => perm);
}

/**
 * Run one device-media sync pass. Returns counts; a `none` access result is a
 * no-op (nothing to sync, no error). Idempotent + cancellable.
 */
export async function syncDeviceMedia(
  db: AppDatabase,
  provider: MediaProvider,
  opts: DeviceSyncOptions = {}
): Promise<DeviceSyncResult> {
  const now = opts.now ?? Date.now();
  const acc: DeviceSyncResult = {
    access: "none",
    albums: 0,
    added: 0,
    updated: 0,
    removed: 0,
    deleted: 0,
    upserted: 0,
    scanned: 0,
    complete: true,
    diffDue: false,
  };

  const pass = await loadScanPass(db, now);
  let cached = passAlbums.get(db);
  if (!cached || cached.startedAt !== pass.startedAt || now - cached.fetchedAt > PASS_ALBUMS_TTL_MS) {
    const perm = await currentPermission(provider);
    acc.access = perm.accessPrivileges;
    await setMediaAccess(db, perm.accessPrivileges, now);
    await setMediaLocation(db, perm.location !== false, now);
    if (!perm.granted || perm.accessPrivileges === "none") {
      passAlbums.delete(db);
      opts.log?.({ op: "device", level: "warn", message: "media permission not granted" });
      return acc;
    }
    cached = {
      startedAt: pass.startedAt,
      fetchedAt: now,
      access: perm.accessPrivileges,
      albums: await resolveAlbums(provider, perm.accessPrivileges, opts.libraryTitle ?? "All Photos"),
    };
    await listAlbums(db, cached.albums, now);
    passAlbums.set(db, cached);
  }
  acc.access = cached.access;
  const { albums } = cached;
  acc.albums = albums.length;

  const ctx: RunContext = {
    db,
    provider,
    now,
    pageSize: opts.pageSize ?? PAGE,
    budget: opts.maxAssetsPerRun ?? MAX_ASSETS_PER_RUN,
    freeReads: 0,
    signal: opts.signal,
    log: opts.log,
    onProgress: opts.onProgress,
    yield: opts.yield ?? defaultYield,
    seen: new Set(),
    addedIds: new Set(),
    updatedIds: new Set(),
    removedIds: new Set(),
    scanned: 0,
    upserted: 0,
    truncated: false,
    album: "",
    albumIndex: 0,
    albums: albums.length,
    total: albums.reduce((sum, a) => sum + (a.assetCount || 0), 0),
    pass,
    access: cached.access,
    userAlbumIds: albums.filter((a) => !isSyntheticAlbum(a.id)).map((a) => a.id),
    locations: new Map(),
  };

  try {
    for (const [index, album] of albums.entries()) {
      throwIfAborted(opts.signal);
      if (ctx.truncated) break;
      ctx.album = album.title;
      ctx.albumIndex = index;
      await syncAlbum(ctx, album);
    }
  } catch (err) {
    passAlbums.delete(db);
    throw err;
  }

  acc.added = ctx.addedIds.size;
  acc.updated = ctx.updatedIds.size;
  acc.removed = ctx.removedIds.size;
  acc.upserted = ctx.upserted;
  acc.scanned = ctx.scanned;
  acc.complete = !ctx.truncated;

  // Device-wide deletions: every asset now in no album at all. Only safe once the
  // whole library has actually been walked — after a truncated run the unread
  // assets are not orphans, they are simply unread.
  if (!ctx.truncated && pass.diff && ctx.access === "all") {
    await unlinkVanishedAlbums(ctx, albums);
  }
  if (!ctx.truncated) {
    passAlbums.delete(db);
    await finishMediaScanPass(db, pass.diff ? pass : null, now);
    acc.diffDue = mediaDiffDue(await getMediaDiffState(db), now);
    acc.deleted = (await sweepOrphanAssets(db)).length;
  }

  opts.log?.({
    op: "device",
    level: "info",
    applied: acc.added + acc.updated,
    deleted: acc.deleted,
    message:
      `${acc.albums} album(s): scanned=${acc.scanned} wrote=${acc.upserted} ` +
      `+${acc.added} ~${acc.updated} -${acc.removed} del=${acc.deleted}` +
      (acc.complete ? "" : " (partial — resumes next sync)"),
  });
  return acc;
}
