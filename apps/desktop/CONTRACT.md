# Viewer contract: Rust core <-> UI

The prototype of the local Photos-style viewer (see `plans/desktop/README.md`, section 4.2).
Rust lives in `src-tauri/`, the UI in `src/`. This file is the only thing both sides rely on;
`src/ipc.ts` mirrors it in TypeScript. Change both together.

## Commands (`invoke`)

All paths are absolute OS paths (`C:\Users\...` on Windows). Errors reject with a string.

| Command | Args | Returns |
|---|---|---|
| `initial_path` | none | `string \| null`: on macOS the last file Finder opened with the app (an Apple Event) before the UI asked, otherwise the file or folder given on the command line (first non-flag argument), or null. Without one the UI starts in the library. The UI listens for `viewer://open` before it asks, so a file opened in between is never lost. |
| `list_folder` | `{ path }` (a file or a folder) | `FolderListing` |
| `image_info` | `{ path }` | `ImageInfo` |
| `write_metadata` | `{ path, edits: MetadataEdits, target: "sidecar" \| "file", seen: { modifiedMs, sidecarMs } \| null }` | `WriteOutcome`; saves rating, caption, keywords and date taken (see "Edits") |
| `open_external` | `{ url }` | `null`; opens an `https://` link in the default browser (anything else rejects) |
| `trash_file` | `{ path }` | `null`; moves the file to the Recycle Bin / Trash |
| `without_recycle_bin` | `{ paths }` | `string[]`: the paths for which the app cannot confirm that `trash_file` puts the file in the Recycle Bin. On Windows a path counts unless it exists, resolves (links, junctions, `subst`) to the same volume, that volume is a fixed disk, no policy turns the bin off (`NoRecycleFiles`), its bin is not set to delete at once (`NukeOnDelete`) and the file fits its size (`MaxCapacity` or the `RecycleBinSize` policy, else a tenth of the first 40 GB and a twentieth of the rest); a network path always counts. Elsewhere only a missing path counts, as the Trash there refuses what it cannot take. |
| `rotate_file` | `{ path, clockwise }` | `number`: the file's new modified time (ms). Rotates the file on disk losslessly where possible (EXIF orientation for JPEG/HEIC/TIFF, otherwise decode, rotate, re-encode; an animated PNG, or one whose compressed XMP inflates to more than 8 MB in all, rejects, and the UI says it rotated in view only). The UI busts its cache with the new mtime. |
| `reveal_in_folder` | `{ path }` | `null`; opens Explorer/Finder/file manager with the file selected |
| `copy_image` | `{ path, edit: string \| null }` | `null`; puts the decoded image (orientation applied), or the edited picture when `edit` is given, on the clipboard |
| `prewarm_thumbs` | `{ paths }` | `number` queued. Replaces the pre-warm list: Rust makes the `thumb` of each file (in the given order, nearest first) into the disk cache when no other request is waiting, skipping files already cached. `[]` cancels. |
| `remember_folder` | `{ path }` | `boolean`: in the macOS App Store build (sandboxed) keeps a security-scoped bookmark of a folder the user picked, so the app can read it again after a restart; `false` and nothing stored elsewhere |
| `clear_cache` | none | `number`: bytes deleted from the disk cache (also cancels pre-warming) |
| `missing_decoder` | `{ path }` | `string \| null`; on Linux the sentence to show when the system's libheif, or its decoder for this HEIC or AVIF picture, is not installed; `null` everywhere else |
| `video_player` | `{ path }` or `{ src }` (a server media URL) | `{ state: "ready", seconds: number \| null }`: an ffmpeg on the computer converts this video, `seconds` is its length; `{ state: "missing" \| "incomplete", install: string \| null }`: no ffmpeg, or none with the decoder, and the command that installs one; `{ state: "broken" }`: ffmpeg can't read the file either, and always on Windows and macOS |
| `choose_default_viewer` | none | `boolean`; Windows: `false`, after opening Settings > Apps > Default apps at this app's page (`ms-settings:defaultapps?registeredAppUser=LibrePhotos%20Viewer`, or `registeredAppMachine=`, or plain `ms-settings:defaultapps` when the app is not registered). Linux: `true` once `xdg-mime` made the installed desktop entry the default of every type in `tauri.linux.conf.json`; rejects for an AppImage or a build without the entry. macOS rejects with "not supported yet". |
| `tile_info` | `{ path }` | `TileInfo \| null`: the deep-zoom pyramid of a big picture, or null when it is not tiled (see "Tiles"). Cheap (header only) except for RAW, where it develops the file once. Makes the picture the one whose pyramid is filled in the background. |
| `places_lookup` | `{ points: { lat, lon }[] }` (at most 4,096) | `(Place \| null)[]`, one per point in order: the nearest bundled town within 50 km, or null (also for an invalid point). See "Places" |
| `places_search` | `{ query, limit }` | `Place[]` (at most 20, `distanceKm` 0): the towns whose words start with the query's words, the first query word on the town's name; exact names first, then by population. Query, town, region and country words are compared folded (NFD without marks, lower case), so *zurich* finds Zürich |
| `places_version` | none | the bundled data's version: `"GeoNames <date> <crc32 of places.bin>"` |
| `ml_pack_status` | `{ id }` | `PackStatus \| null` (null for an unknown pack). See "Smart search" |
| `ml_pack_install` | `{ id }` | `PackStatus`; starts the download of the pack and the packs it requires (or keeps a running one going; a cancelled one ends first). Rejects where the pack cannot run |
| `ml_pack_cancel` | `{ id }` | `boolean`: a download was running and stops within about 100 ms, also while it waits for the server; its `.part` files stay for a resume |
| `ml_pack_remove` | `{ id }` | `null`; cancels, waits for the download to end, deletes the pack's folder and the packs only it needs. A folder that cannot be deleted (Windows keeps a loaded `onnxruntime.dll`) gets a `.remove` marker: not ready, purged at the next start |
| `smart_release` | none | `null`; frees the models and the vectors in memory (smart search was turned off) |
| `smart_info` | none | `{ model, thingsVersion }`: what an embedding row is computed with (`openclip_vitb32`, a hash of `tags.txt` and the rules) |
| `smart_embed` | `{ items: { id, path, embedding: base64 \| null }[] }` (16 at a time) | `{ onBattery, results: { id, outcome: "done" \| "failed" \| "retry", embedding: base64 \| null, things: string[] }[] }`: the 512 raw values (float16, little-endian) of the visual tower for each picture, decoded to fit 1080 px like the server's big thumbnail, and its Things; an item with `embedding` is only tagged again and answered without one. `failed`: the file can be read but not decoded (a decoder that panics counts too); `retry`: it cannot be read now. On battery (Windows) one picture is decoded at a time |
| `text_read` | `{ items: { id, path }[] }` (4 at a time) | `{ onBattery, results: { id, outcome: "done" \| "failed" \| "retry", found: { text, blocks: { text, box }[], textArea } \| null }[] }`: the lines in reading order (at most 500 blocks, 20,000 characters), each `box` four corners as shares of the upright picture, and the share of the picture the boxes cover. Outcomes as for `smart_embed` |
| `text_release` | none | `null`; frees the text models in memory (text in pictures was turned off) |
| `smart_search` | `{ query }` | `{ id, score }[]`: library rows by cosine to the query (`[query, "a photo of {query}."]`, each normalised, summed, normalised), at least 0.15, best first, at most 1,000 |
| `smart_similar` | `{ id }` | `{ id, score }[]`: rows whose raw inner product with the row's embedding is at least 138.9, best first, at most 100, without the row itself |
| `tile_release` | `{ path }` | `null`; the UI no longer shows tiles of `path` (it moved on to another picture): stop the background fill. |

```ts
type FileKind = "image" | "raw" | "video";
type FileEntry = { path: string; name: string; size: number; modifiedMs: number; sidecarMs: number | null; kind: FileKind };
type FolderListing = { folder: string; files: FileEntry[]; index: number; limited: boolean }; // index of `path` when it is a file, else 0; limited: the sandbox let the app read only this file, so `files` holds just it
type TileInfo = { width: number; height: number; tileSize: number; levels: number }; // displayed full size
type ImageInfo = {
  path: string; name: string; size: number; modifiedMs: number;
  format: string;                 // "JPEG", "HEIC", "Canon CR3", ...
  width: number | null; height: number | null;   // after orientation
  takenAt: string | null;         // ISO 8601 local time from EXIF DateTimeOriginal
  cameraMake: string | null; cameraModel: string | null; lens: string | null;
  exposure: string | null;        // "1/250 s"
  fNumber: string | null;         // "f/2.8"
  iso: number | null;
  focalLength: string | null;     // "35 mm"
  gps: { lat: number; lon: number } | null;
  extra: [string, string][];      // any other interesting tags, label + value
  rating: number | null;          // 0-5: sidecar xmp:Rating > embedded XMP > EXIF Rating
  caption: string | null;         // sidecar dc:description > embedded XMP > EXIF ImageDescription (camera placeholders dropped)
  keywords: string[];             // dc:subject + leaves of lr:hierarchicalSubject, each from the sidecar when it has them
  sidecar: string | null;         // the XMP sidecar read (and written to), if any
  writableInFile: boolean;        // write_metadata can target "file" (JPEG)
  durationMs: number | null;      // a video's length
  videoCodec: string | null;      // a video's codec by ffprobe's name ("h264", "hevc"), as the server's video_codec
  unread: "file" | "sidecar" | null; // what could not be read just now (locked, denied, drive gone); never cached, and bulk edits refuse it
};
type MetadataEdits = { rating?: number; caption?: string; keywords?: string[]; takenAt?: string; location?: { lat: number; lon: number } | null };  // "" clears a text, location null removes the position
type Place = { town: string; subregion: string; region: string; country: string; countryCode: string; lat: number; lon: number; distanceKm: number };
type WriteOutcome = { modifiedMs: number; sidecar: string | null; sidecarMs: number | null; wroteFile: boolean };  // mtimes after the write, read under the lock
```

`takenAt` follows the server's date rules: XMP `photoshop:DateCreated` (sidecar, else embedded) wins,
then the sidecar's `exif:DateTimeOriginal`, then EXIF `DateTimeOriginal` / `DateTime` (RAW: its own
capture time). A sidecar's `exif:GPSLatitude`/`GPSLongitude` win over the EXIF position.

Supported extensions (case-insensitive), used by `list_folder` filtering and file associations:
`jpg jpeg jpe jfif png gif webp bmp tif tiff heic heif hif avif jxl` (image),
`dng cr2 cr3 nef nrw arw srf sr2 orf rw2 raf pef srw raw rwl 3fr erf kdc mrw x3f` (raw),
`mp4 mov m4v webm mkv avi` (video: listed so the filmstrip shows them; the UI plays them with `<video>` via `full`).

Sort order: natural, case-insensitive by file name (`IMG_2.jpg` before `IMG_10.jpg`), like Explorer.

## Events (Rust -> UI)

| Event | Payload | When |
|---|---|---|
| `ml://pack` | `PackStatus` | A pack's download moved (at most every 250 ms) or ended (ready, failed, cancelled, removed). |
| `viewer://open` | `{ path: string }` | A file to show now: on Windows and Linux a second launch (double-click in Explorer while running) forwarded it; on macOS Finder or `open` sent it as an Apple Event to the running app. The UI switches to it and focuses. |

Drag and drop of files onto the window is handled in the UI with `getCurrentWebview().onDragDropEvent`.

## The `lpview` URI scheme (pixels)

URL shape (built by `src/ipc.ts` `imageUrl()`):

