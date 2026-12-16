import { sql } from "drizzle-orm";
import {
  blob,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/* ---------------------------------------------------------------------- *
 * Remote mirror
 * ---------------------------------------------------------------------- */

/** One row per server Photo the user can see (own + shared). */
export const remotePhoto = sqliteTable(
  "remote_photo",
  {
    id: text("id").primaryKey(),
    imageHash: text("image_hash").notNull(),
    ownerId: integer("owner_id").notNull(),
    /** ms epoch; null => "no timestamp" (renders in the notimestamp bucket). */
    timestamp: integer("timestamp"),
    addedOn: integer("added_on").notNull(),
    /** sync ordering half 1 (keyset cursor). */
    lastModified: integer("last_modified").notNull(),
    type: text("type").notNull(), // 'image' | 'video' | 'motion_photo'
    videoLengthMs: integer("video_length_ms"),
    rating: integer("rating").notNull().default(0),
    isFavorite: integer("is_favorite", { mode: "boolean" }).notNull().default(false),
    hidden: integer("hidden", { mode: "boolean" }).notNull().default(false),
    /** Off the timeline and Memories (#545), still in albums, search and the flag screens. */
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    /** Media categories, for the timeline filter's hide-screenshots / hide-documents. */
    isScreenshot: integer("is_screenshot", { mode: "boolean" }).notNull().default(false),
    isDocument: integer("is_document", { mode: "boolean" }).notNull().default(false),
    inTrashcan: integer("in_trashcan", { mode: "boolean" }).notNull().default(false),
    removed: integer("removed", { mode: "boolean" }).notNull().default(false),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
    aspectRatio: real("aspect_ratio"),
    latitude: real("latitude"),
    longitude: real("longitude"),
    searchLocation: text("search_location"),
    dominantColor: text("dominant_color"),
    thumbhash: text("thumbhash"),
    /** 'YYYY-MM-DD' precomputed at insert (local tz) — trivial timeline GROUP BY. */
    bucketDay: text("bucket_day").notNull(),
    bucketMonth: text("bucket_month").notNull(),
  },
  (t) => [
    index("idx_remote_photo_bucket_day").on(t.bucketDay),
    index("idx_remote_photo_timestamp").on(t.timestamp),
    index("idx_remote_photo_image_hash").on(t.imageHash),
    index("idx_remote_photo_last_modified").on(t.lastModified),
    // Partial indexes keep the flag-filter screens (favorites/hidden/trash)
    // off the base table and small — they only cover the matching rows.
    index("idx_remote_photo_favorite")
      .on(t.timestamp)
      .where(sql`is_favorite = 1 AND hidden = 0 AND in_trashcan = 0 AND removed = 0`),
    index("idx_remote_photo_hidden").on(t.timestamp).where(sql`hidden = 1 AND removed = 0`),
    index("idx_remote_photo_trash").on(t.timestamp).where(sql`in_trashcan = 1 AND removed = 0`),
    index("idx_remote_photo_archived")
      .on(t.timestamp)
      .where(sql`archived = 1 AND hidden = 0 AND in_trashcan = 0 AND removed = 0`),
    index("idx_remote_photo_screenshot")
      .on(t.timestamp)
      .where(sql`is_screenshot = 1 AND hidden = 0 AND in_trashcan = 0 AND removed = 0 AND archived = 0`),
    index("idx_remote_photo_document")
      .on(t.timestamp)
      .where(sql`is_document = 1 AND hidden = 0 AND in_trashcan = 0 AND removed = 0 AND archived = 0`),
    // Covers the hot "visible timeline" predicate for the merged view + buckets.
    // Archived photos (#545) are off the timeline, so the index leaves them out.
    index("idx_remote_photo_visible")
      .on(t.timestamp, t.id)
      .where(sql`hidden = 0 AND in_trashcan = 0 AND removed = 0 AND archived = 0 AND timestamp IS NOT NULL`),
  ]
);

/** Lazy cache of the full photo-detail endpoint (EXIF/geo/captions JSON). */
export const remotePhotoDetail = sqliteTable("remote_photo_detail", {
  photoId: text("photo_id").primaryKey(),
  payload: text("payload").notNull(), // zod-validated JSON from api-client
  fetchedAt: integer("fetched_at").notNull(),
});

/** Mirror of persons for the People album grid (faces are NOT mirrored, doc 02). */
export const person = sqliteTable("person", {
  id: integer("id").primaryKey(),
  name: text("name"),
  kind: text("kind"),
  faceCount: integer("face_count"),
  coverPhotoHash: text("cover_photo_hash"),
  lastModified: integer("last_modified"),
});

export const userAlbum = sqliteTable("user_album", {
  id: integer("id").primaryKey(),
  title: text("title").notNull(),
  ownerId: integer("owner_id"),
  shared: integer("shared", { mode: "boolean" }).notNull().default(false),
  favorited: integer("favorited", { mode: "boolean" }).notNull().default(false),
  coverHash: text("cover_hash"),
  photoCount: integer("photo_count").notNull().default(0),
  createdOn: integer("created_on"),
  lastModified: integer("last_modified"),
});

export const userAlbumPhoto = sqliteTable(
  "user_album_photo",
  {
    albumId: integer("album_id").notNull(),
    photoId: text("photo_id").notNull(),
    ordering: integer("ordering").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.albumId, t.photoId] }),
    index("idx_user_album_photo_album").on(t.albumId, t.ordering),
  ]
);

