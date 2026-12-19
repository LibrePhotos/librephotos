import { z } from "zod";

/** One optional ML feature's switch in the site settings (#2217). */
const SiteFeatureState = z.object({
  // Whether the feature runs: the server environment allows it and the site switch is on.
  enabled: z.boolean(),
  // The FEATURE_* environment variable turned it off; the site switch cannot turn it back on.
  locked: z.boolean(),
  // Whether the model it runs on is on disk; null for a feature that needs no model.
  model_ready: z.boolean().nullable(),
  download_size: z.number().nullable().optional(),
});

/** The feature switches, by feature. Staff only. */
export const SiteFeatures = z.object({
  video: SiteFeatureState,
  face_detection: SiteFeatureState,
  face_cluster: SiteFeatureState,
  image_captioning: SiteFeatureState,
  reverse_geocoding: SiteFeatureState,
  scene_classification: SiteFeatureState,
  // Animated grid previews of videos (#649). Optional: older backends do not have the switch.
  video_previews: SiteFeatureState.optional(),
  // Faces in a video's later frames, not only its first (#2761). Optional: older backends do not have the switch.
  face_detection_in_videos: SiteFeatureState.optional(),
  nature_pack: SiteFeatureState.optional(),
});
export type SiteFeatures = z.infer<typeof SiteFeatures>;
export type SiteFeatureName = keyof SiteFeatures;

/** The newest Download Models job. Staff only. */
export const SiteModelDownload = z.object({
  id: z.number(),
  // "running", "finished", "failed" or "cancelled". A string, so a state a newer server adds
  // does not fail the whole settings answer (the login page reads it).
  status: z.string(),
  progress_current: z.number(),
  progress_target: z.number(),
});
export type SiteModelDownload = z.infer<typeof SiteModelDownload>;

/** The automatic library scan's last run, by username, and its next run (#235). Staff only. */
export const SiteAutoScanStatus = z.object({
  // When it last ran; null before the first run.
  last_run_at: z.string().nullable(),
  // Users whose scans of that run finished, are still queued or running, were skipped because a
  // scan of theirs was still running, or could not be scanned (or whose scan failed).
  scanned: z.string().array(),
  running: z.string().array(),
  skipped: z.string().array(),
  failed: z.string().array(),
  // The next run; null while it is off.
  next_run_at: z.string().nullable(),
  // The server's time zone, which auto_scan_time is in.
  time_zone: z.string(),
});
export type SiteAutoScanStatus = z.infer<typeof SiteAutoScanStatus>;

/** One OpenID Connect provider from the Django admin, for the Site Settings card. Staff only. */
export const SiteSsoProvider = z.object({
  name: z.string(),
  // Attached to this site; the login page offers only those.
  on_this_site: z.boolean(),
});
export type SiteSsoProvider = z.infer<typeof SiteSsoProvider>;

/** GET/POST /api/sitesettings (api/views/site_settings.py). GET is anonymous; POST is admin-only. */
export const SiteSettings = z.object({
  allow_registration: z.boolean(),
  allow_upload: z.boolean(),
  demo_site: z.boolean().optional(),
  demo_username: z.string().optional(),
  demo_password: z.string().optional(),
  skip_patterns: z.string(),
  map_api_key: z.string(),
  map_api_provider: z.string(),
  map_tile_provider: z.string(),
  // The language online map providers name places in, e.g. "de", "pt-BR" or "de,en" (#2745);
  // "" for the provider's default. Older backends lack it and always use that default.
  geocode_language: z.string().optional(),
  captioning_model: z.string(),
  // Whether captions can be generated: the image captioning switch is on and a model is picked.
  // Sent to everyone (#2211); older backends lack it and have no caption job either.
  captioning_available: z.boolean().optional(),
  // Whether things can be found: the Things switch is on (#2765). Sent to everyone; older backends
  // lack it and have no Find things job either.
  things_available: z.boolean().optional(),
  // Gone with the LLM; the server still sends "None" for older clients.
  llm_model: z.string().optional(),
  // The captions_json key the tags live under: the one tagging model's name.
  tagging_model: z.string(),
  // Older backends do not know about OCR yet. Default it instead of requiring it, so a client
  // running against such a backend still renders the rest of the settings.
  ocr_model: z.string().default("none"),
  face_recognition_model: z.string(),
  nextcloud_enabled: z.boolean().default(false),
  // Older backends do not have the setting; they never create user folders.
  auto_create_user_directory: z.boolean().default(false),
  // Largest share of a user's photos a scan may mark missing (0 to 1, #2195); older backends lack it.
  scan_missing_max_fraction: z.number().optional(),
  // Days a photo stays in the trash before the daily cleanup deletes it and its files; 0 = never
  // (#2203). Sent to every user for the trash page; older backends lack it.
  trash_retention_days: z.number().optional(),
  email_configured: z.boolean().optional(),
  // Days a "Remember me" sign-in lasts (#2024); 0 = the login page does not offer it. Sent to
  // everyone; older backends lack it and have no such option.
  remember_me_days: z.number().optional(),
  // Single sign-on (#2725); older backends lack them. The label is trimmed, at most 64 characters.
  oidc_enabled: z.boolean().optional(),
  oidc_button_label: z.string().optional(),
  oidc_allow_signup: z.boolean().optional(),
  // Staff only: the providers from the Django admin, and whether FRONTEND_BASE_URL is known.
  sso_providers: SiteSsoProvider.array().optional(),
  public_url_configured: z.boolean().optional(),
  // Always 0: the setting is gone; older clients still read the key.
  heavyweight_process: z.number().optional(),
  // Staff only, and older backends have no feature switches.
  features: SiteFeatures.optional(),
  model_download: SiteModelDownload.nullish(),
  library_watch: z.boolean().optional(),
  library_watch_limited: z.boolean().optional(),
  // The automatic library scan (#235), staff only; older backends do not have it. "off",
  // "hourly", "daily" or "custom" (on auto_scan_days, 0 = Monday); a string, so a frequency a
  // newer server adds does not fail the anonymous settings answer.
  auto_scan: z.string().optional(),
  // HH:MM in the server's time zone (auto_scan_status.time_zone).
  auto_scan_time: z.string().optional(),
  auto_scan_days: z.number().array().optional(),
  auto_scan_status: SiteAutoScanStatus.optional(),
  // The daily update check's switch (#2311), staff only; its state is GET /updates/. A 400
  // `update_check_locked` when UPDATE_CHECK=false in the server environment refuses to turn it on.
  update_check: z.boolean().optional(),
  update_check_count: z.boolean().optional(),
  update_check_count_locked: z.boolean().optional(),
  // Whether users see the What's new card once after an update (#2305). Sent to everyone; older
  // backends lack it, and have no place to remember that a user closed the card either.
  whats_new_enabled: z.boolean().optional(),
  // The support prompts: the admins' one-time thank-you dialog and Rewind's last slide, and whether
  // each user's Rewind opens once around Christmas. Sent to everyone; older backends lack both.
  support_prompts_enabled: z.boolean().optional(),
  rewind_enabled: z.boolean().optional(),
  // Who the public gallery (#434) is open to: "off", "members" or "everyone". Sent to everyone: a
  // visitor without an account gets the gallery at / when it is "everyone". A string, so a stage a
  // newer server adds does not fail the anonymous answer; older backends lack it and have none.
  public_gallery: z.string().optional(),
  // Whether search engines may index the gallery; the gallery page says noindex otherwise.
  public_gallery_indexable: z.boolean().optional(),
  // Error reporting (#2938), staff only; older backends lack all three. Where new error reports
  // go: "off" (kept on the server), "own_server" (SENTRY_DSN) or "maintainers". A string, so a
  // choice a newer server adds does not fail the answer. A 400 `error_reporting_unavailable`
  // refuses a server the environment does not name.
  error_reporting: z.string().optional(),
  // Whether SENTRY_DSN names the admin's own server, and whether the maintainers' server is set.
  error_reporting_own_server: z.boolean().optional(),
  error_reporting_maintainers: z.boolean().optional(),
  // Whether an admin answered where error reports go (first-time setup, the one-time question, the
  // Admin page) or chose Not now: the web app asks admins once while it is false. Posting true is
  // Not now; posting false changes nothing.
  error_reporting_asked: z.boolean().optional(),
});
export type SiteSettings = z.infer<typeof SiteSettings>;

