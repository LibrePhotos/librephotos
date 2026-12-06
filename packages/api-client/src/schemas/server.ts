import { z } from "zod";

/*
 * What the server says about itself (api/views/server_info.py, api/views/dataviz.py,
 * api/views/services.py). The views answer plain dicts; the response serializers of the first
 * two are in api/serializers/server.py.
 */

/** `GET /imagetag/`: the build the server runs. */
export const ImageTag = z.object({
  image_tag: z.string(),
  git_hash: z.string(),
});
export type ImageTag = z.infer<typeof ImageTag>;

/**
 * `GET /updates/` (admin, #2311): the stored result of the daily check for a newer release, and
 * what the Admin page and the sidebar show. `status` is a string, not an enum, so a state a newer
 * server adds does not fail the parse: locked, off, development (no version to compare),
 * not_checked, failed, up_to_date, available or skipped. `notice`: show the Update available card
 * and the sidebar dot (a newer release, not skipped, the card not closed in the last week).
 */
/**
 * The Windows app's built-in updater (#2788), part of `GET /updates/`. `state`: idle, downloading,
 * verifying, extracting, ready, restarting or failed (a string: a later server may add one).
 */
export const InstallState = z.object({
  /** The Windows app, in a program folder it may replace. */
  supported: z.boolean(),
  /** Why not: not_windows_app, read_only or data_in_program_folder. */
  reason: z.string().nullable(),
  state: z.string(),
  version: z.string().nullable(),
  received_bytes: z.number(),
  total_bytes: z.number().nullable(),
  /** Why the last download failed (checksum_mismatch, disk_full, ...). */
  error: z.string().nullable(),
  /** Whether the download's signature is checked too; until #2317 only its SHA-256 is. */
  signature_checked: z.boolean(),
  kind: z.string().optional(),
  layout: z.string().nullable().optional(),
  move_supported: z.boolean().optional(),
  move_reason: z.string().nullable().optional(),
});
export type InstallState = z.infer<typeof InstallState>;

export const UpdateStatus = z.object({
  enabled: z.boolean(),
  locked: z.boolean(),
  status: z.string(),
  current: z.string(),
  latest: z.string().nullable(),
  update_available: z.boolean(),
  notice: z.boolean(),
  release_url: z.string().nullable(),
  published_at: z.string().nullable(),
  checked_at: z.string().nullable(),
  /** timeout, unreachable, http_<status> or bad_response; null when the last check worked. */
  error: z.string().nullable(),
  /** windows, docker or source. */
  install_type: z.string(),
  how_to_update_url: z.string(),
  skipped_release: z.string().nullable(),
  snoozed_until: z.string().nullable(),
  /** Missing before the built-in updater (#2788). */
  install: InstallState.optional(),
});
export type UpdateStatus = z.infer<typeof UpdateStatus>;

export const WorkerIntention = z.enum(["gentle", "balanced", "fast"]);
export type WorkerIntention = z.infer<typeof WorkerIntention>;

export const MachineCapacity = z.object({
  cores: z.number(),
  cpu_source: z.string(),
  ram_total_mb: z.number(),
  ram_available_mb: z.number(),
  ram_source: z.string(),
});
export type MachineCapacity = z.infer<typeof MachineCapacity>;

export const WorkerPlan = z.object({
  intention: z.string(),
  workers: z.number(),
  heavy_workers: z.number(),
  budget_mb: z.number(),
  needed_mb: z.number(),
  limited_by: z.string(),
  fits: z.boolean(),
  web_mb: z.number(),
  sidecars_mb: z.number(),
  face_replicas: z.number(),
  face_replica_mb: z.number(),
  face_vram_mb: z.number(),
  face_device: z.string(),
  face_limited_by: z.string(),
  vram_budget_mb: z.number().nullable(),
});
export type WorkerPlan = z.infer<typeof WorkerPlan>;

export const RunningWorker = z.object({
  name: z.string(),
  slot: z.number(),
  active: z.boolean(),
  rss_mb: z.number(),
  heartbeat_at: z.string(),
  memory_recycles: z.number(),
  last_recycle: z.string(),
});
export type RunningWorker = z.infer<typeof RunningWorker>;

