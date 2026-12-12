import { Ionicons } from "@expo/vector-icons";

/**
 * The app's icon vocabulary, in one place.
 *
 * Icons are named *semantically* here (`myAlbums`, `viewAll`, …) and mapped to
 * a concrete glyph set exactly once, in `GLYPHS` below. Swapping icon sets — or
 * dropping `@expo/vector-icons` — is therefore a one-file change, and no screen
 * ever hard-codes a vendor glyph name.
 *
 * Never render icons as bare Unicode characters (`▦ ▧ ⌕ ↑`). That approach
 * already shipped once and rendered as blank space on iOS, whose system font
 * has no glyph for them. `@expo/vector-icons` is bundled inside Expo Go, so it
 * costs no native code and no dev build.
 */
export type IconName =
  | "explore"
  | "myAlbums"
  | "people"
  | "things"
  | "places"
  | "tags"
  | "events"
  | "folders"
  | "faces"
  | "viewAll"
  | "search"
  | "clear"
  | "photo"
  | "offline"
  | "recent"
  // viewer / lightbox
  | "back"
  | "info"
  | "star"
  | "starOutline"
  | "hide"
  | "unhide"
  | "trash"
  | "restore"
  | "edit"
  | "caption"
  | "camera"
  | "calendar"
  | "location"
  | "album"
  | "stack"
  | "similar"
  | "public"
  | "private"
  | "copy"
  | "expand"
  | "collapse"
  | "play"
  | "file"
  | "sparkle"
  | "share"
  | "more"
  | "rotateLeft"
  | "rotateRight"
  | "download"
  | "deleteForever"
  | "liveText"
  | "motion"
  // grid tiles
  | "processing"
  // main screens / account
  | "filter"
  | "select"
  | "heart"
  | "heartFilled"
  | "comment"
  | "add"
  | "video"
  | "archive"
  | "screenshot"
  | "document"
  | "noLocation"
  | "noAlbum"
  | "sharing"
  | "settings"
  | "backup"
  | "sync"
  | "server"
  | "logout"
  | "close"
  | "library"
  // album lists
  | "sort"
  | "check"
  // person page
  | "merge"
  | "lock"
  | "unlock"
  | "leave"
  | "refresh"
  | "person"
  | "zoomIn"
  | "zoomOut"
  | "pin"
  | "film"
  | "link"
  | "sunny"
  | "moon"
  | "themeAuto"
  | "jobs"
  | "pause"
  | "slideshow"
  | "alert"
  | "checkCircle"
  | "circle"
  | "plus"
  | "scanFaces"
  | "moreVertical";

type IoniconName = React.ComponentProps<typeof Ionicons>["name"];

const GLYPHS: Record<IconName, IoniconName> = {
  explore: "albums-outline",
  myAlbums: "bookmark-outline",
  people: "people-outline",
  things: "pricetags-outline",
  places: "map-outline",
  tags: "pricetag-outline",
  events: "sparkles-outline",
  folders: "folder-outline",
  faces: "happy-outline",
  viewAll: "chevron-forward",
  search: "search-outline",
  clear: "close-circle",
  photo: "image-outline",
  offline: "cloud-offline-outline",
  recent: "time-outline",
  back: "chevron-back",
  info: "information-circle-outline",
  star: "star",
  starOutline: "star-outline",
  hide: "eye-off-outline",
  unhide: "eye-outline",
  trash: "trash-outline",
  restore: "arrow-undo-outline",
  edit: "pencil",
  caption: "text-outline",
  camera: "camera-outline",
  calendar: "calendar-outline",
  location: "location-outline",
  album: "albums-outline",
  stack: "layers-outline",
  similar: "copy-outline",
  public: "globe-outline",
  private: "lock-closed-outline",
  copy: "clipboard-outline",
  expand: "chevron-down",
  collapse: "chevron-up",
  play: "play",
  file: "document-outline",
  sparkle: "sparkles-outline",
  share: "share-outline",
  more: "ellipsis-horizontal",
  rotateLeft: "return-up-back-outline",
  rotateRight: "return-up-forward-outline",
  download: "download-outline",
  deleteForever: "trash-bin-outline",
  liveText: "scan-outline",
  motion: "radio-button-on-outline",
  processing: "hourglass-outline",
  filter: "options-outline",
  select: "checkmark-circle-outline",
  heart: "heart-outline",
  heartFilled: "heart",
  comment: "chatbubbles-outline",
  add: "add-circle-outline",
  video: "videocam-outline",
  archive: "archive-outline",
  screenshot: "phone-portrait-outline",
  document: "receipt-outline",
  noLocation: "navigate-circle-outline",
  noAlbum: "file-tray-outline",
  sharing: "share-social-outline",
  settings: "settings-outline",
  backup: "cloud-upload-outline",
  sync: "sync-outline",
  server: "server-outline",
  logout: "log-out-outline",
  close: "close",
  library: "library-outline",
  sort: "swap-vertical-outline",
  check: "checkmark",
  merge: "git-merge-outline",
  lock: "lock-closed-outline",
  unlock: "lock-open-outline",
  leave: "exit-outline",
  refresh: "refresh-outline",
  person: "person-outline",
  zoomIn: "add",
  zoomOut: "remove",
  pin: "pin-outline",
  film: "film-outline",
  link: "link-outline",
  sunny: "sunny-outline",
  moon: "moon-outline",
  themeAuto: "contrast-outline",
  jobs: "list-outline",
  pause: "pause",
  slideshow: "play-circle-outline",
  alert: "alert-circle-outline",
  checkCircle: "checkmark-circle",
  circle: "ellipse-outline",
  plus: "add",
  scanFaces: "scan-outline",
  moreVertical: "ellipsis-vertical",
};

export function Icon({
  name,
  size = 20,
  color,
  testID,
}: {
  name: IconName;
  size?: number;
  color: string;
  testID?: string;
}) {
  return <Ionicons name={GLYPHS[name]} size={size} color={color} testID={testID} />;
}