- Windows (WebView2): `http://lpview.localhost/<kind>?path=<encodeURIComponent(path)>&w=<px>&h=<px>&v=<modifiedMs>[&p=low]`
- macOS/Linux: `lpview://localhost/<kind>?path=...&w=...&h=...&v=...[&p=low]`

`p` is a scheduling hint, not part of the picture's identity: no `p` (the stage, its neighbours) is
served before `p=low` (the filmstrip), which is served before pre-warming. Pre-warming's own lane
is never reachable from a URL: `p=idle` is read as `p=low`. The filmstrip also hands
out its loads a few at a time, visible items centre-out first (`src/lib/thumbQueue.ts`), since the
webview sends all `<img>` requests at once and in DOM order.

| kind | Meaning |
|---|---|
| `thumb` | Fast small image, long edge <= 320 px. Prefer the embedded EXIF/RAW thumbnail; may be lower quality. Must answer in a few ms when an embedded thumbnail exists. |
| `screen` | Fits inside `w` x `h` device pixels (never upscaled), orientation applied. |
| `tile` | One tile of the deep-zoom pyramid (see "Tiles"); takes `level`, `x`, `y` instead of `w`/`h`. |
| `full` | Original resolution, orientation applied. For RAW: a full develop with [FlashRaw](https://github.com/ybouane/flashraw) (`thumb`/`screen` use its embedded preview when it is big enough, else a half-size develop). For video: the file itself (supports `Range`); on Linux the same path and query are asked at `lpVideoBase`, a stream on `127.0.0.1` (`video_stream.rs`), since WebKitGTK plays nothing from `lpview://`. |
| `convert` | Only at `lpVideoBase`: the video as WebM (VP8, Vorbis) by the ffmpeg on the computer, from `from` seconds on, with `path` or `src` as for `video_player`. `turn` names the request. The answer stops 4 MB after the last `/played?turn=&played=<bytes>`. |

Response: image bytes with the right `Content-Type`. Pass-through (the file's own bytes) is allowed
when the webview can decode the format itself and no resize is needed (JPEG, PNG, GIF, WebP, BMP):
the webview applies EXIF orientation by itself (`image-orientation: from-image`). Anything decoded in
Rust is re-encoded (JPEG q90 for photos, PNG when the source has alpha) with orientation applied.

Headers: `Cache-Control: max-age=31536000, immutable` (the URL carries `v=mtime`),
`Access-Control-Allow-Origin: *`, `Access-Control-Expose-Headers: x-lp-width, x-lp-height`,
`x-lp-width` / `x-lp-height` (size of the returned image).

Errors: 404 file missing, 415 unsupported format, 500 decode failure with a plain-text body.

Rust keeps an LRU cache of encoded `screen`/`thumb` responses keyed by (path, mtime, kind, w, h) and
decodes off the main thread. The UI prefetches the neighbours (+/-2) through the same URLs.

### Edited pictures

`&edit=<recipe>` (the sparse recipe JSON of
[photo-editing.md](../docs/docs/development/photo-editing.md), at most 16 KB) on a `thumb`, `screen` or
`full` URL asks for the picture with that edit. Rust parses and range-checks the recipe itself and
answers 400 for one it does not accept. The picture is rendered from the original in a queue of its
own (`src-tauri/src/editing/queue.rs`): one picture and two thumbnails at a time, full sizes first.
`edited_give_up(kind, query)` tells Rust that a view no longer waits; a render nobody waits for is cancelled. The cache key is the path, the file's size and
modified time, a hash of the normalised recipe and `PIPELINE_VERSION`. `full` is only kept in memory.

`/edit-source?path=&n=` answers the editor's source picture in the server's "LPES" format. The editor
draws its preview from it in the page, so moving a slider asks Rust for nothing. One photo loads at a
time and one can wait (`src-tauri/src/editing/sources.rs`); `n` counts the requests, and an editor that
closes gives up its own. A photo that cannot be decoded answers 500.

| Command | Args | Returns |
|---|---|---|
| `edited_give_up` | `{ kind, query }` | none |
| `edit_source_give_up` | `{ upTo }` | none; refuses a waiting `/edit-source` request with that number or an earlier one |
| `export_edited` | `{ path, edit, details: MetadataEdits, modifiedMs, size }` | the new file's path: `<name>-edited.jpg`, then `-edited-2`, never an existing name; refused when the file no longer has that size and modified time, or while its details or sidecar cannot be read. A taken date that is no real date is left out. The copy gets exactly `details` (what the info panel shows) and only the camera, lens and exposure from the original's EXIF, never its GPS |
| `fs_gone` | `{ path, folder }` | whether there is no file at `path` while `folder` can be read and is not empty, so an unplugged drive is not taken for a deleted photo |

## Disk cache

Encoded `thumb` and `screen` responses that took at least 12 ms to make (so not pass-through files
or embedded EXIF thumbnails) are also written to `%LOCALAPPDATA%\com.librephotos.viewer\cache\v1\`
(macOS `~/Library/Caches/com.librephotos.viewer`, elsewhere `$XDG_CACHE_HOME/com.librephotos.viewer/thumbs`), one
file per response, keyed by kind, box, path, mtime and size. The size cap is 1 GB, least recently
used first. Writes happen on a background thread (temp file + rename), lookups on two I/O threads,
so a hit never waits behind a decode; two app instances can share the directory.
`LPVIEW_CACHE_DIR` moves it, `LPVIEW_DISK_CACHE=0` turns it off, `LPVIEW_TRACE=1` logs every
request (queued, memory/disk hit, decode start/end) to stderr.

At start-up Rust begins the `thumb` of the file given on the command line before the page exists,
and its `screen` for the predicted stage box (window size minus the top bar and the filmstrip) as
soon as the window exists, so the page's first requests join work already under way. It also
lists that folder while the webview boots; the page's first `list_folder` for that path gets it.

## Tiles (deep zoom)

Pictures with more than 24 MP (displayed size, any format: JPEG, HEIC, TIFF, PNG, RAW develop, ...)
are not zoomed through `full`; the UI asks `tile_info` once it zooms past the `screen` image, and
when that answers a `TileInfo` it draws tiles instead (null: small, has alpha, GIF or video; use `full`).

- Level 0 is the full resolution (orientation applied); level `L` is `ceil(width / 2^L)` x
  `ceil(height / 2^L)`, up to `levels - 1`, which fits in one tile. Tiles are `tileSize` (512) square
  in displayed pixels, edge tiles smaller; tile (`x`, `y`) of level `L` covers displayed pixels
  `[x*512, x*512+512) x [y*512, y*512+512)` of that level, plus a 1 px overlap with each neighbour
  (Deep Zoom style): the returned image starts 1 px earlier when `x > 0` (`y > 0`) and ends 1 px
  later unless it is the last column (row). Renderers draw the inner part; the border keeps
  interpolation across tile edges seamless.
- URL: `<base>/tile?path=<path>&v=<modifiedMs>&level=<L>&x=<X>&y=<Y>`, a JPEG (q90, 4:4:4) with the usual
  headers (`x-lp-width`/`x-lp-height` give its size, `Cache-Control: immutable`).
  400 for a malformed URL, 404 for a level or tile outside the pyramid, 415 when the file is not tiled.
- Rust produces tiles a band (one row of tiles, a column when the orientation swaps the axes) at a
  time, decoding full-width runs of stored rows that WIC streams forward (JPEG coarse levels at
  1/2-1/8 DCT scale, the rest box-reduced), so it never holds a full-size buffer (RAW: the develop).
  Bands someone waits for go first; then, while the picture is the one being viewed (from
  `tile_info` or a tile request until `tile_release`), the rest of each requested level is filled
  in the background. Tile work runs on its own threads, never on the `thumb`/`screen` workers;
  background fill at below-normal priority.
- Caches: a 96 MB memory LRU of encoded tiles, and a disk cache in
  `%LOCALAPPDATA%\com.librephotos.viewer\tiles\<id>\<L>-<x>-<y>.jpg` (`<id>` hashes the canonical path,
  mtime and size;
  `<L>.done` marks a complete level) capped at 2 GB, whole image folders evicted least recently
  viewed first. `LPVIEW_TILE_CACHE=<dir>` moves it, `=off` disables it; `LPVIEW_TILES=off` turns tiling
  off; `LPVIEW_TILE_TRACE=1` logs the cost of every band.
- The UI draws visible tiles of the level with at least one tile pixel per device pixel on one
  canvas over the stage (plus level+1 first as a fallback), corners snapped to device pixels, at most
  6 requests in flight and ~128 decoded tiles kept.

## Map tiles (OpenStreetMap)

`<lpview base>/osm/<z>/<x>/<y>.png` (built by `src/ipc.ts` `mapTileUrl()`; in a plain browser the UI asks
`tile.openstreetmap.org` itself) is one OpenStreetMap tile for every map of the UI (the info panel, the
location picker and the Places map), asked for only while `desktop_online_maps` is on. The picker and the Places
map add `?map=picker` / `?map=library` and send the tiles they draw with `map_tiles_wanted(owner, tiles: [z, x, y][])`
(at most 512); a request still waiting for a download slot is answered 204 `no-store`, without a download, once a
later view of its map leaves the tile out and no other request for it still wants it. The Places map draws only
the tiles of the zoom it settled on (200 ms), scaled, while a zoom is under way (at most twice the tiles its
view needs, and at least 64, so a 4K-wide map still gets tiles); a tile answered 204 or 502 is asked again
(`&attempt=n`) once the view settles next. Rust
(`src-tauri/src/osm.rs`) follows the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/):
it downloads from `https://tile.openstreetmap.org` with the User-Agent
`LibrePhotos-Viewer/<version> (+https://github.com/LibrePhotos/librephotos)`, at most two tiles at a time
and one download per tile however many requests wait for it, and keeps each tile in
`<app cache>/map-tiles/<z>/<x>/<y>.tile` (`LPM1`, 8-byte keep-until, ETag and Last-Modified, then the PNG; the
folder does not follow `LPVIEW_TILE_CACHE`) until the server's `max-age`, at least 7 days. Past that it asks again
with `If-None-Match` / `If-Modified-Since` (a 304 keeps the copy another week), serving the stale copy if the
download fails. After a 429, 403 or 418 it asks nothing for `Retry-After` seconds (default 10 minutes for 429, an
hour otherwise, at most a day) and serves what it has. The folder is capped at 256 MB (oldest files first,
checked at start-up and every 200 writes, one sweep at a time on its own blocking task, outside the
download slot) and emptied by `clear_cache`. Answers: 200
`image/png` (`Cache-Control: max-age=86400`), 400 for a path outside the map (zoom > 19, x or y >= 2^z),
502 when there is neither a download nor a copy. Model: `verification/desktop-io` `MapTiles`.

## Edits

A picture's own metadata (favourite = rating at or above `favorite_min_rating`, rating, caption,
keywords, date taken) travels with the file, using the tags the LibrePhotos server reads and writes
(`apps/backend/api/metadata/`). Rust: `src-tauri/src/xmp/` (a small XML scanner that splices the
changed properties into the original text, so everything else in a packet stays byte for byte);
UI: `src/edits/`.

| Field | XMP |
|---|---|
| rating | `xmp:Rating` (0 is written, so it overrides an embedded rating) |
| caption | `dc:description` `x-default` (other languages kept; empty removes it) |
| keywords | `dc:subject` bag (the whole list); `lr:hierarchicalSubject` entries whose leaf was removed go too |
| date taken | `photoshop:DateCreated` (`YYYY-MM-DDTHH:MM:SS`, local time) |
| location | `exif:GPSLatitude` / `exif:GPSLongitude` (`D,M.mmmmmmN`), both removed for `null`; in a JPEG (`target: "file"`) the EXIF GPS IFD (`GPSVersionID`, `GPSLatitudeRef`, `GPSLatitude`, `GPSLongitudeRef`, `GPSLongitude`; altitude and the rest dropped, as on the server) and the embedded XMP GPS removed |

- `target: "sidecar"`: the first existing of `IMG.xmp`, `IMG.XMP`, `IMG.jpg.xmp`, `IMG.jpg.XMP`
  (the server's order), else a new `IMG.jpg.xmp`. A sidecar that does not parse, or has no
  `rdf:RDF`, is refused, never overwritten. Written to a temp file and renamed.
- A video's own `IMG_1.mp4.xmp` always wins. Without one, `IMG_1.xmp` is the video's only when no picture of the same name
  is beside it (a Live Photo, or `IMG_1.jpg` next to `IMG_1.mp4`): then it belongs to the picture, and the video neither
  reads nor writes it (`find_sidecar`, `SidecarTimes`). So a video that has its own sidecar keeps it when the picture is
  deleted and `IMG_1.xmp` stays. A folder listing knows the pictures; a single file looks for one only when `IMG_1.xmp`
  decides. The watcher reports the video when such a picture comes or goes. The server still reads `IMG_1.xmp` first for
  both files.
- Only a missing sidecar beside a file that is still there counts as no sidecar (`find_sidecar`). Any other error makes
  the details `unread` and refuses a write, except a denied sidecar in a folder that cannot be listed either: the macOS
  sandbox answers that for a picture opened from Finder, so it counts as no sidecar (`out_of_reach`).
- Every write into a file (`write_metadata`, `rotate_file`) holds a lock on each file it writes
  (the picture, its sidecar, or both; `filelock::lock_all`, keyed on the file name in its canonical
  folder after following symlinks, so a key never depends on the file being there at that moment, and
  `IMG.CR2` and `IMG.JPG` saving into one `IMG.xmp` take the same lock) for the whole read, edit
  and write, so two writes of one file run one after the other, also from two instances of the
  app: each lock also takes an OS lock on one of 256 files in `<data dir>/write-locks/` (a hash of
  that key, taken in ascending order). A rewrite follows symlinks at the path first, so
  the link stays and its target is written; a loop of links rejects. A rewrite has a temp file of its
  own (`<file>.<pid>-<n>.lpview-tmp`), synced before the rename, and is renamed over the file only
  if the file still has the size and mtime it had when it was read (`filelock::replace_file`);
  otherwise the call rejects with "the file was changed by another app while it was being saved"
  and nothing is written. Temp files of this name that another run left behind for 10 minutes or
  more are removed the next time the file is locked while it exists. Rotating a JPEG or TIFF that already has an
  orientation tag is not a rewrite: the tag is patched in place, a few bytes at a fixed offset
  under the same lock, then synced; the file keeps its size. A JPEG whose XMP packet also has a
  `tiff:Orientation` digit gets both changed in one `replace_file` instead, so they never disagree.
- A rewrite keeps the file's permission bits, owner and group on Unix (the group alone when the
  owner cannot be set), and its extended attributes (Finder tags) and ACL on macOS; they are copied
  to the temp file before the data is written, and a failure to copy them does not fail the save.
  On Windows the temp file replaces the file through `ReplaceFileW`, which keeps alternate data
  streams, the file's own ACL entries and its creation time; the old file is moved to
  `<file>.<pid>-<n>.lpview-bak` on the way (the temp file is `<file>.<pid>-<n>.lpview-tmp`, the
  same `<pid>-<n>`) and the backup removed after. When `ReplaceFileW` fails halfway the old file is
  put back from the backup (the rename is tried five times) and the temp file removed, or a plain
  rename finishes the save. If a crash or a rename that keeps failing leaves the file under its
  backup name, the call's error names it and the temp file of the same `<pid>-<n>` stays as the
  mark of a cut-off swap. A save or a rotation then locks the file (a save locks the picture and
  all its sidecar names; each folder is listed once) and, when the file is missing and such a
  backup and temp file pair is there, renames the newest backup back before anything is read;
  when that rename fails, the save or rotation fails with an error naming the backup and nothing
  is written. A backup without its temp file is never put back, so a file the user deleted or
  moved stays gone; the folder watcher takes the same lock only for a rename of a file to its own
  backup name in one batch. A trash takes the lock but never puts anything back. While the file
  exists, taking the lock removes every backup of it and temp files older than 10 minutes. On macOS
  a temp file's ACL is cleared before it is removed.
- After every write (`replace_file`, `rotate_file`), when the file's mtime in milliseconds is not
  newer than the one that was read (FAT32 keeps 2 s steps, HFS+ 1 s), it is set to that mtime plus
  2 s, or to the current time when that is later (`filelock::move_mtime_past`), so `rotate_file`
  and `write_metadata` always answer a new `modifiedMs` and no mtime-keyed cache serves the
  picture from before.
- Rotating a PNG keeps its colour (`iCCP`, `sRGB`, `gAMA`, `cHRM`, `cICP`, `mDCV`, `cLLI`), `eXIf`
  and text (`tEXt`, `zTXt`, `iTXt`) chunks; an EXIF orientation is applied to the pixels before
  the rotation and then reset to 1, in `eXIf` and in the XMP orientation of the TIFF namespace, and `pHYs` is
  swapped only when the stored axes swap. An animated PNG (`acTL`) is not rotated on disk.
  `trash_file` takes the file's lock as well.
- `target: "file"`: JPEG only (others reject with a message naming the format): the APP1 XMP
  segment is updated or inserted after APP0/EXIF, the rest of the file copied unchanged (at most
  64 KB of XMP). An existing sidecar is updated as well, since readers prefer it.
- A video is never written: `target: "file"` writes its sidecar (`target_for`; the UI's `targetFor` says so before).
- The UI's setting (`app_meta` `desktop_metadata_target`: `sidecar` default, `file`, `app`) picks
  the target; `app` writes the local database only (`local_asset.app_only_fields`). Every edit also
  goes to `local_asset` (`setLocalAssetEdits`; a loose file gets a row first) so search and the
  library follow it, and the info cache is dropped (`forgetInfo`).
- Server: when signed in, each edited field is queued in `outbox` (kind `desktop_photo_edit`,
  payload `{ server, md5s, userId, field, value }`, keyed by server + first md5 + user id + field
  so the newest edit replaces a waiting one; a favourite (`field: "favorite"`, with the file's path and
  the rating written as `guess`) shares the key of the rating; a keyword edit is `{ add, remove }` against the
  keywords shown when it was made and gets a key of its own, so two keyword edits never replace
  each other; keywords are compared ignoring case, so changing only a keyword's case is not sent).
  `md5s` are the MD5s the server may know the picture by: the ones the file had before each save
  into the file (`app_meta` `server_md5s:<asset id>`, the last 8, recorded signed in or not; rows of
  assets that are gone are removed at start) and its current one. The replay
  (`src/edits/serverSync.ts`; at start, after a sign-in, every 30 s and after each edit) claims
  only the signed-in account's entries (`claimOutboxEntry` with the scope `{ server, userId }`),
  asks `uploadExists` for each MD5 in turn (none known: done), then `setPhotoRating`, `setPhotosFavorite`,
  `savePhotoCaption`, `setPhotoTimestamp`, `updatePhoto` with `exif_gps_lat`/`exif_gps_lon` for a
  location (`{ lat, lon }`, or `null` for both to remove it), or `fetchPhotoTags` + `createTag` / `addPhotosToTag` /
  `removePhotosFromTag` for the keywords added and removed. Each send uses its own client
  (`clientFor`, wrapped in `forUser`): its base URL, its access token and the fetch that hands the
  request to Rust all check that the session is still the entry's server and user, and the token
  must belong to that user; if not (`AccountChanged`) the entry goes back in line for that
  account. It never refreshes tokens itself. Network errors, 401, 408, 429, 502, 503, 504, 520 to
  524 and 530 back off (15 s doubling up to 16 min, counted in `outbox.retries`) without counting
  an attempt; other errors, a 500 among them, count and stop after 8 ("failed on the server again
  and again"). An answer that is not LibrePhotos' own (a 4xx without the API's error list, a 200
  with a page) counts only when the server answers `/api/imagetag/` right after it. Other 4xx and
  contract errors are kept as `rejected`. Settings offers "Try again" and
  "Discard" for those. An entry an older version queued without a server is adopted once, at the
  first moment a session is live (`adoptLegacyEdits`, marker `app_meta`
  `desktop_edit_outbox_adopted`): it gets the live account's server only if the live account is
  `folder_account`, the entry has its user id and was queued at or after `folder_account`'s
  `updated_at` (the last account switch). A keyword list becomes keywords to add, so keywords
  removed in that edit are not removed on the server. Any other old entry is parked (`rejected`
  with `LEGACY_EDIT_ERROR`), never sent, until discarded.
- Favourite: the app writes a guess at once (the favourite rating, or 0) and sends the flag, never the
  guess. The server answers with the rating the photo goes back to (`new_ratings`); `takeServerRating`
  writes it where edits are saved, unless a newer rating waits or the file no longer has the guess
  (TLA+: `verification/desktop-data/FavoriteAnswer.tla`). A server before 1.9.0 sends no `new_ratings`:
  the guess stays.
- Every save of a picture (`savePhotoEdit`, a bulk edit's `planPhotoEdit`, a move to the trash or a rotation from
  the viewer or the library) runs in a lane (`inPhotoLane`) keyed by the file name without extension (`laneKey`), so
  `IMG_1.CR2` and `IMG_1.JPG`, which share `IMG_1.xmp`, share a lane: one after the other, each with its file write,
  its `local_asset` row and its outbox entry, so the file, the library and the server end with the same value. A bulk
  edit of the library's selection (`src/edits/bulkEdits.ts`) reads each picture's current value and its and its
  sidecar's mtimes in its lane (`currentEditable`), plans the change from it (favourite, rating, date shifted or set;
  nothing when it already has it) and saves it the same way, two files at a time (`runBounded`). `write_metadata` gets the mtimes the plan was made from (`seen`) and refuses, under the file's lock, when they
  changed. A bulk run writes each storage file (the sidecar when there is one, else the picture) once: a second
  selected picture with the same sidecar gets the written value in its row and outbox only while the sidecar still has
  the mtime of that write, and counts as done, also when its own try failed. With `target: "file"` each JPEG is still
  written, with the value of the first write; one that refuses is reported as saved in the sidecar only. Details that
  are `unread` are never planned from. A save whose file was written but whose
  `local_asset` row or outbox entry failed is reported apart (`PartialFailure`), never offered again, and finished later
  in its lane (`resyncLater`, in memory, four tries over about 13 minutes) with only the fields no newer save wrote; it
  is dropped when the file's mtimes are no longer those `write_metadata` returned (another app wrote since), and either
  case or the last failed try shows a message (`onLateSyncProblem`). Signed in, a picture without a known MD5 is
  hashed before the write, so its edit is queued with the save. A video is written first and hashed after it, one file at
  a time outside the lane (`hashFor`); the hash is stored and the edit queued the same way, and lost for the server when
  the app quits before. After a run only the pictures that failed or never
  started stay selected. Add to album takes
  each picture's server id from `upload_queue.server_photo_id`, else asks `uploadExists` for its MD5 and the MD5s it
  had before an edit, and sends the ids 500 at a time (`createUserAlbum`, then `addPhotosToUserAlbum`), all through a
  client bound to the account signed in when the dialog opened (`clientFor`).
- Server-only sections (people, albums, Add to album) use `fetchPhotoDetails`, `fetchPhotoAlbums`,
  `fetchUserAlbumsList`, `addPhotosToUserAlbum`, `createUserAlbum`; `favorite_min_rating` comes
  from `fetchUserSelfDetails` at sign-in (`app_meta`, then `refreshFavorites`).
- The metadata pass (`fs_read_metadata`) returns the same merged `rating`, `caption`, `keywords`;
  at the first start with this reader every read file is read again once (`requestMetadataReread`).

## Places

The place of a picture is named offline, the way the server's default provider does it (ExifTool's
Geolocation, `apps/backend/api/geocode/exiftool_provider.py`): the nearest town within 50 km, with
its admin2 (subregion), admin1 (region) and country names, so labels match the web app's
`search_location` ("Zermatt, Visp District, Valais, Switzerland"; a name repeated at a coarser level is
dropped). Rust: `src-tauri/src/places.rs`, over `src-tauri/data/places.bin` (built by
`scripts/places/build.mjs` from the GeoNames dump, CC BY 4.0: `cities1000` towns with 2,000 people or
more or a PPLA/PPLA2 seat, without PPLX sections; positions quantized to 20 bits and the nearest one
searched like ExifTool, haversine on a 6,371 km sphere). The file is about 1.8 MB, deflated in the
binary and decoded once on first use. GeoNames publishes only its latest dump, so
`scripts/places/sources.json` pins the inputs of the bundled file (date, SHA-256 of each input, and of
the file deflated and inflated); the build stops on other inputs unless `--update` pins them anew.

- Columns of `local_asset`: `place_town`, `place_subregion`, `place_region`, `place_country`, and
  `geocoded_lat`/`geocoded_lon`, the position they were looked up for. A row is pending while its
  `latitude`/`longitude` differ from those (`idx_local_asset_place_pending`). `placePass` in
  `indexer.ts` (a `worker()`, woken at start, after each metadata batch and after a location edit)
  takes 1,024 pending rows (`pendingPlaces`), names their positions with `places_lookup` and writes them
  with `applyPlaces`, only while the row still has that position (within 1e-9); geocoded is then the
  row's own value. A row without a position, or at 0, 0, gets no names. The footer shows
  "Naming places…" while rows are pending (`countPendingPlaces`). If `places_lookup` fails, the pass stops,
  the progress reports `placesFailed` ("Place names could not be looked up") until a later pass works.
- At start the indexer compares `places_version` with `app_meta` `places_data_version`; on a change
  `requestPlaceLookups` marks every settled row with a position as named from older data
  (`geocoded_lat` = latitude + 1000), which makes it pending while its names still show for that
  position; a pending row not already marked so gets 2000 (never a position), so it stays pending even
  if its position comes back. Then it stores the new version.
- Readers use only fresh names (`FRESH_PLACE`: the row's position, named for it from the current or
  older data): `localAssetPlace` (the info panel's label),
  `localPlaces` (Explore offline: countries > towns with a count and the newest photo as cover), the
  `place` search filter (`{ country, region?, town? }`, local only) and the `places` suggestions.
  The place words are in the FTS terms (migration 0014 recreates the view and update trigger).
- The `nolocation` Photos view lists files without a position once their metadata was read.
- The Places page (`src/library/PlacesPage.tsx`) maps the photos with a position: `localMapPoints` is the
  port of the server's `map_points` (`apps/backend/api/geocode/map_points.py`): one point per position
  rounded to 5 decimals with its photo count, without positions at 0, 0 and without hidden or trashed
  photos (`VISIBLE_SQL`), sorted. Like the timeline, a stack or a RAW+JPEG pair counts once, as its cover
  (`onTheMap`: the rule of `stackedAway` with archived covers counted, since archived photos stay on the
  map); a cover without a position hands the stack to its first member with one, a main file without one
  its variant. The spot list and `localPlaces` use the same rule. The same grouped query returns, per
  position, the photos of each fresh place (`places: { names, at: [lat, lon, place, photos][] }`), so the
  places in the map's view are counted in JS (`placesInArea`, with each town's cover from `localPlaces`)
  and a pan runs no query. `localMapPoints` and `localPlaces` scan the library (`NOT INDEXED`, and `+la.place_country` in the
  grouping: walking `idx_local_asset_place` or `idx_local_asset_position` row by row was 4-7x slower), and
  `localPlaces` then reads only the covers' rows. A reload with the
  same points keeps the same object (`sameMapPoints`), so nothing is clustered again. The UI clusters them on
  the client (`src/library/map/clusters.ts`:
  points within 50 px join, up to zoom 14 like the web's `clusterMaxZoom`; each zoom's clusters are built
  once from the next zoom's, so a click zooms to where a cluster splits without clustering again; from 5,000
  points on, a new set is clustered in 8 ms slices between tasks while the map keeps drawing the clusters
  it had, with the points they were built from; a reload never cancels a build under way, `clusterFeed.ts`), and a
  click on a spot opens exactly its points' photos (`localMapSpot`, no cap). **Photos in this area** and
  **Show in grid** use the `area` search filter, the port of `in_bounds_q` (`{ south, west, north, east }`,
  edges included, west > east crosses the antimeridian, the poles at the whole map's height; local only,
  combined with the other filters). `idx_local_asset_position` (migration 0019) serves the area queries.
- A location edit (`location` in `MetadataEdits` and `setLocalAssetEdits`) writes `latitude`/`longitude`.
  Removing it when nothing was written into the file (`keptInApp`: sidecar or app target) makes
  `location` app-only, so `applyFileMetadata` keeps the removal although the file keeps its EXIF
  position. The edit is queued for the server like the other fields (field `location`), for one photo
  and for a selection alike. Writing a position into a JPEG edits IFD0 in place, zeroes the old GPS
  directory and its values and reuses their room, so no old coordinates stay behind and the EXIF block
  does not grow; the XMP writer drops every `exif:GPS*` property of the old position. Model:
  `verification/desktop-data` `PlaceLookup`.

## Smart search

Opt-in, offline search by what a picture shows, with the server's model (OpenCLIP ViT-B/32 of
`derneuere/librephotos_models` `openclip_vitb32/`), so embeddings match the server's.

