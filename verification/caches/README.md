# caches

TLA+ models of files the backend derives from a photo and serves from a cache: the disk cache of transcoded videos, and the thumbnails an editor save makes again against the browser's year-long cache of a `?v=` thumbnail, and a video whose cut changes under its URL. The other derived data (rotation, ML results, the similarity index, download archives) is modelled in `derived/`.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at a2cc8f2e6 with the fix for finding 2.

## TranscodeCache

Promise: the cache serves only a conversion ffmpeg finished, never a copy made before the video was last discarded, and no more background conversions run at once than `TRANSCODE_CACHE_MAX_CONCURRENT`. Conversions `Convs` of videos `Videos` run in any web process; a discard (photo deletion, rescan rebuild, probe repair, file re-key) may come at any time.

| Action | Backend |
|---|---|
| `CheckFinal` | `apps/backend/api/video/transcode_cache.py` `ensure_cached`: the finished file is not there |
| `Count` | `_claim`: `_in_flight` counts the `*.part` output files, under `_locked` (an OS file lock on `.transcode-cache.lock` in the cache folder, held across processes) |
| `Create` | `_claim_output`: the claim marker `<hash>.mp4.claim` created with `O_EXCL` and holding a token, and the conversion's own output `<hash>.mp4.<token>.part`; ffmpeg writes to that output |
| `Finish` | ffmpeg exits 0 (`run_transcode` after `_watch`) |
| `Publish` | `_finish` under the lock: `os.replace(output, final)` only while the marker holds this conversion's token, else the output is deleted |
| `Kill` | the process dies; its output stays |
| `DropStale` | `_drop_stale_parts`: an output not written for 6 hours, and a marker whose output is gone |
| `Discard` | `discard` under the lock: removes the finished file and the marker; a running ffmpeg goes on writing its own output, which its `Publish` deletes |

Constants: `Convs`, `Videos`, `MaxConcurrent`, `MaxDiscards`, `Fix` (per-conversion outputs and the token in the marker), `Locked` (the file lock). Both are TRUE in the code since 1.8.0; both FALSE is the code before it, where every conversion of a video wrote to `<hash>.mp4.part`.

| Config | Fix | Locked | Kind | Expected | Finding |
|---|---|---|---|---|---|
| TranscodeCache | TRUE | TRUE | current code | ok | #2 (fixed) |
| TranscodeCacheBeforeServed | FALSE | FALSE | mutation (the code before 1.8.0) | ServedIsComplete | |
| TranscodeCacheBeforeCap | FALSE | FALSE | mutation (the code before 1.8.0) | CapHolds | |
| TranscodeCacheSharedPart | FALSE | TRUE | mutation | ServedIsComplete | |
| TranscodeCacheLockedSharedPartCap | FALSE | TRUE | mutation | CapHolds | |
| TranscodeCacheUnlocked | TRUE | FALSE | mutation | CapHolds | |

Every config: three conversions, two videos, `MaxConcurrent = 1`, one discard.

- #2 (fixed): a conversion discarded while ffmpeg ran published the next play's half-written file under the finished name, and since every serve refreshes its mtime the eviction never removed it; two claims at once both passed the concurrency cap.

## EditThumbCache

Promise: with no save in progress, the media view serves the committed edit's thumbnail, and what a browser keeps under the current `?v=` is the committed picture.

| Action | Backend |
|---|---|
| `Begin`, `Write` | `apps/backend/api/editing/renditions.py` `_store`: in one transaction, `_show` -> `regenerate_thumbnails` writes the new picture to `<image_hash>.webp` in place (`DiskChange.keep` made a copy) and bumps `Thumbnail.revision` |
| `Commit` | the transaction commits |
| `Abort` | an exception after `_show`: the transaction rolls back and `DiskChange.roll_back` puts the old files back |
| `Kill` | the process dies before the commit: the database rolls back, `roll_back` never runs |
| `ReadList` | a grid request reads the committed `thumbnail_version` (`api/serializers/simple.py`), folded into `?v=` |
| `Fetch` | the browser asks for that `?v=` once and keeps the answer for a year (`api/serving/caching.py` `VERSIONED`) |

Constants: `MaxSaves`, `CanKill`, `Fix` (a proposed fix, not in the code: the rebuilt thumbnails go under new names that the Thumbnail row switches to in the save's transaction, and the old files go after the commit).

| Config | MaxSaves | CanKill | Fix | Kind | Expected | Finding |
|---|---|---|---|---|---|---|
| EditThumbCacheCurrentServer | 2 | TRUE | FALSE | current code | ServerShowsCommitted | #4 (open) |
| EditThumbCacheCurrentCache | 2 | TRUE | FALSE | current code | CacheShowsCommitted | #4 (open) |
| EditThumbCacheCurrentCacheAbort | 2 | FALSE | FALSE | current code | CacheShowsCommitted | #4 (open) |
| EditThumbCacheRenamed | 2 | TRUE | TRUE | model of the proposed fix | ok | |

- #4 (open): an editor save killed before its commit leaves the thumbnails showing an edit that does not exist, and a grid fetch during a save that then rolls back or is killed keeps that picture under the current `?v=` for a year. The renditions themselves are fenced by version since 1.8.0 (`metadata/EditorVersions.tla`); the thumbnails still need file names that change with the committed row.

## VideoCutCache

Promise: a person a video is shared with plays the file its URL serves now, never a cut the owner has replaced.

| Action | Backend |
|---|---|
| `Change` | a trim's cut becomes ready or the trim is reverted: `/media/photos/<image_hash>` serves another file (`apps/backend/api/editing/trims.py` `video_source`), with another ETag (`api/serving/caching.py` `file_etag`, or nginx's own behind `X-Accel-Redirect`) |
| `Play` | the browser plays the URL: with `Revalidate` (`api/views/media.py` `_video_response` and `_library_copy_response` -> `caching.revalidated`, `private, no-cache`, which nginx keeps through `X-Accel-Redirect`) it asks with `If-None-Match` and gets a 304 or the new file; without it a kept copy may be used as it is |
| `Expire` | a heuristic freshness runs out |

| Config | MaxChanges | Revalidate | Kind | Expected |
|---|---|---|---|---|
| VideoCutCache | 3 | TRUE | current code | ok |
| VideoCutCacheHeuristic | 3 | FALSE | the code before 1.10.0's fix | PlayShowsServed |

Not modelled: two files with the same mtime and size, which would share an ETag; a live conversion, which is `no-store`.

Last confirmed against the code at the commit that added it (1.10.0).
