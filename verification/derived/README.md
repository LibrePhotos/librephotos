# derived

TLA+ models of data the backend derives from a photo and keeps beside it: the thumbnails a rotation makes again, the text and search embedding the ML jobs store, the per-user similarity index and the download archives. The transcode cache and the editor's thumbnails against the HTTP cache are modelled in `caches/`.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at e9df8bdc9 with the fix for findings 1, 3, 5 and 6.

## RotateRegen

Promise: two rotations of one photo at once keep both turns, and once both are done the big thumbnail and the square show the photo's `local_orientation`. The web lightbox sends one POST per click without waiting, and each request runs in its own thread or web process.

| Action | Backend |
|---|---|
| `Load` | `apps/backend/api/metadata/photo_writer.py` `_turn_and_render`: the Photo row under `select_for_update()` in `transaction.atomic()` (before 1.8.0: `_get_rotatable_photo` in `api/views/photos.py`, no lock) |
| `Save` | `compose_orientation` on the loaded `local_orientation`, `photo.save(update_fields=["local_orientation", "last_modified"])` |
| `Delete` | `api/thumbnails/render.py` `regenerate_thumbnails` -> `delete_thumbnail_files` |
| `Plan` | `generate_thumbnail` -> `_create_missing_static_thumbnails`: the files not on disk now |
| `WriteBig`, `WriteSq` | `create_static_thumbnails`: the big WebP, then the square from it (from the big file when another request wrote it) |

Constants: `Turn1`, `Turn2` (quarter turns of each request), `Locked` (the code since 1.8.0: load to last write under one Photo row lock), `LockSaveOnly` (a lock around load and save only).

| Config | Turn1 | Turn2 | Locked | LockSaveOnly | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|
| RotateRegen | 1 | 1 | TRUE | FALSE | current code | ok | #1 (fixed) |
| RotateRegenUnlockedMismatch | 1 | 1 | FALSE | FALSE | mutation (the code before 1.8.0) | ThumbnailsMatch | |
| RotateRegenUnlockedMismatchOpposite | 1 | 3 | FALSE | FALSE | mutation (the code before 1.8.0) | ThumbnailsMatch | |
| RotateRegenUnlockedLostTurn | 1 | 1 | FALSE | FALSE | mutation (the code before 1.8.0) | NoLostTurn | |
| RotateRegenLockSaveOnly | 1 | 1 | FALSE | TRUE | mutation | ThumbnailsMatch | |

- #1 (fixed): two quick rotate clicks lost a turn, or left the grid square one turn behind the big thumbnail. The rotation now holds the Photo row from the load through the regeneration; on SQLite the IMMEDIATE transaction serializes the two requests.

## StaleEnrichment

Promise: once the scan has caught up and no task runs, the stored OCR text is the current picture's or there is none (so the next OCR run reads it), and a category the user set stays as they set it. One photo, OCR tasks `Tasks`, a file replaced up to `MaxReplace` times.

| Action | Backend |
|---|---|
| `Load` | `apps/backend/api/directory_watcher/processing_jobs.py` `_photo_for_task`: image_hash, category_source, is_document |
| `Read` | `_run_ocr_for_photo`: the OCR sidecar reads the file as it is now |
| `Write` | `_run_ocr_for_photo`: in `transaction.atomic()`, `_still_the_loaded_picture` (`select_for_update` on the Photo row with the loaded image_hash), `PhotoOcr.objects.update_or_create`, then `_derive_is_document` (an UPDATE that skips `category_source="user"`) |
| `Replace` | another program writes a different picture to the file |
| `Rekey` | `api/directory_watcher/file_handlers.py` (NEW_PICTURE): new image_hash and `discard_generated_content` in one transaction |
| `Requeue` | the follow-up OCR run picks photos without text for the active engine (`needs_ocr`) |
| `UserSet` | the category endpoint: `is_document`, `category_source="user"` |

The search embedding (`api/search/embedding_jobs.py` `_store_embedding`, a conditional UPDATE on the loaded image_hash) and Classify Media (`_write_category_flags`, UPDATEs that skip `category_source="user"`) have the same shape.

Constants: `Tasks`, `MaxReplace`, `Guard` (the code since 1.8.0), `GuardCategoryOnly` (only the category half of it).