export const autoAlbum = sqliteTable("auto_album", {
  id: integer("id").primaryKey(),
  title: text("title").notNull(),
  timestamp: integer("timestamp"),
  favorited: integer("favorited", { mode: "boolean" }).notNull().default(false),
  photoCount: integer("photo_count").notNull().default(0),
  coverHash: text("cover_hash"),
  lastModified: integer("last_modified"),
});

export const autoAlbumPhoto = sqliteTable(
  "auto_album_photo",
  {
    albumId: integer("album_id").notNull(),
    photoId: text("photo_id").notNull(),
    ordering: integer("ordering").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.albumId, t.photoId] }),
    index("idx_auto_album_photo_album").on(t.albumId, t.ordering),
  ]
);

/** Thing / place / tag albums — mirror the *lists* only (membership is fetched on tap). */
export const thingAlbum = sqliteTable("thing_album", {
  id: integer("id").primaryKey(),
  title: text("title").notNull(),
  photoCount: integer("photo_count").notNull().default(0),
  coverHashes: text("cover_hashes"), // json array
  lastModified: integer("last_modified"),
});

export const placeAlbum = sqliteTable("place_album", {
  id: integer("id").primaryKey(),
  title: text("title").notNull(),
  photoCount: integer("photo_count").notNull().default(0),
  geolocationLevel: integer("geolocation_level"),
  coverHashes: text("cover_hashes"),
  lastModified: integer("last_modified"),
});

export const tagAlbum = sqliteTable("tag_album", {
  id: integer("id").primaryKey(),
  title: text("title").notNull(),
  photoCount: integer("photo_count").notNull().default(0),
  coverHashes: text("cover_hashes"),
  lastModified: integer("last_modified"),
});