/**
 * POST /api/sitesettings body: only the settings to change. A feature switch is posted flat as
 * `<feature>_enabled`; one the server environment locked is refused with a 400 naming the field.
 */
export type SiteSettingsUpdate = Partial<
  Omit<
    SiteSettings,
    | "features"
    | "model_download"
    | "heavyweight_process"
    | "library_watch_limited"
    | "auto_scan_status"
    | "sso_providers"
    | "public_url_configured"
    | "error_reporting_own_server"
    | "error_reporting_maintainers"
    | "update_check_count_locked"
  > & {
    [K in SiteFeatureName as `${K}_enabled`]: boolean;
  }
>;

/**
 * GET /api/sitesettings/trash-retention-preview/?days=N (admin): what the next daily cleanup would
 * delete with that trash retention, across every user's trash (#2203).
 */
export const TrashRetentionPreview = z.object({
  days: z.number(),
  photo_count: z.number(),
  user_count: z.number(),
});
export type TrashRetentionPreview = z.infer<typeof TrashRetentionPreview>;

export const RemovedNaturePack = z.object({ removed: z.number() });
export type RemovedNaturePack = z.infer<typeof RemovedNaturePack>;

/** GET /api/timezones/: every time zone name the date-time rules accept. */
export const Timezones = z.string().array();
export type Timezones = z.infer<typeof Timezones>;

// One entry of the backend's PROVIDER_PRESETS (api/models/email_config.py).
// Amazon SES has no fixed host, and only SendGrid a default user name.
const EmailProviderPreset = z.object({
  label: z.string(),
  host: z.string().optional(),
  port: z.number(),
  use_tls: z.boolean(),
  use_ssl: z.boolean(),
  default_username: z.string().optional(),
  help_url: z.string(),
});

/** GET/POST /api/email-config/ (admin): the instance email setup. The stored secret is never sent. */
export const EmailConfig = z.object({
  provider: z.string(),
  from_email: z.string(),
  host: z.string(),
  port: z.number(),
  use_tls: z.boolean(),
  use_ssl: z.boolean(),
  username: z.string(),
  has_secret: z.boolean(),
  is_configured: z.boolean(),
  presets: z.record(z.string(), EmailProviderPreset),
});
export type EmailConfig = z.infer<typeof EmailConfig>;

/**
 * POST /api/email-config/ body: only the fields to change. `secret` replaces the stored
 * credential when not blank, `clear_secret` wipes it.
 */
export type EmailConfigUpdate = Partial<{
  provider: string;
  from_email: string;
  host: string;
  port: number;
  use_tls: boolean;
  use_ssl: boolean;
  username: string;
  secret: string;
  clear_secret: boolean;
}>;

/** POST /api/email-config/test/: a sent test email. A failed send is an ApiError (502, code email_send_failed). */
export const EmailTestResponse = z.object({
  status: z.literal(true),
  message: z.string(),
});
export type EmailTestResponse = z.infer<typeof EmailTestResponse>;
