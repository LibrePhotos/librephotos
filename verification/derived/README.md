# derived

TLA+ models of data the backend derives from a photo and keeps beside it: the thumbnails a rotation makes again, the text and search embedding the ML jobs store, the per-user similarity index and the download archives. The transcode cache and the editor's thumbnails against the HTTP cache are modelled in `caches/`.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at cd32965f8 with the fix for findings 1, 3, 5 and 6.

## RotateRegen

Promise: two rotations of one photo at once keep both turns; folding the rotation into the file's own EXIF Orientation (media-file write-back) never changes what is shown; once everything is done the thumbnails show the photo as it is shown; and the public `?v=` of the grid moves only with new thumbnail bytes, so what a browser keeps for a year under the current `?v=` is what is on disk. The web lightbox sends one POST per click without waiting, each request in its own thread or web process. A Write Metadata job or a queued retry folds a photo outside any rotation (process 3), a rescan rebuild, probe repair or editor save rebuilds its thumbnails (process 4), and the repair task renders what a failed or killed render left stale (process 5). Quarter turns 0..3 stand for the orientations; the photo is shown at file orientation + `local_orientation`.

| Action | Backend |
|---|---|
| `Load` | `api/views/photos.py` `_get_rotatable_photo` |
| `Turn` | `apps/backend/api/metadata/photo_writer.py` `_turn`: one short `transaction.atomic()`, PhotoEdit row (gives way to `rotate_edit` when the edit is shown), Photo row, compose on the `local_orientation` read under the lock, then `render.request_thumbnails`: `Thumbnail.render_version + 1` and a `repair_thumbnails` task for it, queued in the same transaction |
| `FoldWrite` | `write_rotation` -> `_fold_rotation_into_file`, under the per-photo file claim: reads `local_orientation` again and writes the file |
| `FoldReset` | `_adopt_written_orientation`: one short transaction (Photo, then Thumbnail): `local_orientation` := what is left on top of the fold (`render.local_orientation_after`), and a render request; the fold then renders while it holds the claim |
| `SkipFold` | the claim is busy: the fold is queued (process 3) |
| `RegenStart` | `api/thumbnails/render.py` `regenerate_thumbnails` -> `want_thumbnails`: a render request under the Photo row lock (RescanStaged); before 1.8.0 it wrote the files in place (`RegenWrite`) and then bumped the revision (`RegenBump`) |
| `RepairStart` | `repair_thumbnails(photo_id, version)`: nothing when `rendered_version >= version`, else a render for the row as it is now |
| `Render` | `stage_static_thumbnails`: renders to `thumbnails_staged/` outside any transaction |
| `RenderFail` | the render raises or the worker dies after the turn committed: nothing is published (the rotate view still answers 200) |
| `Publish` | `publish_static_thumbnails`: Photo, then Thumbnail row locked; only while `render_version` is the one rendered for, replace both files (all or nothing), set `rendered_version` and move the public `revision`; else drop them |

A render whose publish is dropped needs no retry: whatever moved `render_version` renders after itself, and its repair task renders if that render fails.

Constants: `Turn1`, `Turn2`; `Fold`, `LibraryFold`, `Rescan` (which processes run); `CanFail` (renders may fail); `LockedCompose`, `FoldRereads`, `FoldRenders`, `Fenced`, `RescanStaged`, `Repair` (the code since 1.8.0, all TRUE); `FenceOnOrient` (fence on `local_orientation`), `TurnBumpsPublic` (move `?v=` with the turn). Invariants: `NoLostTurn`, `ShownTurn`, `ThumbnailsMatch`, `VersionMatchesBytes`; a mutation config checks the one it breaks.

| Config | Runs | Changed constants | Kind | Expected | Finding |
|---|---|---|---|---|---|
| RotateRegen | two turns of 1 | | current code | ok | #1 (fixed) |
| RotateRegenOpposite | turns 1 and 3 | | current code | ok | |
| RotateRegenFold | turns, folds, a library fold | | current code | ok | |
| RotateRegenFoldOpposite | turns 1 and 3, folds, a library fold | | current code | ok | |
| RotateRegenLibraryFold | turns, a library fold | | current code | ok | |
| RotateRegenRescan | turns, a rebuild | | current code | ok | |
| RotateRegenRescanFold | turns, folds, a rebuild | | current code | ok | |
| RotateRegenFail | turns, failing renders | | current code | ok | |
| RotateRegenFoldFail | turns, folds, failing renders | | current code | ok | |
| RotateRegenBefore | turns, folds | LockedCompose, FoldRereads, Fenced, Repair FALSE | mutation (the code before 1.8.0) | ShownTurn | |
| RotateRegenUnlocked | turns | LockedCompose FALSE | mutation | NoLostTurn | |
| RotateRegenUnfenced | turns | Fenced FALSE | mutation | ThumbnailsMatch | |
| RotateRegenFenceOnOrient | turns, a library fold | FenceOnOrient TRUE | mutation | ThumbnailsMatch | |
| RotateRegenOldFold | turns, folds | FoldRereads FALSE | mutation | ShownTurn | |
| RotateRegenFoldNoRender | turns, folds, a library fold | FoldRenders, Repair FALSE | mutation | ThumbnailsMatch | |
| RotateRegenRescanInPlace | turns, a rebuild | RescanStaged FALSE | mutation (the rebuild before 1.8.0) | ThumbnailsMatch | |
| RotateRegenRescanInPlaceVersion | turns, a rebuild | RescanStaged FALSE | mutation (the rebuild before 1.8.0) | VersionMatchesBytes | |
| RotateRegenNoRepair | turns, failing renders | Repair FALSE | mutation | ThumbnailsMatch | |
| RotateRegenTurnBumpsPublic | turns | TurnBumpsPublic TRUE | mutation | VersionMatchesBytes | |

