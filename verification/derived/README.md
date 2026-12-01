# derived

TLA+ models of data the backend derives from a photo and keeps beside it: the thumbnails a rotation makes again, the text and search embedding the ML jobs store, the per-user similarity index and the download archives. The transcode cache and the editor's thumbnails against the HTTP cache are modelled in `caches/`.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at aacc2621d with the fix for findings 1, 3, 5 and 6.

## RotateRegen

Promise: two rotations of one photo at once keep both turns, folding the rotation into the file's own EXIF Orientation (media-file write-back) never changes what is shown, and once everything is done the thumbnails show the photo as it is shown. The web lightbox sends one POST per click without waiting, each request in its own thread or web process; a Write Metadata job or a queued retry folds a photo outside any rotation (process 3). Quarter turns 0..3 stand for the orientations; the photo is shown at file orientation + `local_orientation`.

| Action | Backend |
|---|---|
| `Load` | `api/views/photos.py` `_get_rotatable_photo` |
| `Turn` | `apps/backend/api/metadata/photo_writer.py` `_turn`: one short `transaction.atomic()` that locks the PhotoEdit row (and gives way to `rotate_edit` when the edit is shown), bumps `Thumbnail.revision` (`render.bump_revision`), locks the Photo row, composes the turn on the `local_orientation` read under the lock and swaps the shown size |
| `FoldWrite` | `write_rotation` -> `_fold_rotation_into_file`, under the per-photo file claim: reads `local_orientation` again and writes the file |
| `FoldReset` | `_adopt_written_orientation`: one short transaction (Thumbnail, then Photo row) that sets `local_orientation` to what is left on top of the fold (`render.local_orientation_after`) and bumps the revision; the fold then renders while it still holds the claim |
| `SkipFold` | the claim is busy: the fold is queued (process 3) |
| `Render` | `api/thumbnails/render.py` `stage_static_thumbnails`: renders to `<hash>.<token>.staged.webp` outside any transaction |
| `Publish` | `publish_static_thumbnails`: the Thumbnail row locked; only while the revision is the one rendered for, `os.replace` the staged files into place and bump it; otherwise drop them |

A render whose publish is dropped needs no retry: whatever moved the revision (a turn or a fold) renders after itself. `rotate_photo` renders after the write-back, in a `finally`, unless its fold changed `local_orientation` and so already rendered.

Constants: `Turn1`, `Turn2`; `Fold` (the requests fold, media-file write-back), `LibraryFold` (a fold outside a rotation); `LockedCompose`, `FoldRereads`, `FoldRenders`, `Fenced` (the code since 1.8.0, all TRUE); `FenceOnOrient` (fence on `local_orientation` instead of the revision).

| Config | Turn1 | Turn2 | Fold | LibraryFold | LockedCompose | FoldRereads | FoldRenders | Fenced | FenceOnOrient | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RotateRegen | 1 | 1 | FALSE | FALSE | TRUE | TRUE | TRUE | TRUE | FALSE | current code | ok | #1 (fixed) |
| RotateRegenOpposite | 1 | 3 | FALSE | FALSE | TRUE | TRUE | TRUE | TRUE | FALSE | current code | ok | |
| RotateRegenFold | 1 | 1 | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | current code | ok | |
| RotateRegenFoldOpposite | 1 | 3 | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | current code | ok | |
| RotateRegenLibraryFold | 1 | 1 | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | current code | ok | |
| RotateRegenBefore | 1 | 1 | TRUE | FALSE | FALSE | FALSE | TRUE | FALSE | FALSE | mutation (the code before 1.8.0) | ShownTurn | |
| RotateRegenUnlocked | 1 | 1 | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | FALSE | mutation | NoLostTurn | |
| RotateRegenUnfenced | 1 | 1 | FALSE | FALSE | TRUE | TRUE | TRUE | FALSE | FALSE | mutation | ThumbnailsMatch | |
| RotateRegenFenceOnOrient | 1 | 1 | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | mutation | ThumbnailsMatch | |
| RotateRegenOldFold | 1 | 1 | TRUE | FALSE | TRUE | FALSE | TRUE | TRUE | FALSE | mutation | ShownTurn | |
| RotateRegenFoldNoRender | 1 | 1 | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | FALSE | mutation | ThumbnailsMatch | |

- #1 (fixed): two quick rotate clicks lost a turn or left the grid square a turn behind the big thumbnail, and with media-file write-back two folds counted one turn twice. The turn is now composed under the row locks, the thumbnails are rendered outside any transaction and published under a revision fence, and a fold re-reads the orientation under the file claim and keeps what was composed on top of it. Kills and render failures are not modelled: a render that fails leaves the previous thumbnails in place and the staged files removed.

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

The search embedding (`api/search/embedding_jobs.py` `_store_results`: a conditional UPDATE on the loaded image_hash, and the Things of the run in the same transaction) and Classify Media (`_write_category_flags`, UPDATEs that skip `category_source="user"`) have the same shape.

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