export const FaceServices = z.object({
  running: z.number(),
  live: z.number(),
  device: z.string().nullable(),
  rss_mb: z.array(z.number()),
  gpu_total_mb: z.number().nullable(),
  gpu_free_mb: z.number().nullable(),
});
export type FaceServices = z.infer<typeof FaceServices>;

export const ParallelWorkers = z.object({
  capacity: MachineCapacity,
  intention: z.string(),
  override: z.number().nullable(),
  face_override: z.number().nullable(),
  plans: z.array(WorkerPlan),
  workers: z.array(RunningWorker),
  face_services: FaceServices,
});

export type ParallelWorkers = z.infer<typeof ParallelWorkers>;

/** `GET /storagestats/` (bytes). */
export const StorageStats = z.object({
  total_storage: z.number(),
  used_storage: z.number(),
  free_storage: z.number(),
});
export type StorageStats = z.infer<typeof StorageStats>;

export const OfferedDrive = z.object({
  path: z.string(),
  name: z.string(),
  another_drive: z.boolean(),
  photos_not_there: z.number(),
});
export type OfferedDrive = z.infer<typeof OfferedDrive>;

export const PhotoDrive = z.object({
  watching: z.boolean(),
  switched_to: z.string(),
  offers: z.array(OfferedDrive),
});
export type PhotoDrive = z.infer<typeof PhotoDrive>;

/** `GET /serverlogs/view?lines=`: the last lines of the server log (admin). */
export const ServerLogs = z.object({
  logs: z.string(),
  count: z.number(),
});
export type ServerLogs = z.infer<typeof ServerLogs>;

/**
 * The CPU in the keys py-cpuinfo's get_cpu_info() used up to 1.6.0 (api/dataviz/cpu_info.py), with
 * numeric cache sizes. Only the first seven keys are always there; since 1.7.0 cpuinfo_version is []
 * and cpuinfo_version_string "". Every other key is left out when the platform does not tell it, or
 * reads as empty or 0 (an ARM server names no brand; Windows has no flags; model 0 has no `model`).
 */
const CpuInfo = z.object({
  python_version: z.string(),
  cpuinfo_version: z.array(z.number()),
  cpuinfo_version_string: z.string(),
  arch: z.string(),
  bits: z.number(),
  count: z.number(),
  arch_string_raw: z.string(),
  vendor_id_raw: z.string().optional(),
  hardware_raw: z.string().optional(),
  brand_raw: z.string().optional(),
  uname_string_raw: z.string().optional(),
  processor_type: z.string().optional(),
  hz_advertised_friendly: z.string().optional(),
  hz_actual_friendly: z.string().optional(),
  hz_advertised: z.array(z.number()).optional(),
  hz_actual: z.array(z.number()).optional(),
  stepping: z.number().optional(),
  model: z.number().optional(),
  family: z.number().optional(),
  flags: z.array(z.string()).optional(),
  l3_cache_size: z.number().optional(),
  l2_cache_size: z.number().optional(),
  l1_data_cache_size: z.number().optional(),
  l1_instruction_cache_size: z.number().optional(),
  l2_cache_line_size: z.number().optional(),
  l2_cache_associativity: z.number().optional(),
});

/** Photo counts over a kind of album (api/dataviz/stats.py _photo_group_stats). */
const PhotoGroupStats = z.object({
  count: z.number(),
  min: z.number().nullable(),
  max: z.number().nullable(),
  mean: z.number().nullable(),
  median: z.number().nullable(),
  min_videos: z.number().nullable(),
  max_videos: z.number().nullable(),
  mean_videos: z.number().nullable(),
  median_videos: z.number().nullable(),
});