export const sharedFromMe = sqliteTable(
  "shared_from_me",
  {
    photoId: text("photo_id").notNull(),
    sharedToUserId: integer("shared_to_user_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.photoId, t.sharedToUserId] })]
);

export const sharedUser = sqliteTable("shared_user", {
  id: integer("id").primaryKey(),
  username: text("username"),
  firstName: text("first_name"),
  lastName: text("last_name"),
  avatarUrl: text("avatar_url"),
});

export const HASH_STATE_ICLOUD = "icloud";
export const HASH_STATE_ON_UPLOAD = "on_upload";
export const HASH_STATE_UNREADABLE = "unreadable";

export const PHASH_STATE_FAILED = "failed";
export const PHASH_STATE_RETRY = "retry";
export const HASH_STATE_RETRY = "retry";
export const FINGERPRINT_PENDING =
  "(md5 IS NULL AND hash_state IS NULL) OR (phash IS NULL AND phash_state IS NULL AND type IN ('image', 'raw'))";

export const META_STATES = ["pending", "done", "failed"] as const;
export type MetaState = (typeof META_STATES)[number];

export const localAsset = sqliteTable(
  "local_asset",
  {
    id: text("id").primaryKey(),
    name: text("name"),
    type: text("type"),
    createdAt: integer("created_at"),
    modifiedAt: integer("modified_at"),
    width: integer("width"),
    height: integer("height"),
    durationMs: integer("duration_ms"),
    uri: text("uri"),
    hash: text("hash"),
    hashedAt: integer("hashed_at"),
    /**
     * Why this asset has no hash yet, when the reason is not "nobody has tried".
     * NULL is the normal case. `'icloud'` means the bytes are not on the device
     * (iOS "Optimise iPhone Storage") — hashing them would mean downloading a
     * multi-megabyte original, so the hash pass defers them and the upload path
     * fetches them once, if and when the user actually asks for a backup.
     */
    hashState: text("hash_state"),
    bucketDay: text("bucket_day"),
    folder: text("folder"),
    sizeBytes: integer("size_bytes"),
    takenAt: text("taken_at"),
    latitude: real("latitude"),
    longitude: real("longitude"),
    camera: text("camera"),
    cameraMake: text("camera_make"),
    cameraModel: text("camera_model"),
    lens: text("lens"),
    iso: integer("iso"),
    aperture: real("aperture"),
    focalLength: real("focal_length"),
    focalLength35mm: integer("focal_length_35mm"),
    shutterSeconds: real("shutter_seconds"),
    format: text("format"),
    metaState: text("meta_state"),
    rating: integer("rating"),
    isFavorite: integer("is_favorite"),
    caption: text("caption"),
    keywords: text("keywords"),
    editedAt: integer("edited_at"),
    appOnlyFields: text("app_only_fields"),
    sidecarModifiedAt: integer("sidecar_modified_at"),
    uploadedHash: text("uploaded_hash"),
    addedAt: integer("added_at"),
    placeTown: text("place_town"),
    placeSubregion: text("place_subregion"),
    placeRegion: text("place_region"),
    placeCountry: text("place_country"),
    geocodedLat: real("geocoded_lat"),
    geocodedLon: real("geocoded_lon"),
    md5: text("md5"),
    phash: text("phash"),
    phashState: text("phash_state"),
    subsec: text("subsec"),
    serialNumber: text("serial_number"),
    imageNumber: integer("image_number"),
    burstMode: integer("burst_mode"),
    continuousDrive: integer("continuous_drive"),
    sequenceNumber: integer("sequence_number"),
    hidden: integer("hidden").notNull().default(0),
    archived: integer("archived").notNull().default(0),
    trashedAt: integer("trashed_at"),
    screenshot: integer("screenshot"),
    flagSync: integer("flag_sync").notNull().default(0),
  },
  (t) => [
    index("idx_local_asset_hash").on(t.hash),
    index("idx_local_asset_md5").on(t.md5),
    index("idx_local_asset_fingerprint_pending").on(t.modifiedAt).where(sql`${sql.raw(FINGERPRINT_PENDING)}`),
    index("idx_local_asset_trashed").on(t.trashedAt).where(sql`trashed_at IS NOT NULL`),
    index("idx_local_asset_flag_sync").on(t.id).where(sql`flag_sync <> 0`),
    index("idx_local_asset_unclassified").on(t.id).where(sql`screenshot IS NULL AND uri IS NOT NULL AND meta_state IN ('done', 'failed')`),
    index("idx_local_asset_modified").on(t.modifiedAt),
    // The merged timeline's local arm reads in (created_at, id) key order and
    // stops at its LIMIT. Without this index that arm is a full table scan plus
    // a temp B-tree over the whole camera roll — thousands of rows, on the JS
    // thread, before the viewer can paint.
    index("idx_local_asset_timeline").on(t.createdAt, t.id),
    index("idx_local_asset_bucket_day").on(t.bucketDay),
    index("idx_local_asset_size").on(t.sizeBytes, t.id),
    index("idx_local_asset_added").on(t.addedAt, t.id),
    index("idx_local_asset_meta_pending").on(t.modifiedAt).where(sql`meta_state = 'pending'`),
    index("idx_local_asset_uri").on(t.uri),
    index("idx_local_asset_place_pending")
      .on(t.id)
      .where(sql`latitude IS NOT geocoded_lat OR longitude IS NOT geocoded_lon`),
    index("idx_local_asset_place").on(t.placeCountry, t.placeRegion, t.placeTown).where(sql`place_country IS NOT NULL`),
    index("idx_local_asset_position").on(t.latitude, t.longitude).where(sql`latitude IS NOT NULL`),
  ]
);

export const LOCAL_ALBUM_SOURCES = ["device", "folder"] as const;
export type LocalAlbumSource = (typeof LOCAL_ALBUM_SOURCES)[number];

export const localAlbum = sqliteTable(
  "local_album",
  {
    id: text("id").primaryKey(),
    title: text("title"),
    assetCount: integer("asset_count"),
    modifiedAt: integer("modified_at"),
    backupSelection: integer("backup_selection").notNull().default(0),
    source: text("source").notNull().default("device"),
    path: text("path"),
    addedAt: integer("added_at"),
  },
  (t) => [uniqueIndex("idx_local_album_path").on(t.path).where(sql`path IS NOT NULL`)]
);

export const localAlbumAsset = sqliteTable(
  "local_album_asset",
  {
    albumId: text("album_id").notNull(),
    assetId: text("asset_id").notNull(),
    seenRound: integer("seen_round"),
  },
  (t) => [
    primaryKey({ columns: [t.albumId, t.assetId] }),
    index("idx_local_album_asset_asset").on(t.assetId),
  ]
);

export const localMyAlbum = sqliteTable(
  "local_my_album",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    titleKey: text("title_key").notNull(),
    coverAssetId: text("cover_asset_id"),
    createdAt: integer("created_at").notNull(),
    modifiedAt: integer("modified_at").notNull(),
  },
  (t) => [uniqueIndex("idx_local_my_album_title_key").on(t.titleKey)]
);

export const localMyAlbumAsset = sqliteTable(
  "local_my_album_asset",
  {
    albumId: integer("album_id").notNull(),
    assetId: text("asset_id").notNull(),
    addedAt: integer("added_at").notNull(),
    sizeBytes: integer("size_bytes"),
    modifiedAt: integer("modified_at"),
  },
  (t) => [
    primaryKey({ columns: [t.albumId, t.assetId] }),
    index("idx_local_my_album_asset_asset").on(t.assetId),
    index("idx_local_my_album_asset_file").on(t.sizeBytes, t.modifiedAt),
  ]
);

export const localPhotoEdit = sqliteTable(
  "local_photo_edit",
  {
    id: text("id").primaryKey(),
    uri: text("uri").notNull(),
    detached: integer("detached").notNull().default(0),
    recipe: text("recipe").notNull(),
    history: text("history").notNull(),
    historyCursor: integer("history_cursor").notNull(),
    version: integer("version").notNull(),
    width: integer("width"),
    height: integer("height"),
    sizeBytes: integer("size_bytes").notNull(),
    modifiedAt: integer("modified_at").notNull(),
    md5: text("md5"),
    updatedAt: integer("updated_at").notNull(),
  },
  (t) => [
    uniqueIndex("idx_local_photo_edit_shown").on(t.uri).where(sql`detached = 0`),
    index("idx_local_photo_edit_uri").on(t.uri),
    index("idx_local_photo_edit_file").on(t.sizeBytes, t.modifiedAt),
  ]
);

export const LOCAL_STACK_KINDS = ["burst"] as const;
export type LocalStackKind = (typeof LOCAL_STACK_KINDS)[number];

export const localVariant = sqliteTable(
  "local_variant",
  {
    assetId: text("asset_id").primaryKey(),
    mainId: text("main_id").notNull(),
  },
  (t) => [index("idx_local_variant_main").on(t.mainId)]
);

export const localStack = sqliteTable(
  "local_stack",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    primaryId: text("primary_id").notNull(),
    photoCount: integer("photo_count").notNull(),
  },
  (t) => [uniqueIndex("idx_local_stack_primary").on(t.primaryId)]
);