- #1 (fixed): two quick rotate clicks lost a turn or left the grid square a turn behind the big thumbnail, with media-file write-back two folds counted one turn twice, and a rebuild that rendered in place could overwrite a rotation that completed meanwhile. Kills are modelled as `RenderFail`; video thumbnails, which no rotation or fold changes, are still rebuilt in place.

## RowLockOrder

Promise: the transactions around a photo's thumbnails cannot deadlock on PostgreSQL. Each takes its rows in its order and holds them until its commit; the order since 1.8.0 is PhotoEdit, then Photo, then Thumbnail everywhere.

| Transaction | Backend | Order since 1.8.0 | Order before |
|---|---|---|---|
| `rekey` | `apps/backend/api/directory_watcher/file_handlers.py` `rekey_replaced_file` (`_lock_photos_for_rekey`, `File.rekey`, the discards, `forget_edit`) | PhotoEdit, Photo, Thumbnail | Photo, Thumbnail, PhotoEdit |
| `turn` | `api/metadata/photo_writer.py` `_turn` | PhotoEdit, Photo, Thumbnail | PhotoEdit, Thumbnail, Photo (first fix) |
| `publish` | `api/thumbnails/render.py` `publish_static_thumbnails`, `want_thumbnails` | Photo, Thumbnail | Thumbnail, Photo (first fix) |
| `fold` | `api/metadata/photo_writer.py` `_adopt_written_orientation` | Photo, Thumbnail | Thumbnail, Photo (first fix) |
| `editor` | `api/editing/renditions.py` `_store` | PhotoEdit, Photo, Thumbnail | PhotoEdit, Thumbnail, Photo |
| `purge` | `api/photos/retention.py` `cleanup_deleted_photos` (`_delete_locked`) | Photo, Thumbnail | Thumbnail, Photo (the cascade) |

| Config | Transactions | NewOrder | Kind | Expected |
|---|---|---|---|---|
| RowLockOrder | all six | TRUE | current code | ok |
| RowLockOrderBefore | all six | FALSE | mutation | deadlock |
| RowLockOrderBeforeRekeyTurn | rekey, turn | FALSE | mutation (first fix) | deadlock |
| RowLockOrderBeforeEditorRekey | editor, rekey | FALSE | mutation (the code before 1.8.0) | deadlock |

## StaleEnrichment

Promise: once the scan has caught up and no task runs, the stored OCR text is the current picture's or there is none (so the next OCR run reads it), and a category the user set stays as they set it. One photo, OCR tasks `Tasks`, a file replaced up to `MaxReplace` times.

| Action | Backend |
|---|---|
| `Load` | `apps/backend/api/directory_watcher/processing_jobs.py` `_photo_for_task`: image_hash, category_source, is_document |
| `Read` | `_run_ocr_for_photo`: the OCR sidecar reads the file as it is now |
| `Write` | `_run_ocr_for_photo`: in `transaction.atomic()`, `still_the_loaded_picture` (`api/photos/loaded_picture.py`: `select_for_update` on the Photo row with the loaded image_hash), `PhotoOcr.objects.update_or_create`, then `_derive_is_document` (an UPDATE that skips `category_source="user"`) |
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

## GeneratedCaptions

Promise: the generated caption, the things with their albums, and the search embedding stored with them describe the photo's current picture or are absent (`DescribesThePicture`), the albums are the things of `captions_json` (`AlbumsAreTheThings`), the user's caption stays (`UserCaptionKept`), and a photo ends up described (`EventuallyDescribed`). A caption job, Find things, an upload's follow-ups and **Generate caption** in the lightbox work on one photo from different processes while a scan re-keys it.