```ts
type PackState = "unavailable" | "absent" | "downloading" | "ready" | "failed";
type PackStatus = { id: string; state: PackState; done: number; total: number; error: string | null; needsRestart: boolean }; // bytes; needsRestart: a deleted folder still in use
```

- Model packs (`src-tauri/data/model-packs.json`, `src/ml/manifest.rs`, `download.rs`): each pack lists its
  files with an https URL pinned to a revision, the size, the sha256, a licence and per-model settings, and
  the packs it requires. `smart-search` needs `onnxruntime` on Windows x64: Microsoft's `onnxruntime.dll`
  v1.32.0, fetched as a byte range (one deflated member) of the release zip and inflated, and `onnxruntime-linux` on Linux x64: `libonnxruntime.so` of the same version, the same
  way out of Microsoft's NuGet package (GitHub has it only as a `.tgz`, which has no byte ranges). Files go to
  `<data dir>/models/<pack>/`, written to `<name>.part` with HTTP `Range` from the part's length (resume) and
  renamed only after the sha256 matches. A pack is ready when every file has its size and there is no
  `.remove`. The download size the switch shows is the sum over the pack and what it requires. A server that
  answers a resume with the whole file (200) starts the part over; only https is followed, also in redirects.
- Runtime (`ort` 2.0.0-rc.15, `model.rs`, build cfg `ml_runtime`): Windows x64 and Linux x64 load the downloaded library
  (`load-dynamic`) after checking its sha256 again; macOS arm64 links ONNX Runtime statically, with
  clang's `clang_rt.osx` for its OS version checks (`build.rs`); it needs no symbol newer than macOS 12. Elsewhere
  `ml_pack_status` answers `unavailable`. CPU only, half the cores (1 to 8). Telemetry off
  (`ORT_DISABLE_TELEMETRY` set at start on every platform, `with_telemetry(false)`). A model unloads after 5 minutes unused.