export const localStackMember = sqliteTable(
  "local_stack_member",
  {
    assetId: text("asset_id").primaryKey(),
    stackId: text("stack_id").notNull(),
    position: integer("position").notNull(),
  },
  (t) => [index("idx_local_stack_member_stack").on(t.stackId, t.position)]
);

export const localDuplicateDismissal = sqliteTable("local_duplicate_dismissal", {
  groupKey: text("group_key").primaryKey(),
  dismissedAt: integer("dismissed_at").notNull(),
});

export const localEvent = sqliteTable(
  "local_event",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    startAt: integer("start_at").notNull(),
    endAt: integer("end_at").notNull(),
    photoCount: integer("photo_count").notNull(),
    shownCount: integer("shown_count").notNull().default(0),
    coverAssetId: text("cover_asset_id"),
    places: text("places").notNull().default("[]"),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("idx_local_event_start").on(t.startAt), index("idx_local_event_end").on(t.endAt)]
);

export const localEventPlace = sqliteTable(
  "local_event_place",
  {
    eventId: integer("event_id").notNull(),
    name: text("name").notNull(),
    photoCount: integer("photo_count").notNull(),
    firstAt: integer("first_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.eventId, t.name] })]
);

export const localEventDirty = sqliteTable("local_event_dirty", {
  at: integer("at").primaryKey(),
});

export const localEventOld = sqliteTable(
  "local_event_old",
  {
    id: integer("id").primaryKey(),
    startAt: integer("start_at").notNull(),
    endAt: integer("end_at").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("idx_local_event_old_end").on(t.endAt)]
);

export const localEventOpen = sqliteTable("local_event_open", {
  eventId: integer("event_id").primaryKey(),
  lastId: integer("last_id"),
});

export const localEventRange = sqliteTable("local_event_range", {
  id: integer("id").primaryKey(),
  lo: integer("lo").notNull(),
  pAt: integer("p_at"),
  holdId: integer("hold_id"),
  holdStart: integer("hold_start"),
  holdEnd: integer("hold_end"),
  holdCount: integer("hold_count"),
  holdShown: integer("hold_shown"),
  holdCover: text("hold_cover"),
  holdOpen: integer("hold_open"),
  holdLast: integer("hold_last"),
  seeded: integer("seeded").notNull().default(0),
  fromAt: integer("from_at"),
  countFrom: integer("count_from"),
  nthAt: integer("nth_at"),
  cut: integer("cut"),
  hik: integer("hik"),
  stopAt: integer("stop_at"),
  openChain: integer("open_chain"),
  pending: integer("pending").notNull().default(0),
  keepFrom: integer("keep_from"),
  mark: integer("mark").notNull().default(0),
});

export const localEventRead = sqliteTable(
  "local_event_read",
  {
    at: integer("at").notNull(),
    assetId: text("asset_id").notNull(),
    town: text("town"),
    shown: integer("shown").notNull(),
    starts: integer("starts").notNull(),
    chain: integer("chain").notNull(),
  },
  (t) => [primaryKey({ columns: [t.at, t.assetId] })]
);

export const localEventBuild = sqliteTable("local_event_build", {
  chain: integer("chain").primaryKey(),
  startAt: integer("start_at").notNull(),
  endAt: integer("end_at").notNull(),
  photoCount: integer("photo_count").notNull(),
  shownCount: integer("shown_count").notNull(),
  coverAssetId: text("cover_asset_id"),
  firstId: integer("first_id"),
  secondId: integer("second_id"),
  pickId: integer("pick_id"),
  lastId: integer("last_id"),
  eventId: integer("event_id"),
});

export const localAssetSmart = sqliteTable(
  "local_asset_smart",
  {
    assetId: text("asset_id").primaryKey(),
    state: text("state").notNull().default("pending"),
    createdAt: integer("created_at"),
    shown: integer("shown").notNull().default(1),
    textState: text("text_state").notNull().default("pending"),
    documentDue: integer("document_due").notNull().default(0),
  },
  (t) => [
    index("idx_local_asset_smart_text_pending")
      .on(t.createdAt)
      .where(sql`text_state = 'pending' AND shown = 1`),
    index("idx_local_asset_smart_text_retry")
      .on(t.assetId)
      .where(sql`text_state = 'retry'`),
    index("idx_local_asset_smart_document_due")
      .on(t.assetId)
      .where(sql`document_due > 0`),
    index("idx_local_asset_smart_pending")
      .on(t.createdAt)
      .where(sql`state = 'pending' AND shown = 1`),
    index("idx_local_asset_smart_retry")
      .on(t.assetId)
      .where(sql`state = 'retry'`),
    index("idx_local_asset_smart_unshown")
      .on(t.assetId)
      .where(sql`shown = 0`),
  ]
);

export const localAssetEmbedding = sqliteTable("local_asset_embedding", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  assetId: text("asset_id").notNull().unique(),
  model: text("model").notNull(),
  sizeBytes: integer("size_bytes"),
  modifiedAt: integer("modified_at"),
  embedding: blob("embedding").notNull(),
});

export const localAssetText = sqliteTable("local_asset_text", {
  seq: integer("seq").primaryKey({ autoIncrement: true }),
  assetId: text("asset_id").notNull().unique(),
  sizeBytes: integer("size_bytes"),
  modifiedAt: integer("modified_at"),
  text: text("text").notNull(),
  blocks: text("blocks").notNull(),
  textArea: real("text_area").notNull(),
});

export const localDocument = sqliteTable("local_document", { assetId: text("asset_id").primaryKey() });

export const localAssetThing = sqliteTable(
  "local_asset_thing",
  {
    assetId: text("asset_id").notNull(),
    position: integer("position").notNull(),
    thing: text("thing").notNull(),
    createdAt: integer("created_at"),
  },
  (t) => [
    primaryKey({ columns: [t.assetId, t.position] }),
    index("idx_local_asset_thing_thing").on(t.thing, t.createdAt, t.assetId),
  ]
);

/* ---------------------------------------------------------------------- *
 * App state
 * ---------------------------------------------------------------------- */

/** One row per synced entity type; drives resumable/determinate sync. */
export const syncState = sqliteTable("sync_state", {
  entity: text("entity").primaryKey(), // 'photo' | 'person' | 'user_album' | ...
  cursorModified: integer("cursor_modified"), // keyset cursor half 1
  cursorId: text("cursor_id"), // keyset cursor half 2 (tie-break)
  lastFullSync: integer("last_full_sync"),
  status: text("status"), // 'idle' | 'running' | 'done' | 'error'
  progressCurrent: integer("progress_current").notNull().default(0),
  progressTotal: integer("progress_total").notNull().default(0),
  sweep: integer("sweep", { mode: "boolean" }).notNull().default(false),
});

export const syncSeen = sqliteTable(
  "sync_seen",
  {
    entity: text("entity").notNull(),
    id: text("id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.entity, t.id] })]
);

/** Offline mutations (doc 03 §6). Survives a wipe-and-reseed. */
export const outbox = sqliteTable(
  "outbox",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    createdAt: integer("created_at").notNull(),
    kind: text("kind").notNull(), // 'favorite' | 'hide' | 'trash' | 'album_add' | ...
    payload: text("payload"), // zod-validated json
    state: text("state").notNull().default("pending"), // pending | inflight | failed
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    /** ms-epoch an `inflight` row was claimed (stale-claim recovery on crash). */
    inflightAt: integer("inflight_at"),
    /** Earliest ms-epoch a failed row may be retried (exponential backoff). */
    nextAttemptAt: integer("next_attempt_at"),
    retries: integer("retries").notNull().default(0),
  },
  (t) => [index("idx_outbox_state").on(t.state)]
);

export const photoEditBase = sqliteTable("photo_edit_base", {
  photoId: text("photo_id").primaryKey(),
  imageHash: text("image_hash").notNull(),
  rating: integer("rating").notNull(),
  isFavorite: integer("is_favorite", { mode: "boolean" }).notNull(),
  hidden: integer("hidden", { mode: "boolean" }).notNull(),
  archived: integer("archived", { mode: "boolean" }).notNull(),
  inTrashcan: integer("in_trashcan", { mode: "boolean" }).notNull(),
});

/** Upload queue (doc 03 §5). Survives a wipe-and-reseed. */
export const uploadQueue = sqliteTable(
  "upload_queue",
  {
    assetId: text("asset_id").primaryKey(),
    // pending | checking | uploading | done | failed | skipped_exists
    state: text("state").notNull().default("pending"),
    progress: real("progress").notNull().default(0),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    enqueuedAt: integer("enqueued_at"),
    /** Earliest ms-epoch a failed item may be retried (exponential backoff). */
    nextAttemptAt: integer("next_attempt_at"),
    /**
     * The server photo `/api/upload/complete/` answered with (#2740). Matches the
     * mirror row even when the bytes that went out no longer hash to
     * `local_asset.hash` (an iOS edit between the hash pass and the upload).
     */
    serverPhotoId: text("server_photo_id"),
    /**
     * ms epoch when the mirror first held this upload's photo with a thumbnail.
     * Until then a done row is "processing on the server". Set once and kept, so
     * a photo later deleted on the server, or a mirror wiped for a re-seed, does
     * not count as processing again.
     */
    serverReadyAt: integer("server_ready_at"),
    uploadId: text("upload_id"),
    uploadOffset: integer("upload_offset").notNull().default(0),
  },
  (t) => [index("idx_upload_queue_state").on(t.state)]
);

/**
 * Durable job queue (doc 03 §1) — the sync engine's driver.
 *
 * The pipeline used to be one `await` chain, so the only record of progress was
 * the JS call stack: a reload discarded it and the whole sequence restarted from
 * the top, which on a 2867-photo library meant hashing never resumed and uploads
 * (last in the chain) never began at all. Every unit of work is now a row here,
 * so progress is durable, a killed process resumes, and no step can starve the
 * one behind it — the worker picks by priority, not by position in a chain.
 *
 * Deliberately shaped like the `outbox` and `upload_queue` tables that already
 * work this way (attempts / next_attempt_at / last_error), rather than inventing
 * a third convention.
 */
export const jobQueue = sqliteTable(
  "job_queue",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind").notNull(), // see sync/jobs/types JOB_KINDS
    /**
     * Identity of the unit of work. At most one *live* (pending|running) row may
     * carry a given key, so re-enqueuing the same work — which every trigger,
     * foreground event and chained job does constantly — updates nothing instead
     * of piling up duplicates.
     */
    dedupeKey: text("dedupe_key").notNull(),
    payload: text("payload"), // json
    state: text("state").notNull().default("pending"), // pending | running | done | failed
    /** Lower runs first. Interactive work (remote delta) outranks background. */
    priority: integer("priority").notNull().default(100),
    attempts: integer("attempts").notNull().default(0),
    /** Earliest ms-epoch this job may be claimed (exponential backoff). */
    nextAttemptAt: integer("next_attempt_at").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    startedAt: integer("started_at"),
    finishedAt: integer("finished_at"),
    lastError: text("last_error"),
  },
  (t) => [
    // The "next eligible job" probe, in exactly the order the claim uses it.
    index("idx_job_queue_ready").on(t.state, t.priority, t.nextAttemptAt, t.id),
    // Queue-depth-per-kind for the status screens.
    index("idx_job_queue_kind").on(t.kind, t.state),
    // Dedupe guard. Partial, so a finished row never blocks re-enqueuing the
    // same work later (a device_scan chunk runs again on the next sync).
    uniqueIndex("idx_job_queue_dedupe")
      .on(t.dedupeKey)
      .where(sql`state IN ('pending', 'running')`),
  ]
);

/** Explicit offline thumbnail store with LRU eviction (doc 01). */
export const thumbCache = sqliteTable(
  "thumb_cache",
  {
    photoId: text("photo_id").primaryKey(),
    filePath: text("file_path").notNull(),
    sizeBytes: integer("size_bytes").notNull().default(0),
    lastUsed: integer("last_used").notNull().default(0),
  },
  (t) => [index("idx_thumb_cache_last_used").on(t.lastUsed)]
);

/**
 * Diagnostics ring buffer for sync runs (doc 03 §8). One row per meaningful
 * step (a pull page, a reseed, an integrity check). Capped in code
 * (see queries/sync-log). `cursor` records the durable resume token at the time
 * of the entry so a bug report can be reconstructed.
 */
export const syncLog = sqliteTable(
  "sync_log",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    ts: integer("ts").notNull(),
    op: text("op"), // 'pull' | 'seed' | 'reseed' | 'integrity' | 'run' | ...
    entity: text("entity"),
    level: text("level").notNull().default("info"), // info | warn | error
    applied: integer("applied"), // rows upserted
    deleted: integer("deleted"), // tombstones applied
    durationMs: integer("duration_ms"),
    cursor: text("cursor"),
    message: text("message"),
  },
  (t) => [index("idx_sync_log_ts").on(t.ts)]
);

