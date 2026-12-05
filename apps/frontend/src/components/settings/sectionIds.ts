/**
 * The anchors of the cards on /settings and /admin (#2226). They are part of the URL
 * (`/settings#settings-faces`), so links in docs, support answers and other pages depend on them:
 * rename a card, keep its id.
 */
export const SETTINGS_SECTIONS = {
  scan: "settings-scan",
  metadata: "settings-metadata",
  faces: "settings-faces",
  datetime: "settings-datetime",
  burst: "settings-burst",
  experimental: "settings-experimental",
  captions: "settings-captions",
  sharing: "settings-sharing",
  links: "settings-links",
  gallery: "settings-gallery",
  interface: "settings-interface",
  account: "settings-account",
  photos: "settings-photos",
  recognition: "settings-recognition",
  duplicates: "settings-duplicates",
} as const;

export const ADMIN_SECTIONS = {
  update: "admin-update",
  move: "admin-move",
  upgrade: "admin-upgrade",
  devices: "admin-devices",
  site: "admin-site",
  gallery: "admin-gallery",
  errors: "admin-errors",
  features: "admin-features",
  email: "admin-email",
  tools: "admin-tools",
  logs: "admin-logs",
  services: "admin-services",
  users: "admin-users",
  jobs: "admin-jobs",
} as const;