- Text (`tokenize.rs`): the CLIP BPE from the pack's `tokenizer.json`, after two HTML unescapes, giving the same ids
  as the server's `ClipTokenizer` (only the first 1,000 characters are read). `tests/clip-tokens/fixture.json` holds the expected ids and the part of the
  vocabulary they need; `scripts/clip-tokens/generate.py` writes it.
- Things (`tags.rs`): `apps/backend/service/tags/tags.txt` is compiled in; the server's prompts, sections
  (`max`, `min`), softmax at the model's logit scale, at most 5 per picture, none under 0.5 %. The
  things' vectors ship with the app (`src-tauri/data/thing-vectors.bin`, 512 float16 each), written by
  `scripts/thing-vectors/generate.py` with the server's code; a test fails when `tags.txt` or the model changed.
- Turning off: `smart_embed` works inside `Gate::work`; `smart_release` and `ml_pack_remove` run in `Gate::stop`,
  which starts no new batch, waits for the one under way, and only then drops the model and deletes the
  files.
- Storage (migration 0020, `queries/smart.ts`): `local_asset_smart` has one small row per file of a library folder
  (triggers on `local_album_asset` and `local_asset` add, reset and delete it) with `state` `pending`, `done`,
  `failed` or `retry`, so the next batch, the count of what is left and "nothing left" are answered by partial
  indexes. `local_asset_embedding` holds the vector (512 float16, 1,024 bytes) with `model` and the file's
  `size_bytes`/`modified_at` it was computed from; its `seq` grows with every write. `local_asset_thing` holds the
  Things, one row each. Things are not in the FTS terms: search and suggestions read them with `things: true`,
  which the app passes while the switch is on.
- The pass (`smartPass` in `indexer.ts`, a `worker()`): while the switch is on and the pack ready,
  `pendingEmbeddings` (newest first, 16; with the stored embedding when only the things are stale), `smart_embed`,
  then `applyEmbeddings` only while the file still has the claimed size and modified time, and only if smart search
  was not turned off meanwhile (`smartRun`). Woken after each metadata batch, when pictures are shown again, at
  start and when the pack becomes ready. `retry` files are looked at again after the next walk of their own folder. A
  failing `smart_embed` stops the pass; Settings shows the error and Retry. On battery (Windows) it rests twice as
  long as each batch took. The footer counts down from one count per wake (`LibraryProgress.smart`). Models:
  `verification/desktop-data` `EmbeddingPass`; the download: `verification/desktop-io` `ModelDownload`.
- Search (`librarySearch`): with words and smart search ready, the lexical list (FTS) and the semantic list
  (`smart_search`, then `smartCandidates`: visible library rows that pass the filters, first 100) are fused
  by reciprocal rank (k 60, ties in order of appearance), as `apps/backend/api/search/hybrid.py`. Relevance
  keeps the fused order; newest and oldest sort it by date. If `smart_search` fails the words answer alone;
  if it takes over 250 ms (the model is loading) they are shown first. The vectors are held in Rust as float16 in
  blocks of 4,096 (`index.rs`); a search reads only the rows with a new `seq`, 1,000 at a time, so the database
  is free between them. They are dropped after 5 minutes unused and when smart search is turned off.