/**
 * Small key/value store for app-level sync metadata that isn't per-entity —
 * e.g. the last-seen `favorite_min_rating` (a change forces a reseed, doc 03
 * §3) and the last integrity snapshot. Survives a mirror wipe; cleared only on
 * logout.
 */
export const appMeta = sqliteTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value"),
  updatedAt: integer("updated_at"),
});

export const schema = {
  remotePhoto,
  remotePhotoDetail,
  person,
  userAlbum,
  userAlbumPhoto,
  autoAlbum,
  autoAlbumPhoto,
  thingAlbum,
  placeAlbum,
  tagAlbum,
  sharedFromMe,
  sharedUser,
  localAsset,
  localAlbum,
  localAlbumAsset,
  localVariant,
  localStack,
  localStackMember,
  localDuplicateDismissal,
  syncState,
  outbox,
  uploadQueue,
  jobQueue,
  thumbCache,
  syncLog,
  appMeta,
};

export type Schema = typeof schema;

export type RemotePhotoTableRow = typeof remotePhoto.$inferSelect;
export type LocalAssetRow = typeof localAsset.$inferSelect;
export type LocalAssetInsert = typeof localAsset.$inferInsert;
export type LocalAlbumRow = typeof localAlbum.$inferSelect;
export type UploadQueueRow = typeof uploadQueue.$inferSelect;
export type OutboxTableRow = typeof outbox.$inferSelect;
export type JobQueueTableRow = typeof jobQueue.$inferSelect;