/** One user's library in the server stats (api/dataviz/stats.py _get_user_stats). */
const UserStats = z.object({
  date_joined: z.string(),
  total_file_size_in_mb: z.number(),
  number_of_photos: z.number(),
  number_of_videos: z.number(),
  /** Optional: servers before 2026-07 (#1943) do not count them. */
  number_of_screenshots: z.number().optional(),
  number_of_documents: z.number().optional(),
  number_of_captions: z.number(),
  number_of_generated_captions: z.number(),
  album: PhotoGroupStats,
  person: z.object({
    count: z.number(),
    min: z.number().nullable(),
    max: z.number().nullable(),
    mean: z.number().nullable(),
    median: z.number().nullable(),
  }),
  number_of_clusters: z.number(),
  places: PhotoGroupStats,
  things: PhotoGroupStats,
  events: PhotoGroupStats,
  number_of_favorites: z.number(),
  number_of_hidden: z.number(),
  number_of_public: z.number(),
});

/** `GET /serverstats/` (admin): the machine and every user's library, for the bug-report download. */
export const ServerStats = z.object({
  cpu_info: CpuInfo,
  image_tag: z.string(),
  available_ram_in_mb: z.number(),
  gpu_name: z.string(),
  gpu_memory_in_mb: z.union([z.string(), z.number()]),
  total_storage_in_mb: z.number(),
  used_storage_in_mb: z.number(),
  free_storage_in_mb: z.number(),
  number_of_users: z.number(),
  users: z.array(UserStats),
});
export type ServerStats = z.infer<typeof ServerStats>;

/** `GET /services/` (admin): every sidecar service by name. */
export const ServicesList = z.object({
  services: z.record(z.string(), z.number()),
});
export type ServicesList = z.infer<typeof ServicesList>;

/**
 * `GET /services/{name}/` (admin). `enabled` and `feature_flag` are optional so that a backend
 * predating them reads as an ordinary always-on service rather than failing the parse.
 * `port_conflict` says, in English, which program holds the port of an enabled service that is
 * down, e.g. "port 8010 is used by python.exe (process ID 4321)" (#2324); null when nothing else
 * holds it, absent on older backends.
 */
export const ServiceHealth = z.object({
  service_name: z.string(),
  healthy: z.boolean(),
  enabled: z.boolean().optional(),
  feature_flag: z.string().nullable().optional(),
  port_conflict: z.string().nullable().optional(),
});
export type ServiceHealth = z.infer<typeof ServiceHealth>;

/** `POST /services/{name}/start/` and `.../stop/` (admin): what happened, in English. */
export const ServiceActionResponse = z.object({
  message: z.string(),
});
export type ServiceActionResponse = z.infer<typeof ServiceActionResponse>;

/**
 * The 503 body of `GET /healthz/ready/` (and of every other `/api/` path) while LibrePhotos is not
 * serving yet (#2310): the startup placeholder that answers on the backend port during the database
 * update says what it is doing. `reason_code` names why an update failed (`E001`: the database is
 * too old for this release, `E002`: a newer release has written it, `unknown`: anything else, the
 * reason is in the log); `version` is the release that is starting. Fixed codes only: the answer
 * is anonymous, so it never carries exception text or paths. Not in openapi.json: the placeholder
 * is not a Django view. The running server answers this path itself, with `HealthReady`.
 */
export const StartupStatus = z.object({
  status: z.enum(["starting", "updating", "failed"]),
  reason_code: z.string().optional(),
  version: z.string().optional(),
});
export type StartupStatus = z.infer<typeof StartupStatus>;

export const DesktopApp = z.object({
  available: z.boolean(),
  platform: z.string().nullable(),
  opens_with: z.string().nullable(),
  starts_with_computer: z.boolean().nullable(),
  ask_to_start_with_computer: z.boolean(),
});
export type DesktopApp = z.infer<typeof DesktopApp>;

export const ShownInFolder = z.object({ shown: z.boolean() });
export type ShownInFolder = z.infer<typeof ShownInFolder>;

/** Why the server is not serving yet; `unreachable` when nothing answered for it. */
export type BackendNotReady = {
  state: StartupStatus["status"] | "unreachable";
  /** Why an update `failed`: the server's reason code, `null` when it sent none. */
  reasonCode: string | null;
  version: string | null;
};

/** What `fetchBackendReadiness` makes of the readiness probe. */
export type BackendReadiness = { state: "ready" } | BackendNotReady;