- Info panel: `localAssetThings` (only of the file's current version) and, for a file not on the server,
  `smart_similar`. Explore and Albums show `localThings` (count and newest cover per thing) without a
  server; a thing opens the search with the `thing` filter (local only). Suggestions list matching things.
- The switch (`desktop_smart_search` in `app_meta`) is off at first. Off asks to delete the files and the
  rows (`clearEmbeddings`) or keep them; a deletion is saved first (`desktop_smart_deleting`) and finished at the
  next start if the app quits. A cancelled download is saved too (`desktop_smart_paused`) and only goes on when
  the user presses Resume.

## Text in pictures

Opt-in, offline text recognition with the server's default models (PP-OCRv6 small, Apache-2.0, from PaddlePaddle's own
repositories), for search, for **Select text in photo** and for the Documents view. The pack `text-in-pictures`
(31 MB) requires `onnxruntime` like `smart-search`; `Manager::claim` lets one download at a time work on a shared
pack, and removing a pack keeps what another running or complete one needs (`verification/desktop-io` `SharedPack`).

- Pipeline (`src-tauri/src/ml/ocr`): a port of `apps/backend/service/ocr` without OpenCV. `image.rs`: the resizes (OpenCV's
  fixed-point arithmetic) and the rotated crop; `boxes.rs`: the detector's map to boxes (contours, smallest
  rectangle, unclip, the size and score rules); `lines.rs`: crops by width, batches, long lines, CTC decoding, reading
  order and the confidence rule; `model.rs`: the two sessions. The thresholds are settings of the pack. `src/ml/ocr/goldens.rs`
  checks every step against `tests/ocr/fixture.json`, written by the server's code through `scripts/ocr/generate.py`;
  generate it again when `apps/backend/service/ocr` changes. `cargo run --example ocr` prints what it reads in files.