| Action | Backend |
|---|---|
| `Load`, `Read` | `apps/backend/api/classification/captioning.py` `caption_photo`, `api/search/semantic.py` `generate_photo_tags`: the photo, its big thumbnail, the sidecar's answer |
| `Store` | one transaction: `api/photos/loaded_picture.py` `still_the_loaded_picture` locks the Photo row (`FOR NO KEY UPDATE`) and compares the loaded `image_hash`; then `store_generated_caption`, or `store_search_embedding` and `store_tags` |
| `StoreCaptions`, `StoreAlbums` | before 1.8.0: `set_captions` and `set_photo_album_things` in transactions of their own, without the comparison |
| `Rekey`, `Render` | `api/directory_watcher/file_handlers.py` on a new picture: `discard_generated_content` and the new `image_hash` in one transaction that holds the Photo row, then the new thumbnails |
| `UserCaption` | `PhotoCaption.apply_user_caption` -> `set_captions`, which merges under the `captions_json` row lock (`metadata/RowLostUpdate`) |
| `Requeue` | `needs_things`, `needs_caption` |

| Config | Tasks | MaxPic | Guard | Atomic | Kind | Expected |
|---|---|---|---|---|---|---|
| GeneratedCaptions | 2 | 1 | TRUE | TRUE | current code | ok |
| GeneratedCaptionsThreeTasks | 3 | 2 | TRUE | TRUE | current code, larger bounds | ok |
| GeneratedCaptionsUnguarded | 1 | 1 | FALSE | FALSE | mutation (the code before 1.8.0) | DescribesThePicture |
| GeneratedCaptionsTwoTransactions | 2 | 0 | TRUE | FALSE | mutation (the code before 1.8.0) | AlbumsAreTheThings |

- Reproduced in `api/tests/scanning/test_stale_enrichment.py`, and on two PostgreSQL connections in `test_stale_enrichment_postgres.py`. The row order is Photo, then PhotoCaption, then PhotoSearch and the AlbumThing rows, as in the re-key and the embedding job; a user's caption edit takes no Photo row before the caption commits.
- The Thumbnail row names no file between a re-key to a new picture and its render: `_discard_derived_content` empties the names in the same transaction, so a job that loads the new `image_hash` cannot read the old thumbnail in the moment before it is deleted (`ThumbnailBetweenRekeyAndRenderTest` in `api/tests/scanning/test_replaced_file_generated_content.py`).

## ThingLocks

Promise: the writers of things albums that share photos of one user cannot deadlock on PostgreSQL (`EveryoneCommits`). Find things, an upload's follow-ups and the embedding job store the things of one photo, scans re-key others to a new picture, and the job that trashes photos outside the library recounts the albums.

| Transaction | Backend | Locks |
|---|---|---|
| `things1`, `things2` | `apps/backend/api/search/semantic.py` `generate_photo_tags`, `api/search/embedding_jobs.py` `_store_results` | the photo `FOR NO KEY UPDATE`, then the album rows |
| `rekey1`, `rekey2` | `api/directory_watcher/file_handlers.py` -> `discard_generated_content` | the photo `FOR UPDATE`, then the album rows |
| `trash1` | `api/photos/outside_library.py` `_trash` | the photos (`TrashMode`), then the album rows |
| covers | `api/models/album_thing.py` `_fill_covers` | the other photo and the album `FOR KEY SHARE` (foreign key checks of the insert) |

`set_photo_album_things` takes the album rows in primary key order (`_lock_albums`, in every `refresh_album_thing_photo_counts`), and gives an album its covers after the commit (`CoversAfter`). A process that dies before that leaves the album with fewer covers until its next change.

| Config | Txns | CoversAfter | Sorted | TrashMode | Kind | Expected |
|---|---|---|---|---|---|---|
| ThingLocks | all five | TRUE | TRUE | N | current code | ok |
| ThingLocksTrashFull | things2, rekey2, trash1 | TRUE | TRUE | U | current code, the trash job with a full lock | ok |
| ThingLocksCoversInside | things2, rekey1 | FALSE | TRUE | | mutation (first fix) | deadlock |
| ThingLocksTwoRekeys | rekey1, rekey2 | FALSE | TRUE | | mutation (the code before 1.8.0) | deadlock |
| ThingLocksTrashCoversInside | things2, trash1 | FALSE | TRUE | U | mutation | deadlock |
| ThingLocksUnsorted | things1, things2 | TRUE | FALSE | | mutation | deadlock |

- Both deadlocks with a re-key were reproduced on PostgreSQL with the first fix, and the one between two re-keys is in the code before 1.8.0 too: `SharedAlbumPostgresTest` in `api/tests/scanning/test_stale_enrichment_postgres.py`.

## OcrModelSwitch