| Config | Tasks | MaxReplace | Guard | GuardCategoryOnly | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|
| StaleEnrichment | 2 | 1 | TRUE | FALSE | current code | ok | #3 (fixed) |
| StaleEnrichmentBig | 3 | 2 | TRUE | FALSE | current code, larger bounds | ok | |
| StaleEnrichmentUnguardedText | 2 | 1 | FALSE | FALSE | mutation (the code before 1.8.0) | TextDescribesPicture | |
| StaleEnrichmentUnguardedCategory | 2 | 1 | FALSE | FALSE | mutation (the code before 1.8.0) | UserCategoryKept | |
| StaleEnrichmentCategoryOnly | 2 | 1 | FALSE | TRUE | mutation | TextDescribesPicture | |

- #3 (fixed): OCR text and the search embedding read from a picture that a rescan replaced meanwhile were stored on the new picture, and nothing read it again; OCR and Classify Media overwrote a category the user set during their run.

## SimilarityRebuild

Promise: an embedding committed before a rebuild starts is in the index once the rebuilds are done. Two rebuilds of one user's index ("trig", started by the embedding job after it stored the embedding, and "other", started at any time); the sidecar handles one POST at a time.

| Action | Backend |
|---|---|
| `Embed` | `apps/backend/api/search/embedding_jobs.py` `store_clip_embeddings` |
| `BeginEarly` | `api/search/similarity.py` `_begin_rebuild`: the begin POST with an empty page, before any page is read; the sidecar's `begin_rebuild` supersedes the open rebuild |
| `Read` | `_build_pages`: the keyset query of one page |
| `Post` | `_post_build_page`: a page with the rebuild token, the last one with `commit`; a superseded rebuild is answered 409 and stops |
| `Kill` | the worker dies; the task is delivered again |

Constants: `Pages`, `PageOfP` (the page the new embedding is on), `BeginFirst` (the code since 1.8.0; before it the begin went with page 1).

| Config | Pages | PageOfP | BeginFirst | Kind | Expected | Finding |
|---|---|---|---|---|---|---|
| SimilarityRebuild | 2 | 1 | TRUE | current code | ok | #5 (fixed) |
| SimilarityRebuildPages3 | 3 | 2 | TRUE | current code | ok | |
| SimilarityRebuildBeginWithPage | 2 | 1 | FALSE | mutation (the code before 1.8.0) | NewEmbeddingIndexed | |
| SimilarityRebuildBeginWithPageOnePage | 1 | 1 | FALSE | mutation (the code before 1.8.0) | NewEmbeddingIndexed | |
| SimilarityRebuildBeginWithPagePage2 | 2 | 2 | FALSE | code before 1.8.0, embedding on page 2 | ok | |

- #5 (fixed): a rebuild that read page 1 before a new embedding was stored could begin after, and commit after, the rebuild that read it, so the new photo stayed out of the index until the next rebuild.

## ZipArchive

Promise: every download archive is deleted eventually, and never while the client downloads it.

| Action | Backend |
|---|---|
| `Claim` | `apps/backend/api/photos/zip_downloads.py` `zip_photos_task`: `LongRunningJob.claim`; a redelivered task gets None |
| `WritePart`, `Publish` | the archive streamed into `<name>.zip.part`, then `os.replace` |
| `Complete`, `Schedule` | `lrj.complete()`, then `schedule_once("...delete_zip_file", at=now + 1 day)` |
| `Kill`, `Redeliver` | the worker dies at any point; the task is delivered again |
| `Download`, `ClientDelete` | the web client fetches the archive after SUCCESS, then deletes it |
| `ScheduledDelete` | `delete_zip_file` a day later |
| `SweepPart` | `_remove_abandoned_zips` at the next archive build: a `.part` or `.zip` untouched for a day (before 1.8.0 only `.part`) |

Constants: `MaxDeliveries`, `Sweep` (the code since 1.8.0), `SweepSparesDownload` (FALSE: a sweep without the day-old rule).

| Config | MaxDeliveries | Sweep | SweepSparesDownload | Kind | Expected | Finding |
|---|---|---|---|---|---|---|
| ZipArchive | 2 | TRUE | TRUE | current code | ok | #6 (fixed) |
| ZipArchiveNoSweep | 2 | FALSE | TRUE | mutation (the code before 1.8.0) | liveness EventuallyNoArchive | |
| ZipArchiveSweepAny | 2 | TRUE | FALSE | mutation | NotDeletedWhileDownloading | |

- #6 (fixed): a worker killed between publishing an archive and scheduling its delete left the archive on disk for good.

## Not modelled

- Deleting a user now queues `forget_similarity_index`, which sends `DELETE /build/` to the similarity sidecar; before 1.8.0 the deleted user's vectors stayed on disk. One request, no interleaving to model.