- It reads the upright picture (the server's copy ignores EXIF orientation), at most 40 MP, a RAW file through its
  preview. A quarter of the cores (1 to 4), no spinning: the pass is slower than with all of them and leaves the
  computer usable. The models unload after 5 minutes unused.
- Failures (`src/ml/failures.rs`, the same for smart search, which embeds the pictures of a failed batch one by one): a
  picture that cannot be decoded is `failed`, one that cannot be opened is `retry`. One whose inference fails is `retry`
  too, and `failed` the third time if another picture worked since its first failure. A model that does not open, or
  failed inferences of three different pictures without one that works between them, stop the pass and show in Settings.
- Storage (migration 0022, `queries/texts.ts`): `text_state` in `local_asset_smart` is the pass's state as `state`
  is smart search's (`skipped` for a video); `local_asset_text` holds the text, its blocks and the version of the file they
  were read from; `local_text_fts` is its own FTS5 table, joined by `seq`.
- The pass (`textPass` in `indexer.ts`): the same worker as `smartPass`, after it, so the two never compete for the
  processor; both ask through `askModel` and follow `EmbeddingPass`. Switch, deletion and paused download are
  `desktop_text_in_pictures*` in `app_meta` (`smart/packs.ts` makes both switches).
- Search: a word also matches when it, or one of the server's other endings of it (`word_endings`), is a whole word of
  the picture's text; only with `texts: true`, which the app passes while the switch is on.
- Documents (`queries/documents.ts`, `src/documents.ts`): the port of
  `apps/backend/api/classification/documents.py`. Text counts only while it is of the file's current version. A photo whose text or things changed has `document_due > 0`;
  `documentPass` looks at it and stores the verdict in `local_document` (`verification/desktop-data` `DocumentFlag`).
  The view lists that table, also while both features are off and their results were kept.
- Viewer (`stage/LiveText.tsx`, `liveTextBlocks.ts`): the blocks over the picture, from `local_asset_text` (switch on,
  read from the version of the file that the viewer shows) or, for a photo that is only on the server, from its
  `ocr.blocks`. Nothing read here is uploaded.
- A picture edited in the app (`local_photo_edit`): text, like Things, is of the original file, so saving or reverting an
  edit queues nothing, and search and Documents show the edited picture. The viewer offers no text to select on it.
- Differences from the server:
  - The server reads the stored file without its EXIF orientation, so for a photo that a tag turns, its `ocr.blocks` lie
    in the wrong place, here as in the web app, and its text can be poor. Here the upright picture is read. The photo
    details carry no EXIF orientation, so the app cannot tell such a photo.
  - The server classifies a photo only once it has an OCR row. Here the Things alone can make a document, so smart
    search without text in pictures fills the Documents view too.
- As on the server, a search finds whole words only: Chinese and Japanese text has no spaces, so a word inside a line is
  not found.

## Library

Folders the user added ("roots"), kept in the shared local database (below) and up to date through
file-system watchers. Files are referenced where they are (nothing is copied or moved). The schema,
queries and writers are `packages/local-db` (`src/queries/library.ts`, `local-search.ts`; its
README, "The desktop folder library"); the UI drives them from Rust's file seams (below) in
`src/library/indexer.ts`, and reads through them in `src/library/api.ts` and `hooks.ts`. Rust has
no library SQL.

| Table | Holds |
|---|---|
| `local_album` (`source = 'folder'`) | a root: `path`, `added_at`, `backup_selection` (1: backed up) |
| `local_asset` | a file: `uri` = absolute path (also its id), `folder` words, size, mtime, metadata (with the burst tags `subsec`, `serial_number`, `image_number`, `burst_mode`, `continuous_drive`, `sequence_number`), `meta_state`, `md5`, `phash` (64-bit perceptual hash, 16 hex), `phash_state`, `hash` (MD5 + user id), `bucket_day` |
| `local_variant` | a RAW file shown through the rendered picture of the same stem in the same folder (`.jpg`, `.heic`, `.png`, ... as the server's `RAW_PAIR_EXTENSIONS`; `asset_id` -> `main_id`); videos and two rendered pictures are never variants |
| `local_stack`, `local_stack_member` | a burst: its kind, primary (the middle frame) and members in frame order |
| `local_duplicate_dismissal` | one row per file of a group marked **Not duplicates** (`kind\|set\|id`); a group stays dismissed while one set holds all its files, so a removed file keeps it dismissed and a new look-alike shows it again |
| `local_album_asset` | which root a file is in (a "loose" file, opened from elsewhere, has none) |
| `upload_queue` | backup state, the resumable upload's id and offset |
| `local_asset_fts` | the search index (FTS5, kept by triggers) |
| `local_asset_text`, `local_text_fts` | the text read in a picture, and its search index (see "Text in pictures") |
| `local_document` | the photos the Documents view shows |

```ts
type Root = { id: string; path: string; fileCount: number };
type RemoteState = "unknown" | "checking" | "present" | "absent" | "uploading" | "failed";
type LibraryFile = FileEntry & {
  id: string;           // the local_asset id (the path)
  width: number | null; height: number | null;  // oriented, from the header (no decode)
  takenMs: number;      // date taken (EXIF/RAW), else modified, as LOCAL wall-clock ms: read with UTC getters
  dated: boolean;       // takenMs comes from the picture's metadata
  inLibrary: boolean;   // in a root (not a loose file)
  remote: RemoteState;  // on the server (mirror or upload_queue done/skipped) > uploading/checking/failed > queued ("absent") > unknown
  md5: string | null;   // hex, once fingerprinted
  stack?: { id: string; count: number } | null;  // the primary of a burst
  rawVariants?: number; // RAW files shown through this picture
};
```

- Adding a root: `addFolderRoot` (a folder inside a root is already in the library: that root is
  used; roots inside the new folder are merged into it with `mergeFolderRoot`), `fs_watch`, then a
  walk: `fs_walk` batches go to `upsertWalkedFiles` as they arrive, so the grid fills while the
  walk runs. Removing one: `fs_unwatch`, `removeFolderRoot` (files with a live upload stay as loose
  files).
- At start every root is watched and walked again; each batch is diffed against `knownFolderFiles`
  by size, mtime and sidecar time (`sidecar_modified_at`; a changed sidecar only sets `meta_state`
  back to pending), so only new and changed files are written and vanished ones removed
  (`removeLocalPaths`). A root that cannot be read (unplugged drive) keeps its rows. On Windows
  every root is also watched again and walked every 15 minutes (only the folders whose mtime changed
  since the last walk, all of them on FAT and exFAT volumes; a root still walking skips the cycle),
  since notify does not report lost events there. On an SMB share that is one listing and one stat
  per folder over the network each cycle. At the end of a walk the rows are read again in the chain
  and the rows the walk did not see, and walked files whose rows changed meanwhile, are stat'ed
  again.
- `fs://changed`: `renamed` (also a name that only changed between upper and lower case) ->
  `renameLocalPaths` (the row, its MD5 and upload state survive; a
  folder moves its files; a rename from a path without a row, such as a temp file renamed over a
  photo by an atomic save or a finished download, keeps the target's row), then every path of the
  batch is stat'ed again (`fs_stat`) and written from that stat: present -> `upsertWalkedFiles` (a
  changed file loses its hash and metadata), gone -> `removeLocalPaths` (a path and everything below
  it); a path that `fs_stat` answers under another case is renamed to that name first. `rescan` ->
  the root is watched again and walked (after the walk that runs, if one does), with a backoff from
  30 s to 15 minutes while it keeps happening.
- Walk batches, the gone-sweep (its paths stat'ed again too), the known rows a walk starts from and
  the watcher's batches all go through one chain (`inLane` in `indexer.ts`), in order, so a stale
  batch never overwrites a newer one.
- Metadata pass: `pendingMetadata` (256, newest mtime first) -> `fs_read_metadata` (4 Rust
  threads) -> `applyFileMetadata` (files it cannot read are
  `retry`: they keep their values and are asked again after 1 minute, doubling to 6 hours, when a folder that could
  not be walked can be walked again, and at the next start, `retryMetadata`; a reader that panicked leaves `failed`
  until the file changes). Before a batch is read its files are noted in `app_meta` `desktop_meta_reading`
  (`readGuard.ts`); when the app ends while it reads, the next start reads them one by one, and a file that ended two
  reads alone is `failed` while its row is still `pending` (`giveUpMetadata`). `RunEvent::Exit` takes the paths out of
  the note (`LocalDb::end_reading`), so closing the app never counts. `requestMetadataReread` (a new
  `META_READER_VERSION`) asks for `failed` files again too. Both
  `applyFileMetadata` writes only while the row still has the size, mtime and sidecar time the pass
  claimed, `setFileHashes` the size and mtime; a file that changed meanwhile stays pending.
- Fingerprint pass (with or without a server): `pendingFingerprints` (48: rows without an MD5 first,
  then pictures without a perceptual hash, newest first) -> `fs_fingerprint`, 4 at a time ->
  `setFingerprints` (only while the row has the claimed size and mtime). While signed in, a row that
  needs an MD5 is asked for the MD5 only, so backups never wait for decoding. Unreadable files are
  skipped until they change (`markFingerprintUnreadable`, or `hash_state = 'unreadable'` from an MD5
  error); a picture that cannot be decoded keeps its MD5 (`phash_state = 'failed'`), a file that could not
  be opened (locked) gets `hash_state` and `phash_state = 'retry'` and is asked again on the next start
  (`retryFingerprints`). While signed in, `fillServerHashes` then sets `hash` = MD5 + user id and
  `enqueueBackups` runs, in one lane with account changes (`inAccountLane`). The account the hashes
  belong to is kept in `app_meta` (`folder_account` = `url|userId`); signing in to another one runs
  `switchFolderAccount` (upload queue starts over) and fills the hashes for the new user id.
- Stack pass (`stackPass`, 1.5 s after a walk that removed or renamed files, a removed root, or the
  metadata or fingerprint pass running out of batches after it wrote some, so a first scan plans once;
  one at a time, again when woken while it runs): `stackCandidates` -> `planStackLayout` (`src/organize`:
  RAW+JPEG pairs as the server's `file_grouping.py`, bursts as its `burst_rules.py`, but every burst key
  holds the folder, so a stack never spans two folders, and of files with the same MD5 in one folder only
  the shortest path joins a burst) -> `writeStackLayout`, which writes only what changed. A view hides a
  variant or a non-primary frame only when its main picture or cover shows in the same view
  (`stackedAway`: same view, filter and folder scope; the RAW filter hides nothing), so a RAW rated on
  its own shows in Favourites and an undated frame of a dated burst shows in Undated. Opening a burst
  tile opens its frames in place of the tile. Trash, hide, archive, rating and favourite on a stack tile
  act on every frame and RAW file (`src/organize/stackActions.ts`; trash, hide and archive through
  `src/edits/localFlags.ts`, with Undo); the done message counts the tiles the user selected. Hidden and
  trashed photos (`VISIBLE_SQL`) are no stack candidates and no listed members; a flag change wakes the
  stack pass (`wakeStacksSoon`).
- Duplicates (`src/organize/duplicates.ts`): exact copies by `md5`, visual duplicates by `phash` with
  `phash_groups` (Hamming distance at most 10, union-find, as the server's `detection.py`); exact copies
  count once there. The page loads once when opened, then 2 s after file changes settle (at most 15 s
  after the first), one load at a time (`settledLoader`). **Keep selected & trash others** stats the group first
  (`fs_stat`): nothing moves when the kept file changed or is gone, a copy whose size or mtime changed
  is skipped; then `moveToTrash` puts the rest in the app's Trash, with Undo (`restoreFromTrash`). Hidden
  and trashed photos are no candidates.
  **Not duplicates** stores one `local_duplicate_dismissal` row per file of the group.
- Views: the timeline is `localTimelinePage` (keyset pages of 5,000 on `(created_at, id)` for newest or
  oldest first, `(size_bytes, id)` for largest or smallest first, both indexed; the filter narrows to photos,
  videos, favourites (rating at or above `favorite_min_rating`) or RAW files). A row whose key changes between
  two pages can come back on a later page: `libraryFiles` keeps the first copy of each id, and the change
  re-reads the view. A video indexed before 1.9.0 is read again once for its details
  (`requestVideoDetails`, `app_meta` `desktop_video_details`). `localTimelineDays` counts the days; search is `searchLocalAssets` (every word prefix-matches the file's name and
  extension, kind, folder words, date words, format, camera and lens; see the package's
  "Local search"); the viewer's badge is `localAssetByUri`. They are live queries
  (`src/db/live.ts`): cached per key (the answer of the read started last), re-read when the change
  hub flushes a write to their tables, held while the grid scrolls. Once the `db://changed` listener
  is registered, every live query reads once more, so a write made before that is not missed.
- Pre-warming: the UI hands the visible list to `prewarm_thumbs` when idle, so library thumbs come
  from the disk cache.

## Local database

The on-device SQLite database that mobile and desktop share (`packages/local-db`): its schema,
migrations, queries and writers are TypeScript on Drizzle's `sqlite-proxy`; Rust only executes SQL,
applies the migrations and reports changes. UI: `src/db/` (`executor.ts`, `database.ts`: the
package's `createDatabase(executor)` and its change hub fed by `db://changed`, `live.ts`); Rust:
`src-tauri/src/localdb/`. The UI imports the package like the api-client (Vite alias and tsconfig
`paths` to `../../packages/local-db/src/index.ts`, `drizzle-orm` and `zod` deduped to this app's
install).

| Command | Args | Returns |
|---|---|---|
| `db_exec` | `{ sql, params, method: "run" \| "all" \| "values" \| "get" }` | `{ rows, columns?, changes?, lastInsertRowId?, tagged? }`: one statement, autocommit |
| `db_batch` | `{ statements: { sql, params, method }[] }` | the same per statement: one `BEGIN IMMEDIATE` transaction, all or nothing; rejects with `statement <i>: <error>` and writes nothing |
| `db_info` | none | `{ path, applied: string[], wiped, migrationError }` |

- Answers are JSON that Rust writes while SQLite steps, sent as raw bytes (an `ArrayBuffer` that
  the executor parses), so no row is copied out of SQLite first. `LPVIEW_DB_TRACE=1` logs each
  call's time and answer size.
- Rows (sqlite-proxy's shapes): `all` and `values` an array of row arrays (columns in SELECT order),
  `get` one row array or `null` (the executor makes it `undefined`), `run` `[]`. A `get` still
  steps the statement to the end, so `INSERT ... RETURNING` writes every row. `all` and `get`
  carry `columns` (the statement's column names in order: the package reads raw SQL rows by
  name), `run` carries `changes` and `lastInsertRowId`.
- Values: `null`, strings, finite reals and integers within +/-(2^53 - 1) are plain JSON. Anything
  else is a one-key object, and `tagged: true` says the result holds one: `{ "$bigint": "<decimal>" }`
  (integers beyond 2^53), `{ "$blob": "<base64>" }`, `{ "$real": "Infinity" | "-Infinity" }`. The
  executor turns them into `bigint`, `Uint8Array` and numbers. Parameters take the same tags, plus
  `true`/`false` (bound as 1/0); the executor encodes `bigint`, `Uint8Array` and the infinities.
- Transactions: one connection behind a mutex (WAL, `synchronous=NORMAL`, foreign keys off like
  mobile), and no transaction outlives a call. A `db_exec` that leaves one open (`BEGIN`) is rolled
  back and rejected; a batch statement that begins or ends a transaction is rejected (savepoints are
  fine). So the package writes several statements with `db.batch([...])`, never
  `db.transaction(...)`, whose `begin`/`commit` would be separate calls.
- Storage: `<data dir>/local.db` (WAL). `<data dir>` is `%LOCALAPPDATA%\com.librephotos.viewer` (macOS
  `~/Library/Application Support/com.librephotos.viewer`, else `$XDG_DATA_HOME/com.librephotos.viewer`);
  `LPVIEW_DATA_DIR` moves it, and with it the thumbnail cache (`cache/`), the tile cache (`tiles/`)
  and the server media cache, so test runs never touch the user's state. The old Rust library's
  `library.db` is no longer read (its folders are added again). Migrations: `packages/local-db/migrations/migrations.json`
  (`[{ tag, statements: string[] }]`, ordered) is compiled in (`include_str!`) and applied at
  start-up before the window exists, the package's algorithm: each missing migration in its own
  transaction with its row in `__local_db_migrations(tag TEXT PRIMARY KEY, applied_at INTEGER NOT
  NULL)`; if one fails, wipe and rebuild (the rows of `outbox` and `upload_queue` are kept, every
  view and table is dropped, every migration applied from scratch). `db_info()` reports `wiped` and
  the `migrationError`.

| Event | Payload | When |
|---|---|---|
| `db://changed` | `{ tables: string[] }` | Tables written by committed calls (`sqlite3_update_hook`), sorted, coalesced: the first change opens a 40 ms window and every table touched in it goes out in one event. A rolled-back batch or a read sends nothing. `DELETE` without `WHERE` is seen (the truncate optimisation is turned off); tables `WITHOUT ROWID` and `DROP TABLE` are not (the update hook does not see them). Writes to a virtual table's shadow tables (the FTS index, written by triggers) are left out. The package's change hub (`createChangeHub`) coalesces further for the views (90 ms quiet, 450 ms at most). |

## File seams

What the desktop knows about files, handed to the package's writers as data (like mobile's native
modules hand over the camera roll). None of these write a database. UI: `src/db/seams.ts`; Rust:
`src-tauri/src/platform/`.

| Command | Args | Returns |
|---|---|---|
| `fs_walk` | `{ root, since?: Record<folder, mtimeMs>, onBatch: Channel<WalkBatch> }` | `number` of files. Streams `{ files: FsEntry[], dirs: { path, mtimeMs, skipped }[], done }` batches of up to 500 files as they are found (hidden folders, `$RECYCLE.BIN`, `@eaDir` skipped); every folder read is in `dirs` with its mtime, read before the folder is listed, and with `since` the files of a folder whose mtime equals the one given are not sent (`skipped`). On FAT, FAT32 and exFAT volumes `since` is ignored and every file is sent (`folder_mtimes_reliable`). The last batch has `done: true`. Rejects when `root` cannot be read. |
| `fs_watch` | `{ root }` | `string`: the normalised root that `fs://changed` names. Starts a recursive watcher (replacing one for the same root). |
| `fs_unwatch` | `{ root }` | `boolean`: whether a watcher was stopped |
| `fs_read_metadata` | `{ paths }` (at most 4096) | `(FileMeta \| null)[]` in the order given: headers only, 4 threads; `unread: true` when the file or its sidecar could not be read (the rest of a batch on a volume that is gone is not tried), null when reading it panicked |
| `fs_stat` | `{ paths }` (at most 4096) | `(FsEntry \| null)[]`: null for missing files, folders and unsupported kinds; `path` and `name` as on disk, folders included (`GetFinalPathNameByHandleW` / `fcntl(F_GETPATH)`; a path asked in another case on a case-insensitive volume answers the file's real path; components down to the deepest symlink or junction keep the asked spelling, and a respelled path that does not exist is not used). A folder with 16 or more of the asked files is listed once |
| `fs_md5` | `{ path }` | `string`: MD5, lower-case hex (streamed) |
| `fs_fingerprint` | `{ path, md5, phash }` | `{ md5: string \| null; md5Error: string \| null; md5Retry: boolean; phash: string \| null; phashError: string \| null; phashRetry: boolean }`: the MD5 when asked (`md5Error` when the file cannot be read; the pHash is still made), `md5Retry` and `phashRetry` when the file could not be opened, and the 64-bit perceptual hash of the decoded thumbnail (320 px, oriented) when asked: Pillow's `L` conversion, a Lanczos resize to 32x32, a 2-D DCT-II and the top-left 8x8 against its median, bit for bit the server's `perceptual_hash.py` |
| `phash_groups` | `{ hashes: (string \| null)[], threshold }` | `number[][]`: groups of indices whose hashes are at most `threshold` bits apart, transitively (union-find in each of up to 8 threads, merged after; no pair list); groups of one are left out |

```ts
type FsEntry = { path: string; folder: string; name: string; size: number; mtimeMs: number; sidecarMs: number | null; kind: FileKind };
type FileMeta = {
  path: string; format: string; width: number | null; height: number | null;  // oriented
  takenAt: string | null;        // ISO 8601 local time, as in ImageInfo
  takenMs: number | null;        // takenAt as local wall-clock ms (read with UTC getters)
  cameraMake: string | null; cameraModel: string | null;
  camera: string | null;         // "Canon EOS R5": make + model without the make twice
  lens: string | null; lat: number | null; lon: number | null;
  durationMs: number | null;     // a video's length from its header; null otherwise
  unread: "file" | "sidecar" | null; // not readable just now: the row becomes 'retry'; "file" keeps its values, "sidecar" stores the file's own details
  rating: number | null; caption: string | null; keywords: string[];  // as in ImageInfo (sidecar merged)
  subsec: string | null; serial: string | null; imageNumber: number | null;  // SubSecTimeOriginal, BodySerialNumber, ImageNumber
  burstMode: number | null; continuousDrive: number | null; sequenceNumber: number | null;  // maker notes: Panasonic, Canon, Sony, Fujifilm
};
type FsChanges = { root: string; created: FsEntry[]; modified: FsEntry[]; removed: string[];
                   renamed: { from: string; to: string; dir: boolean }[]; rescan: boolean };
```

| Event | Payload | When |
|---|---|---|
| `fs://changed` | `FsChanges` | A watched root's events, debounced per root (350 ms quiet, 2 s at most) and checked against the disk: `created`/`modified` are supported files that exist now (a folder that appears is walked, its files `created`); `removed` are paths that are gone, files or folders (delete the path and everything below it); `renamed` are the OS's renames inside the root (a folder rename is one pair; the files below it move along), so the writer keeps the row (MD5, server state). Renames out of the root are removals, into it creations. Hidden folders are ignored. A changed, created, removed or renamed XMP sidecar reports its picture as `modified`; `sidecarMs` is the mtime of the picture's sidecar (`IMG.xmp`, else `IMG.jpg.xmp`), or null. `rescan` is true when the watcher lost events (notify's `Rescan` flag, or a watcher error). |

Uploads keep `http_fetch`'s `nativeFilePart`: its `ref` is `{ path, offset, len }` (a supported
picture or video, at most 64 MB).

## Server

A LibrePhotos server connection. **Every request goes through `packages/api-client`**: the UI calls
its endpoint functions (`endpoints.login`, `uploadExists`, `uploadChunk`, ...), which parse each
answer with the shared zod schemas that the web and mobile apps use, so the desktop tests the same
contracts. Rust only carries the bytes (`http_fetch`, the api-client's native transport) and keeps the
refresh token in the OS keychain; the backup queue is the local database's `upload_queue`.
UI: `src/server/` (session, transport, backup engine, errors) and `src/library/{api,serverApi,hooks}.ts`.
Rust: `src-tauri/src/server/`.

The UI imports the package's React-free entry `@librephotos/api-client/core` (Vite alias and
tsconfig `paths` to `../../packages/api-client/src/core.ts`, like the web app; its own `zod` 4, checked
by `scripts/check-shared-deps.mjs`).

| Endpoint (api-client) | Used for |
|---|---|
| `login` (`POST /api/auth/token/obtain/`) | sign-in |
| `refreshAccessToken` (`POST /api/auth/token/refresh/`) | a minute before the access token expires, and at start; the transport also refreshes before/after a request on its own. With less than a third of the refresh token's lifetime left it sends `rotate: true` and stores the new refresh token too (`setTokensFor`) |
| `fetchSsoConfig` (`GET /api/auth/sso/config/`) | the sign-in form's single sign-on buttons, 500 ms after the address stops changing |
| `exchangeMobileSsoCode` (`POST /api/auth/sso/mobile/token/`) | trades the single sign-on code and the PKCE verifier for the tokens |
| `fetchUserSelfDetails` (`GET /api/user/<id>/`) | the account menu's name and avatar, each time it opens |
| `logout` (`POST /api/auth/token/blacklist/`) | sign-out (best effort) |
| `uploadExists` (`GET /api/exists/<md5><user id>`) | checker, dedupe before an upload, the info panel |
| `uploadChunk` (`POST /api/upload/`) | 8 MB chunks, multipart (`file`, `offset`, `md5`, `upload_id` after the first; `Content-Range`) |
| `completeUpload` (`POST /api/upload/complete/`) | `upload_id`, `md5`, `filename`, `device_modified_at` (ISO 8601 with offset) -> `photo_id`, `job_id` |
| `sealUploadImports` (`POST /api/upload/seal/`) | when the upload queue runs dry |
| `searchPhotos` (`GET /api/photos/searchlist/`) | server search merged into local search; the shape (flat or date groups) follows the user's `semantic_search_topk`, read once per sign-in with `fetchUserSelfDetails` |
| `fetchPhotoDetails` (`GET /api/photos/<id>/`) | info panel: caption, people, tags, place, rating |
| media helpers `squareThumbnailUrl`, `bigThumbnailUrl`, `faceUrl` | the URLs the media proxy fetches (below) |
| `fetchUserAlbumsList`, `fetchAutoAlbumsList`, `fetchPeopleAlbums`, `fetchPlaceAlbumsList`, `fetchThingAlbumsList` | the Albums page's rows and lists (`src/albums/data.ts`) |
| `fetchUserAlbum`, `fetchAutoAlbum`, `fetchPlaceAlbum`, `fetchThingAlbum`; `fetchPerson`, `fetchDayList` + `fetchDateAlbumPhotosChunk` (`person`) | an album's, event's, place's, thing's or person's photos |

Contract errors: a `ResponseParseError` (an answer that breaks its schema) is logged as
`[api-client] the answer of "<endpoint>" breaks its schema: <issues>` and shown as a toast, at most
once per endpoint every 30 s (`src/server/errors.ts`, `onContractError`). It is never read as an
empty answer.

| Command | Args | Returns |
|---|---|---|
| `server_status` | none | `ServerState` |
| `server_session` | none | `{ url, username, userId, refresh }`: the saved sign-in the UI's token supplier starts from (`refresh` from the keychain, null when signed out) |
| `server_prepare_sign_in` | `{ url }` | `string`: the normalised address (`https://` assumed, `http://` for localhost and private addresses, a trailing `/api` dropped; rejects for a bad one). `http_fetch` may reach it from now on. |
| `server_probe` | `{ url }` | `string`: the normalised address, like `server_prepare_sign_in`, but `http_fetch` may reach only `<url>/api/auth/sso/config/` there (the SSO buttons of a typed address) |
| `server_signed_in` | `{ signIn: { url, username, userId, refresh, access } }` | `ServerState` (when the keychain refuses, the sign-in holds for this run and `error` says so, as for `server_rotated`); after `endpoints.login` succeeded: the refresh token goes to the keychain (service `LibrePhotos Viewer`, `LPVIEW_KEYRING_SERVICE` for tests; account `<url>\|<username>`), url/username/userId to `<data dir>/settings.json`. (The library follows the account itself: see "Library", hash pass.) Rejects for a URL that was not prepared. |
| `server_set_access` | `{ token }` | `null`; the access token the client holds now (for the media proxy only) |
| `server_rotated` | `{ rotated: { sent, refresh, access } }` | `boolean`; a rotation's answer: under the keychain lock, only while the stored refresh token is still `sent`, the keychain and Rust's copy take `refresh` and `access`. When the keychain refuses, Rust keeps the new pair for this run anyway (the old token is blacklisted on the server), sets `error` to say the sign-in may be asked for again at the next start, and emits `server://status`; the next rotation the keychain takes clears it. `false` when they no longer hold `sent` (a sign-out or another sign-in came first); the UI then logs `refresh` out |
| `server_sso_begin` | `{ url }` | `{ flow, redirectUri }`: listens on a new `127.0.0.1` port, `redirectUri` is `http://127.0.0.1:<port>/sso`; ends the wait of an earlier flow. Rejects for a URL that was not prepared |
| `server_sso_wait` | `{ url, flow, start, state }` | `{ kind: "code", code } | { kind: "refused", reason } | { kind: "cancelled" }`; opens `start` (only under `<url>/api/auth/sso/mobile/start/`) in the default browser and waits up to five minutes for `/sso?state=<state>` (`state`: 16 to 128 of `A-Za-z0-9_-`). A request with another state, or to another path, gets 404 and the wait goes on; the answer gets a page that says to go back to the app. `cancelled` when a newer flow, `server_sso_cancel` or a sign-out ended it, or the time ran out |
| `server_sso_cancel` | none | `null`; ends the waiting flow |
| `server_signed_out` | `{ reason }` | `null`; forgets the tokens (keychain too, under the keychain lock); url and username stay. Deletes the user's cached server media (`server-media/<folder>-<userId>`) and ends a waiting single sign-on. `reason` (an expired session) shows as `error` until the next sign-in. |
| `server_set_backup` | `{ on }` | `null`; the switch is saved here; the UI sets every root's `backup_selection` to it (new roots follow it) and, when off, drops the queued uploads of library files (`cancelFolderBackups`) |
| `server_set_paused` | `{ paused }` | `null`; pause uploads (checks go on) |
| `server_open_web` | `{ path }` | `null`; opens `<server address><path>` in the default browser, `http://` too (the saved address of the sign-in); `path` starts with `/` and holds only letters, digits and `/-_.~?=&`, no `..` or `//`; rejects when no address is saved |
| `server_save_original` | `{ request: { server, userId, imageHash, name } }` | `number \| null`: the bytes saved, `null` when the user cancels. Opens the save dialog in Rust with `name` (cut to a plain file name) as the suggestion, asks `<server>/media/photos/<imageHash>?original=1` with the account's token on a client with a connect and a 60 s idle read timeout (no limit on the whole download), writes it to a hidden `.<name>.<pid>-<n>.lpview-part` file next to the picked path and renames that over it (`filelock::lock_for_write`, `rename_retrying`). Once the server answered, part files of the same target name that another run (pid) left at least 10 minutes ago are swept; a name over 200 bytes is cut in the part file's name, so it stays within 255. Rejects, leaving the target as it was, when the hash is not plain letters and digits, the server answers an error or stops sending, or another account (or none) is signed in at the start, before a part is written or before the rename. Model: `verification/desktop-io/SaveOriginal.tla`. |
| `http_fetch` | raw bytes (below) | raw bytes (below); rejects with a string when there is no answer |
| `http_fetch_abort` | `{ id }` | `null`; cancels that request |

`http_fetch` (the api-client's `createNativeFetch`, `src/server/transport.ts`, `src-tauri/src/server/http.rs`):
one binary IPC message each way, `u32 LE n | n bytes of JSON head | body`. Request head
`{ id, url, method, headers: [name, value][] }`, with the body as the webview encoded it (JSON, or
multipart with its boundary in `content-type`); response head `{ status, statusText, headers }`.
Any HTTP status is an answer. Only URLs under the connected server, or the one being signed in to,
are sent; anything else rejects. The head may carry `fileParts: { marker, ref: { path, offset, len } }[]`
(the api-client's `nativeFilePart`): Rust replaces each marker in the body with `len` bytes (at most
64 MB) of the file at `path` (a supported picture or video) from `offset` before sending.

```ts
type ServerState = {
  connected: boolean; url: string | null; username: string | null; userId: number | null;
  backup: boolean; paused: boolean;
  error: string | null;   // why the last sign-in ended ("Your sign-in expired. Sign in again.")
};
// What the library's `useServerStatus` shows: ServerState, the library's backup counts
// (`localBackupCounts(db, "folder")`), and the backup engine's progress.
type ServerStatus = ServerState & {
  counts: { total: number; unknown: number; present: number; absent: number; uploading: number;
            failed: number; wanted: number; pendingBytes: number };  // library files by state
  uploads: { name: string; sent: number; total: number }[];  // in flight
  rate: number;           // bytes/s over the last ~8 s
  uploadedFiles: number; uploadedBytes: number;  // since the app started
};
type RemoteOf = { state: RemoteState; photoId: string | null; md5: string | null;
                  imageHash: string | null; inLibrary: boolean };
```

- Tokens: the UI's `TokenSupplier` (`src/server/session.ts`) holds both tokens in memory only
  (never web storage), loaded from `server_session` at start. Each new access token goes to Rust
  (`server_set_access`) and is refreshed a minute before it expires, so server thumbnails keep
  loading while no API request is due. A refused refresh signs out (`server_signed_out` with the
  "expired" reason) only while the refused token is still the stored one.
- Renewal (#3186): the api-client's single flight rotates a refresh token with less than a third of
  its lifetime left (`renewalDue`); `storeRotated` hands the answer to `server_rotated`, then takes it
  only while the session still holds the token sent. A request that started with the old token goes
  on with the new one (`renewedFrom`). A renewed token nobody stores is logged out (`revokeUnstored`).
  TLA+: `DesktopSessionRenewal`.
- Single sign-on: `signInWithSso` takes a turn (`signInTurn`, also taken by a password sign-in,
  Cancel and a sign-out), makes the PKCE verifier (64 hex characters) and challenge (S256) and a
  state, calls `server_sso_begin`, `server_sso_wait` with the server's
  `/api/auth/sso/mobile/start/<provider>/?redirect_uri=...&code_challenge=...`, and trades the code.
  A session that arrives after its turn has passed is logged out, also when the turn passes while
  `server_signed_in` saves it (`server_signed_out` then). TLA+: `DesktopSso`.
- Both sign-ins ask for `renewable: true`: only such a sign-in may rotate, and its log-out ends
  every token of it on the server. A retry of a rotation whose answer was lost gets the same renewed
  token again; the transport never logs out a renewed token that is already the stored one.
- Sign-out (`signOut`): takes a turn, forgets the tokens (`server_signed_out`), then logs the refresh
  token out once the flights settled. The backup engine stops the account's uploads and the server
  pages drop their caches through `onSessionChange`.
- Identity: a server photo's `image_hash` is the file's MD5 (hex) followed by the user id, so a
  local MD5 maps to the server without a lookup and back (`localAssetsByHash`).

| Event | Payload | When |
|---|---|---|
| `server://status` | `null` | The connection, the backup switch or the pause changed: call `server_status` (the backup engine also looks for work). |

### Backup

The engine is TypeScript (`src/server/backup.ts`) and starts with the app; its queue is the local
database's `upload_queue`, written through `packages/local-db` (`queries/upload-queue.ts`), so
nothing is lost on a restart or a reloaded UI. Rust only hashes (`fs_md5`) and reads chunks.

- Queue: the hash pass queues hashed files of backed-up roots that are not on the server yet
  (`enqueueBackups`); "Upload to LibrePhotos" on one file is `requestUpload` (a loose file gets a
  row first: `upsertLooseFile`).
- Checker: `claimExistenceChecks` (32 at a time, atomic), `uploadExists` 4 at a time ->
  `markSkipped` (on the server) or `markAbsent` (an uploader takes it; it is not checked again).
- Uploaders (2 at a time; never while paused): `claimNextUpload` (atomic; a file whose hash is
  being uploaded by a copy waits), re-stat (`fs_stat`; a changed file is hashed again and starts
  over), re-check `uploadExists` (dedupe -> `markSkipped`), then `uploadChunk` per 8 MB chunk,
  whose file part is a `nativeFilePart({ path, offset, len })` that `http_fetch` fills from the file
  (no chunk crosses IPC), with `setUploadProgress` after every chunk (an upload resumes after a
  restart; a 400 naming another offset continues there, an expired upload, 404/410, starts over),
  then `completeUpload` -> `markDone` (with the photo id). When the queue is empty the collected
  `job_id`s are sealed with `sealUploadImports`. Failures: `markFailed` (the package's backoff,
  30 s x 2^attempts, at most 5 attempts; "Retry" is `retryFailed`); network errors, 5xx, 429 and
  401 do not count (the row goes back to pending).
- `resetInFlightUploads` (at engine start): checks in flight are asked again, uploads resume.
- Server reinstall: the checker reads `database_id` from `syncCounts` (`checkServerInstance`) at
  start, after a session change and at most every 10 minutes; when it changed,
  `adoptServerInstance` forgets the finished uploads and `enqueueBackups` queues the files again.
  A failed request, a missing `database_id` or an answer for another account changes nothing.
- Accounts: a check or an upload sends its requests for the user it was claimed under
  (`forUser`), and writes its answer with the claim (`checkClaim`, `uploadClaim`): only the row
  it claimed, in the state it claimed it in, with the same `enqueued_at`. If that user is no
  longer the signed-in one, the row goes back to pending instead.
- Pause and switch: each upload has an `AbortController` whose signal every request of it
  carries. `server_set_paused` -> `server://status` -> `setUploadsPaused(true)` and a session
  change to another account (`stopJobsOfOtherAccounts`) abort it: the request in flight is
  cancelled (`http_fetch_abort`), no further request goes out, and the row goes back to pending
  with the offset the app last recorded (`setUploadProgress` after each chunk the server
  answered); a server that holds more answers 400 with its offset, and the upload continues there.
- The info panel asks about one file directly (`uploadExists`); a "yes" is kept with
  `recordServerHas`.
- Runs only while the window is open (the app has no tray yet).

### Server media

`<lpview base>/remote?src=<url>`: a server thumbnail, where `src` is the URL the api-client's media
helpers build (`squareThumbnailUrl` / `bigThumbnailUrl` / `faceUrl` of the connected server; only
`<server>/media/square_thumbnails/<hash>[.webp]`, `.../thumbnails_big/<hash>` and a face crop
`.../faces/<letters, digits, _>.jpg` are served, and the account avatar
`.../avatars/<letters, digits, _-.>`, which is never cached on disk),
fetched with the access token of the same sign-in as the address and cached in
`<data dir>/server-media/<folder>-<userId>/<file>` (`Cache-Control: immutable`). 400 for any other
`src`, the server's status otherwise (502 when it cannot be reached). A 401, also to a request sent
without a token, is asked again once with a fresh access token: `Server::fresh_access` takes its turn
(one refresh at a time), reads address, access and refresh token in one step, gives up when the address
changed, uses a newer stored access token if there is one (the request before it refreshed), else posts
the refresh token to that address's `/api/auth/token/refresh/`, unless that token was refused less than
10 s ago, and keeps the answer only while the same refresh token is stored (TLA+: `DesktopSession`,
`RefreshStaysHome`).

The same route serves a server photo's original and a server video (`photoUrl` / `videoUrl`:
`<server>/media/photos/<hash>` and `.../photos/<hash>.mp4`), with the same one-step read of address and
token, and never cached on disk. An original is read whole (at most 128 MB, else 415) and answered with the
server's `Content-Type` and `Cache-Control: private, max-age=600`; only the newest original asked for is
read on, an older download stops with 409. A video is asked for in ranges of at most 8 MB: the webview's
`Range` is passed on, an open, longer or suffix one cut to 8 MB (`capped_range`), none asked as the first
8 MB; the server's `206` and `Content-Range` go back with `Accept-Ranges: bytes`, and a whole answer of at
most 8 MB goes back as it is (`video_delivery`). A `200` without `Content-Length` is a conversion the
server streams as it goes: the proxy reads its first chunk and hangs up, which starts the server's
cached copy, notes the URL as converting and answers 503. The viewer then asks `server_video_converting`
and shows "LibrePhotos is converting this video" with Retry; once the copy is done the server serves it
with ranges. A longer `200` with a length is answered 415 and the viewer says the video can't be played
here.

### Server photos in the viewer

The viewer steps through a list of `FileEntry`; a photo that is only on the server is one too, made by
`serverEntry` (`src/viewer/source.ts`): `path` is its `photoUrl`, `kind` image or video, and `server`
(`ServerMedia`) holds the account (`server`, `userId`), the `imageHash` and the three server URLs that
`imageUrl()` turns into `/remote` URLs instead of `lpview` file URLs: `thumb` the square thumbnail (a
video's big thumbnail), `screen` the big thumbnail, `full` the original or the video. A list may mix
local files and server photos (search opens its local results followed by its LibrePhotos-only ones).

- Opening: `App` takes a `ViewerSource` `{ title, files, index }`; `serverSource(title, photos, index,
  account)` builds one from `ServerPhotoRef`s (`{ imageHash, video, date }`, what a search hit or any
  `PigPhoto` list gives). The library's `onOpen(source)` is the one way in, so an album, person or
  place page opens its photos the same way.
- Details: `useServerPhoto(file)` (`src/viewer/serverPhoto.ts`) reads `fetchPhotoDetails`, and for the
  owner `fetchPhotoAlbums` and `fetchPhotoTags`, through `clientFor` of the entry's account, keyed by
  server, user and hash (64 kept); `loadServerPhoto` reads again, and a read that a later one overtook
  follows the later one.
- Zoom: past the big thumbnail the stage loads `full` only when the webview can draw the original as the
  server shows it (`serverOriginalLongEdge`: JPEG, PNG, WebP, AVIF or GIF, no turn in LibrePhotos, or an
  edited photo's ready rendition); RAW, HEIC, TIFF and JPEG XL stay on the big thumbnail, as on the web.
  No tiles, no rotate on disk, no copy, no Show in folder.
- Edits (owner only): rating, favourite, caption, date taken and tags go straight to the server with
  `sendField` (`setPhotoRating`, `setPhotosFavorite`, `savePhotoCaption`, `setPhotoTimestamp`, `fetchPhotoTags` + `createTag`
  / `addPhotosToTag` / `removePhotosFromTag`), one after another per photo (`src/edits/serverEdits.ts`).
  The panel shows each edit at once from an overlay (`serverOverlay.ts`, one generation per field); a
  refused edit takes back its field unless a newer edit of it is waiting; when none is in flight the
  details are read again and the overlay is cleared if no edit was made meanwhile (TLA+:
  `verification/desktop-data/ServerPhotoEdit.tla`). They do not use the outbox: the photo was just read
  from the server, and an error is shown at once. Add to album uses `addPhotosToUserAlbum` /
  `createUserAlbum` through `clientFor` of the entry's account. Editing, Add to album and the trash are
  offered only while the entry's account is the one signed in (`useAccountMatches`); a sign-out or account
  switch forgets the cached server photos and reads the ones on screen again (`watchServerPhoto`), so they
  show the new answer or an error, never loading for good.
- Move to trash (the owner's photo, not in the trash yet) asks first like Delete for a file, unless "Don't
  ask again", then calls `setPhotosDeleted`; the photo leaves the list, with an Undo toast, only when
  the answer's `updated_hashes` names it. Undo restores it, and puts it back in place only when the
  answer names it and the same list is still open (`openSeq`).

### Albums

`src/albums/`: the library's **Albums** page (sidebar entry while signed in), read only. The hub has a row
per kind (My albums, People, Events, Places, Things) with **View all** lists and detail pages; a detail
page shows the photos in the library `Grid` (`remote` tiles without the cloud badge) and opens them with
`serverSource`; a **View all** list renders only the rows of cards on screen (`cardWindow.ts`). Every read
goes through `clientFor` of the account signed in when the page started (`PageLoader`, `pageLoader.ts`).
Pages asking for the same thing share one load (`Flight`), which stops asking once no page shows it,
unless the viewer waits for its whole list: then it reads on to the end and is cached; its parts and answer are taken only while the same account is signed in.
Answers are cached per account in two caches: `cardsCache` (the card lists, 32 of them) and
`photosCache` (the photos of every kind's detail pages, up to 100,000 photos in all, the oldest dropped
first). A cached page shows at once on the next visit while it reads again; a failed re-read keeps it. A
change of account empties both caches, cancels the loads and sends the page back to the hub (the
library remembers its place per account, `lastPlace`); signing out leaves the Albums page for
Photos and empties the caches too. A person's photos are read 300 at a time
(`fetchDateAlbumPhotosChunk`, 8 day pages at once), shown as they come; a photo opened before they are all
read opens with those read so far, and the viewer gets the whole list when the load ends (`more`,
`withWholeList`), on the same photo and without one deleted meanwhile. Modelled in
`verification/desktop-io/ServerPages.tla`. **Open in the web app** (page header, and the viewer's ⋮ for a server photo of the signed-in
account: `/photo/<hash>`) is `server_open_web` with the web route (`webPathOf`).