Promise: the text of a photo is filed under the model that read it (`LabelIsTheReader`); once another model is selected, an answer of the old one neither replaces the new one's text nor is stored after OCR was turned off (`ActiveTextKept`); and while a model is selected the photo ends up read by it (`EventuallyActive`).

| Action | Backend |
|---|---|
| `Start`, `Answer` | `apps/backend/api/directory_watcher/processing_jobs.py` `_run_ocr_for_photo`: `active_ocr_model()`, then requests that name it (`RequestNamesModel`), as many as the page has parts (`Parts`, `Asks`: `_read_text` sends back the `resume` of an unfinished answer); `service/ocr/main.py` loads that model, `service/ocr/ppocr/recognize.py` stops after `READ_SECONDS` and at least one batch |
| `StoreCheck`, `StoreCommit` | one transaction that holds the Photo row: the setting is read again (`ActiveCheck`), then `PhotoOcr.update_or_create` |
| `Switch` | the admin saves another **Text recognition (OCR) model** |
| `Requeue` | `needs_ocr`: no text filed under the selected model, and fewer than `OCR_MAX_FAILURES` failed calls |

| Config | MaxSwitch | RequestNamesModel | ActiveCheck | Asks | Kind | Expected |
|---|---|---|---|---|---|---|
| OcrModelSwitch | 1 | TRUE | TRUE | resume | current code | ok |
| OcrModelSwitchTwice | 3 | TRUE | TRUE | resume | current code, without ActiveTextKept | ok |
| OcrModelSwitchUnnamed | 1 | FALSE | TRUE | resume | mutation (the code before 1.8.0) | LabelIsTheReader |
| OcrModelSwitchLate | 1 | TRUE | FALSE | resume | mutation (the code before 1.8.0) | ActiveTextKept |
| OcrModelSwitchMixed | 2 | TRUE | TRUE | active | mutation | LabelIsTheReader |
| OcrModelSwitchOneRequest | 1 | TRUE | TRUE | once | mutation | EventuallyActive |

- `OcrModelSwitchUnnamed` needs no race: the service always loaded PP-OCRv6 Small, whatever the admin picked. With the small model on disk its text was filed under the picked one; without it every photo failed, and after three tries was given up.
- A picked model that is not on disk fails the job at once (`ocr_model_exists` in `generate_ocr`), so no photo is asked for and none uses up an attempt. A model deleted while a job runs is answered 424 by the service, which does not count either.
- A page of two parts in one request times out three times and is then given up (`OcrModelSwitchOneRequest`): 32 lines across the whole page took Medium 30 to 60 s on a desktop, so a slow server passed the 180 s of `http_timeouts.OCR`. In parts every request is short, which also keeps the watchdog's patient probe from taking a long page for a hung service. A request that times out all the same (a service that hangs) still uses up an attempt.
- The caller names the model of its first request in every other one. With the model that is selected at that moment a page could be read by two, and a switch back in time would store it (`OcrModelSwitchMixed`).
- With two switches inside one store (picked back and away again between the check and the commit, milliseconds) the older model's text can replace the new one's; the next run reads the photo again (`OcrModelSwitchTwice`).

## EmbeddingConversion

Promise: after the first rebuild of a conversion to another search model, the similarity index holds vectors of the current model only (`NoMixedVectors`); an embedding of the current model is never lost to the conversion (`NewEmbeddingKept`); the conversion ends with no earlier embedding left (`ConversionEnds`), and what it converted is in the index (`ConvertedIsIndexed`). The embedding job converts, Find things stores embeddings of the new model meanwhile, and a thumbnail may be unreadable.

| Action | Backend |
|---|---|
| `Batch`, `Convert` | `apps/backend/api/search/embedding_jobs.py` `_embed_batches`, `_store_embedding`: the vector and its model in one UPDATE |
| `Unreadable` | `_drop_earlier_embeddings`: the UPDATE's own WHERE leaves out the current model |
| `Tag` | `api/search/semantic.py` `generate_photo_tags` -> `store_search_embedding` |
| `Begin`, `Page`, `Finish` | `api/search/similarity.py` `build_image_similarity_index`: `_indexed_photos` takes the current model's embeddings only; before the first batch (`converting`) and after the last |

| Config | CanFail | DropChecksModel | OnlyCurrent | Kind | Expected |
|---|---|---|---|---|---|
| EmbeddingConversion | TRUE | TRUE | TRUE | current code | ok |
| EmbeddingConversionMixed | FALSE | TRUE | FALSE | mutation | NoMixedVectors |
| EmbeddingConversionDropAll | TRUE | FALSE | TRUE | mutation | NewEmbeddingKept |

- No finding: this part was sound. The rebuilds of two jobs against each other are `SimilarityRebuild`. Not modelled: a worker of a release before the conversion that still runs during a rolling deploy and writes a vector without naming its model.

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
