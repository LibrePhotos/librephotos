# derived

TLA+ models of data the backend derives from a photo and keeps beside it: the thumbnails a rotation makes again, the text and search embedding the ML jobs store, the per-user similarity index, the download archives with what a download tells the user, the upgrade jobs over all thumbnails and the tag embeddings the tags service keeps on disk. The transcode cache and the editor's thumbnails against the HTTP cache are modelled in `caches/`.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 2b0bc57f1 with the staged video rebuilds and the re-key of every photo of a file; ThumbnailCleanup and TagCache at 4e8b6ee96 with their fixes applied.

VideoRebuild was compared again when the video still started to seek before opening the input (`create_thumbnail_for_video`, 1.8.0): only ffmpeg's argument order changed, inside `RenderBig`, which still renders to `thumbnails_staged/` and publishes as before, so no step of the model changed.

VideoRebuild was compared again when a render that writes no frame, or reads a file without a video stream, became an `UnreadableVideoError` (logged as a warning) instead of a plain `VideoThumbnailError` (1.8.0): it is a subclass, every `except` that caught the failure still catches it, and `RenderBig` and `RenderClip` fail as before without publishing, so no step of the model changed.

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
| `Render` | `stage_thumbnails`: renders to `thumbnails_staged/` outside any transaction |
| `RenderFail` | the render raises or the worker dies after the turn committed: nothing is published (the rotate view still answers 200) |
| `Publish` | `publish_thumbnails`: Photo, then Thumbnail row locked; only while `render_version` is the one rendered for, replace both files (all or nothing), set `rendered_version` and move the public `revision`; else drop them |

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

- #1 (fixed): two quick rotate clicks lost a turn or left the grid square a turn behind the big thumbnail, with media-file write-back two folds counted one turn twice, and a rebuild that rendered in place could overwrite a rotation that completed meanwhile. Kills are modelled as `RenderFail`; video thumbnails, which no rotation or fold changes, go the same way (`VideoRebuild`).

## RotateRepeat

Promise: one turn the user asked for turns the photo at most once (`TurnedOnce`), whatever reaches
`POST /api/photosedit/rotate/` for it: the request, the same request sent again after its answer was lost, and a turn
from another device that loaded the photo at the same moment. Each names the turn it starts from (`from_turn_state`).

| Action | Backend |
|---|---|
| `Receive(r)` | `RotatePhotoView.post` -> `rotate_photo`: `_turn` compares `from_turn_state` with `turn_state` (`api/photos/turn_state.py`: `Thumbnail.render_version`, read under the PhotoEdit, Photo and Thumbnail row locks) before it composes, `rotate_edit` with the edit's version before it saves on that version; otherwise 409 `turn_moved_on` and nothing is turned |
| `FoldIntoFile` | `_adopt_written_orientation`: the turn moves into the file, `local_orientation` goes back to 1, and a render is requested (`render_version + 1`) |

| Config | Guard | Fold | Kind | Expected |
|---|---|---|---|---|
| RotateRepeat | "state" | TRUE | current code | ok |
| RotateRepeatNoGuard | "none" | TRUE | mutation (the code before 1.8.0) | TurnedOnce |
| RotateRepeatOrientation | "orientation" | TRUE | mutation | TurnedOnce |

`RotateRepeatOrientation` is why the request does not name `local_orientation`: once media-file write-back has folded
the turn into the file, `local_orientation` is 1 again and the request sent again matches it. A request without
`from_turn_state` turns whatever the photo shows, as before (#3267).

## RowLockOrder

Promise: the transactions around a photo's thumbnails cannot deadlock on PostgreSQL. Each takes its rows in its order and holds them until its commit; the order since 1.8.0 is PhotoEdit, then Photo, then File, then Thumbnail everywhere.

| Transaction | Backend | Order since 1.8.0 | Order before |
|---|---|---|---|
| `rekey` | `apps/backend/api/directory_watcher/file_handlers.py` `_rekey` (`_lock_holders`, `File.rekey`, the discards, `forget_edit`) | PhotoEdit, Photo, File, Thumbnail | Photo, Thumbnail, PhotoEdit |
| `turn` | `api/metadata/photo_writer.py` `_turn` | PhotoEdit, Photo, Thumbnail | PhotoEdit, Thumbnail, Photo (first fix) |
| `publish` | `api/thumbnails/render.py` `publish_thumbnails`, `want_thumbnails` | Photo, Thumbnail | Thumbnail, Photo (first fix) |
| `fold` | `api/metadata/photo_writer.py` `_adopt_written_orientation` | Photo, Thumbnail | Thumbnail, Photo (first fix) |
| `editor` | `api/editing/renditions.py` `_store` | PhotoEdit, Photo, Thumbnail | PhotoEdit, Thumbnail, Photo |
| `purge` | `api/photos/retention.py` `cleanup_deleted_photos` (`_delete_locked`), `api/albums/auto_albums.py` `_lock_still_missing` | PhotoEdit, Photo, Thumbnail (`api/photos/row_locks.py`) | Thumbnail, Photo (the cascade); Photo, PhotoEdit, Thumbnail (first fix) |
| `group` | `api/directory_watcher/file_handlers.py` `_photo_for_group` | Photo, File | |
| `remove` | `api/photos/files.py` `remove_photo` | Photo, File | |
| `move` | `api/photos/files.py` `_carry_out`, `api/photos/move_sweep.py` `_record`: `Journal.end` releases the file claim on the Photo row, then `record_new_paths` (`lock_photos`, then the File rows) | Photo, File | Photo, File through `Journal.end`; File, Photo for `record_new_paths` by itself |
| `trash` | `api/photos/outside_library.py` `_trash_still_outside` | Photo | Photo |

| Config | Transactions | NewOrder | Kind | Expected |
|---|---|---|---|---|
| RowLockOrder | all ten | TRUE | current code | ok |
| RowLockOrderBefore | the first six | FALSE | mutation | deadlock |
| RowLockOrderBeforeRekeyTurn | rekey, turn | FALSE | mutation (first fix) | deadlock |
| RowLockOrderBeforeEditorRekey | editor, rekey | FALSE | mutation (the code before 1.8.0) | deadlock |
| RowLockOrderPurgePhotoFirst | purge, turn | TRUE, `PurgeEditFirst = FALSE` | mutation (first fix) | deadlock |
| RowLockOrderMoveFileFirst | move, rekey | TRUE, `MovePhotoFirst = FALSE` | mutation | deadlock |

## VideoRebuild

Promise: once nothing runs, a video's still and clip both show the video that is in the file (`ThumbnailsMatch`, `Converges`), and it has a thumbnail at every moment of a rebuild (`AlwaysShown`). A rescan and a Probe Videos job rebuild at any time, a scan that finds other bytes re-keys the file and rebuilds, another program replaces the file, a move renames it, and a worker is killed.

| Action | Backend |
|---|---|
| `Start` | `apps/backend/api/thumbnails/render.py` `regenerate_thumbnails` -> `want_thumbnails`: under the Photo row lock a render request, and the hash, main file and type the photo has now; before 1.8.0 `_regenerate_in_place` renamed the thumbnails aside or deleted them |
| `RenderBig`, `RenderClip` | `stage_thumbnails` -> `_render_video`: ffmpeg writes to `thumbnails_staged/`; a file no longer at that path fails the rebuild |
| `WriteInPlace` | before 1.8.0: ffmpeg writes the thumbnail itself |
| `Publish` | `publish_thumbnails`: as for images (RotateRegen) |
| `Replace`, `Rekey` | another program; `api/directory_watcher/file_handlers.py` `_rekey_holders`, which requests a render in its transaction (`RekeyRequests`) |
| `MoveDisk`, `MoveRow` | `api/photos/files.py` `_carry_out`: the rename, then `File.path` |
| `StartRepair` | `repair_thumbnails`, which probes the video again and renders it |
| `Kill` | a killed worker; a killed repair task is delivered again |

| Config | Rebuilds | Changed constants | Kind | Expected |
|---|---|---|---|---|
| VideoRebuild | rescan, re-key | one replace, a move, a kill | current code | ok |
| VideoRebuildTwoRebuilds | rescan, probe, re-key | one replace, a kill | current code | ok |
| VideoRebuildReplaceTwice | rescan, re-key | two replaces, a kill | current code | ok |
| VideoRebuildInPlace | rescan, re-key | Staged FALSE | mutation (the code before 1.8.0) | ThumbnailsMatch |
| VideoRebuildInPlaceMove | rescan, probe | Staged FALSE, a move | mutation (the code before 1.8.0) | ThumbnailsMatch |
| VideoRebuildInPlaceShown | rescan | Staged FALSE | mutation (the code before 1.8.0) | AlwaysShown |
| VideoRebuildNoRepair | rescan, re-key | Repair FALSE | mutation | ThumbnailsMatch |
| VideoRebuildRekeyNoRequest | rescan, re-key | RekeyRequests FALSE | mutation (the code before 1.8.0) | ThumbnailsMatch |

- Each was reproduced against the code in `api/tests/media_serving/test_video_rebuild_races.py`. The repair task starts two minutes after its request and is taken not to overlap a move: a repair that itself fails is not tried again until the next rebuild.

## RekeyHolders

Promise: every photo that shows a file follows it. Once a scan has caught up with a replaced picture, each photo of the file shows it (`ShowsThePicture`, `EveryPhotoFollows`) and, after one replaced picture, its `image_hash` names it (`NamedAfterThePicture`). A photo loses its faces, things, text and edit only to a picture that really changed (`NothingLostToMetadata`). One file that two users index: other programs replace the picture or rewrite the metadata, and user B's scan attaches its photo while user A's scan re-keys. Photo C had another main file, which is gone; this file stands in for it while the thumbnails and the perceptual hash still come from the one that is gone. Photo D was named after this file (a RAW) and is shown from its main file, another one.

| Action | Backend |
|---|---|
| `Look` | `apps/backend/api/directory_watcher/file_handlers.py` `rekey_replaced_file`: the changed hash, then `_picture_verdict` against a photo shown from the file; `uncomparable` when there is none |
| `Commit` | `_rekey`: `_lock_holders` takes the PhotoEdit, Photo and File rows and looks the photos up again (`LookUnderLock`); one that is not locked starts the transaction over |
| `ShownFrom` | `_shown_from`: `Thumbnail.rendered_from` names the file, or it is empty (rendered before 1.8.0), the photo is keyed on the file and has it as main file (`Source = "rendered"`) |
| `Commit`, the others | `_shown_from_nothing_else`: the file is the main file, and the one the thumbnails come from is not a file of the photo any more. Rendered again whatever the verdict, nothing else touched |
| `Attach`, `RenderB` | `group_files_into_photo` (the File row lock) and `_process_photo` of the other user's scan |

`rendered_from` is set by a publish that renders all of a photo's thumbnails, not by one that shows an edit: the perceptual hash then still comes from the render before it. A re-key moves it on with the File row.

| Config | LookUnderLock | Source | Start | Second user | Thumbnails from | MaxPic, MaxMeta | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| RekeyHolders | TRUE | rendered | A | yes | 1.8.0 | 2, 1 | current code | ok |
| RekeyHoldersNamed | TRUE | rendered | A | yes | 1.8.0 | 1, 1 | current code | ok |
| RekeyHoldersStandIn | TRUE | rendered | C | no | 1.8.0 | 2, 1 | current code | ok |
| RekeyHoldersStandInShared | TRUE | rendered | C | yes | 1.8.0 | 1, 0 | current code | ok |
| RekeyHoldersStandInOlderRelease | TRUE | rendered | C | no | before | 2, 1 | current code | ok |
| RekeyHoldersOlderRelease | TRUE | rendered | A, after a metadata write | yes | before | 1, 1 | current code | ok |
| RekeyHoldersOtherMainFile | TRUE | rendered | D | yes | before | 1, 1 | current code | ok |
| RekeyHoldersNamedAfter | TRUE | named | D | yes | before | 1, 1 | mutation (the code before 1.8.0) | NothingLostToMetadata |
| RekeyHoldersKeyOnly | TRUE | key | A | yes | 1.8.0 | 2, 1 | mutation (the code before 1.8.0) | ShowsThePicture |
| RekeyHoldersByMainFile | TRUE | main | C | no | 1.8.0 | 1, 1 | mutation (an earlier version of the fix) | NothingLostToMetadata |
| RekeyHoldersLookedUpBefore | FALSE | rendered | A | yes | 1.8.0 | 1, 1 | mutation (the code before 1.8.0) | NamedAfterThePicture |

- `RekeyHoldersKeyOnly` needs no race: one metadata write from outside (a rating, a keyword) moved the File row on and left the photo's `image_hash`, and from then on no replaced picture reached the photo. `RekeyHoldersLookedUpBefore` leaves a photo under the old picture's hash, so the old picture added again would join it. All are reproduced in `api/tests/scanning/test_rekey_thumbnails.py`.
- A photo of an older release whose file had a metadata write before the update is rendered again for the next replaced picture and keeps its faces and the rest, since nothing says what its thumbnails were made from. If an exact copy of its first picture also joined it as a second file, it is still left alone, as before, until its thumbnails are made again (**Rescan selected photos**).
- `RekeyHoldersNamedAfter`: a photo of an older release named after its RAW and shown from its JPEG was compared with the RAW, and a rating written into the RAW cost it its faces. Reproduced in `test_rekey_thumbnails.py` too.
- `NamedAfterThePicture` holds for one replace per re-key. With two, the second can land between the comparison and the render: the thumbnails show the newest picture, the next scan finds it unchanged and the `image_hash` keeps naming the one in between, as after any metadata write.
- The verdict comes from one photo and goes to every photo shown from the file. With a stand-in photo, a second user's photo and a replaced picture in the milliseconds between the comparison and the commit, the stand-in is rendered from the new picture, answers "same" for the next comparison, and the second user's photo keeps the old one until the next change. Not fixed: `RekeyHoldersStandInShared` leaves the metadata write out, and the second user's own photo answers for a file in their own scan.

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

Promise: the text of a photo is filed under the model that read it (`LabelIsTheReader`); once another model is selected, an answer of the old one neither replaces the new one's text nor is stored after OCR was turned off (`ActiveTextKept`); and while a model is selected the photo ends up read by it (`EventuallyActive`). The text of a page comes from one picture (`OnePicture`), and reading one ends even when its file keeps changing (`PageEnds`).

| Action | Backend |
|---|---|
| `Start`, `Answer` | `apps/backend/api/directory_watcher/processing_jobs.py` `_run_ocr_for_photo`: `active_ocr_model()`, then requests that name it (`RequestNamesModel`), as many as the page has parts (`Parts`, `Asks`: `_read_text` sends back the `resume` of an unfinished answer); `service/ocr/main.py` loads that model, `service/ocr/ppocr/recognize.py` stops after `READ_SECONDS` and at least one batch |
| `StoreCheck`, `StoreCommit` | one transaction that holds the Photo row: the setting is read again (`ActiveCheck`), then `PhotoOcr.update_or_create` |
| `Turn` | the file is written while the photo keeps its `image_hash`: a rotation, a metadata write. `Unfinished.picture` (`service/ocr/ppocr/engine.py`) carries the size and the modification time of the file; another one starts the page over, `MAX_RESTARTS` times (`Changes`) |
| `Switch` | the admin saves another **Text recognition (OCR) model** |
| `Requeue` | `needs_ocr`: no text filed under the selected model, and fewer than `OCR_MAX_FAILURES` failed calls |

| Config | MaxSwitch | RequestNamesModel | ActiveCheck | Asks | Changes | Kind | Expected |
|---|---|---|---|---|---|---|---|
| OcrModelSwitch | 1 | TRUE | TRUE | resume | none | current code | ok |
| OcrModelSwitchTwice | 3 | TRUE | TRUE | resume | none | current code, without ActiveTextKept | ok |
| OcrModelSwitchUnnamed | 1 | FALSE | TRUE | resume | none | mutation (the code before 1.8.0) | LabelIsTheReader |
| OcrModelSwitchLate | 1 | TRUE | FALSE | resume | none | mutation (the code before 1.8.0) | ActiveTextKept |
| OcrModelSwitchMixed | 2 | TRUE | TRUE | active | none | mutation | LabelIsTheReader |
| OcrModelSwitchOneRequest | 1 | TRUE | TRUE | once | none | mutation | EventuallyActive |
| OcrModelSwitchTurned | 1 | TRUE | TRUE | resume | checked | current code | ok |
| OcrModelSwitchReadOn | 1 | TRUE | TRUE | resume | ignored | mutation | OnePicture |
| OcrModelSwitchForever | 1 | TRUE | TRUE | resume | forever | mutation | PageEnds |

- `OcrModelSwitchUnnamed` needs no race: the service always loaded PP-OCRv6 Small, whatever the admin picked. With the small model on disk its text was filed under the picked one; without it every photo failed, and after three tries was given up.
- A picked model that is not on disk fails the job at once (`ocr_model_exists` in `generate_ocr`), so no photo is asked for and none uses up an attempt. A model deleted while a job runs is answered 424 by the service, which does not count either.
- A page of two parts in one request times out three times and is then given up (`OcrModelSwitchOneRequest`): 32 lines across the whole page took Medium 30 to 60 s on a desktop, so a slow server passed the 180 s of `http_timeouts.OCR`. In parts every request is short, which also keeps the watchdog's patient probe from taking a long page for a hung service. A request that times out all the same (a service that hangs) still uses up an attempt.
- The caller names the model of its first request in every other one. With the model that is selected at that moment a page could be read by two, and a switch back in time would store it (`OcrModelSwitchMixed`).
- The places of the lines that are left belong to the picture the first part was read from. After a rotation that leaves the `image_hash` alone, the guard on the loaded picture does not notice, and the rest was cut from the wrong places (`OcrModelSwitchReadOn`); with the real models a page shifted between two parts lost its first lines. The file is asked for its time before it is opened for the first part and after it is opened for the others, so a write at any moment in between is noticed by the next request. A page that changed four times is answered 409, which uses up an attempt. Tests: `api/tests/ocr/test_ppocr_engine_predict.py`.
- A cancelled job stops between two parts (`_read_text`) and stores nothing; not modelled, the next run reads the photo.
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

## DownloadOutcome

Promise: a download is called complete only when the user has every file of the selection. An archive with some of the files says how many of how many it has, and a download that found no file says so and leaves no archive. It is called failed only when a copy broke off. `here` are the files that are where they were recorded: a drive can be unplugged or plugged in again at any step.

| Action | Code |
|---|---|
| `Ask` | `apps/backend/api/views/zip_downloads.py` `ZipListPhotosView_V2.post`: with `allow_single_file`, one photo whose only file is there (`only_file`) is answered as `file`, without a job; everything else starts `zip_photos_task` |
| `FetchFile` | `apps/frontend/src/api_client/media/savePhotoFile.ts` `savePhotoFile`: fetches `/media/photos/<hash>?original=1` (a video: asks for its headers first); an error answer starts the download once again without `allow_single_file` (`useDownloadPhotosMutation.ts`), so the job decides whether the file is gone. `served` can be false for a file that is there: the proxy may not read it. The Download of the open photo and of the photo page has no archive to fall back on and tells the answer directly, a 404 as "not found" |
| `Pack` | `apps/backend/api/photos/zip_downloads.py` `_add_photo_files_to_zip`: a file that is there goes in, another one into `ArchiveContents.missing_paths` |
| `BreakOff` | the drive goes while its file is copied: the job fails with the error, the partial archive is removed |
| `Finish` | `zip_photos_task`: no file at all is `lrj.fail` with `reason: files_not_found` in one transaction, else `lrj.complete(result=contents.report())`, one UPDATE for the end and the counts |
| `Poll` | `useDownloadPhotosMutation.ts` `downloadArchive`: the counts come with the SUCCESS that starts the fetch of the archive |

Constants: `ReportMissing` (the job stores the counts), `FailEmpty` (a job without a file fails), `CountsWithStatus` (FALSE: the counts are stored after the end of the job), `ReasonWithStatus` (FALSE: the reason is stored after the job ended as failed), `ReadsAnswer` (FALSE: a plain download link, which saves whatever the server answers), `FallsBack` (FALSE: an error answer for the single file ends the download).

| Config | NumFiles | ReportMissing | FailEmpty | CountsWithStatus | ReasonWithStatus | ReadsAnswer | FallsBack | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|
| DownloadOutcome | 3 | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| DownloadOutcomeOneFile | 1 | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| DownloadOutcomeBefore | 3 | FALSE | FALSE | TRUE | TRUE | TRUE | TRUE | mutation (the code before 1.8.0) | CompleteMeansAll |
| DownloadOutcomeEmptyArchive | 1 | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | mutation | PartialSaysHowMany |
| DownloadOutcomeCountsLater | 3 | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | mutation | CompleteMeansAll |
| DownloadOutcomePlainLink | 1 | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | mutation (the photo page's Download before 1.8.0) | CompleteMeansAll |
| DownloadOutcomeReasonLater | 3 | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | mutation | FailedMeansBrokenOff |
| DownloadOutcomeNoFallback | 1 | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | mutation | FailedMeansBrokenOff |

Up to 1.7.0 a file that was not there was left out of the archive, the job succeeded and the web app said "Download completed", also for an archive without any file. `DownloadOutcome` was confirmed against the code of the change that added it (2f7c862e4 plus the counts).

## ThumbnailCleanup

Promises: a thumbnail is the newest picture published (`NewestPictureStays`), and its blurred placeholder is of that picture (`PlaceholderIsThePictures`), while two upgrade jobs go over the thumbnails of the whole library.

| Action | Backend |
|---|---|
| `Lock`, `Replace`, `Commit` | `publish_thumbnails` in `apps/backend/api/thumbnails/render.py`, for a turn, an edit or a repair |
| `Read` | `strip_webp_metadata` and `_strip_mp4_batch` in `apps/backend/api/thumbnails/metadata.py`: the file is read, a clean copy written next to it |
| `Look`, `PutBack` | `_replace_if_unchanged`: the photo's row is locked, `_still_as_read` compares inode, size and modification time, and `os.replace` moves the copy over the file |
| `Sample`, `Store` | `make_thumbhashes` in `apps/backend/api/thumbnails/placeholders.py`; `thumbnails_without_thumbhash().bulk_update` stores only where there is none |

| Config | Locked | Compared | OnlyMissing | Kind | Expected |
|---|---|---|---|---|---|
| ThumbnailCleanup | TRUE | TRUE | TRUE | current code | ok |
| ThumbnailCleanupBlind | FALSE | FALSE | TRUE | mutation (the code before 1.8.0) | NewestPictureStays |
| ThumbnailCleanupUnlocked | FALSE | TRUE | TRUE | mutation | NewestPictureStays |
| ThumbnailCleanupLockOnly | TRUE | FALSE | TRUE | mutation | NewestPictureStays |
| ThumbnailCleanupOverwrites | TRUE | TRUE | FALSE | mutation (the code before 1.8.0) | PlaceholderIsThePictures |

- Fixed in 1.8.0: a photo turned or edited while the upgrade removed the metadata of its thumbnail could keep the thumbnail from before the change, and a new thumbnail could keep the placeholder of the old one.
- A video thumbnail that cannot be copied or replaced is reported and left as it is, and the others of its batch go on. The copies of a killed run may still have the metadata: they are in a folder named `strip-metadata-…`, which the next run and the daily cleanup remove once it is 20 minutes old (`remove_abandoned_copies`).
- The file name is the photo's image hash, and a photo whose hash changes while the job has its file open is published under the new name, so the old file is nobody's.

## TagCache

Promise: the tags service only uses embeddings made for its tag list (`EmbeddingsOfItsList`).

| Action | Backend |
|---|---|
| `Edit(l)` | the admin edits `custom_tags.txt` |
| `Start` | `_cached_tag_embeddings` in `apps/backend/service/tags/openclip/openclip.py`: the array counts only with the hash of the list beside it, and one that cannot be read is made again. The hash covers the prompts and their order, not the model: each model has a folder of its own, and other model files put into the same folder keep the old embeddings until `tag_embeddings.npy` is deleted |
| `Forget` | `_forget_cache_hash` |
| `SaveArray`, `SaveHash` | the array, written aside and renamed, then the hash, written directly. A hash cut short fits no list, so the array is made again |
| `Kill` | the service dies, or the watchdog ends it because it does not answer while it builds |

| Config | ForgetFirst | Kind | Expected |
|---|---|---|---|
| TagCache | TRUE | current code | ok |
| TagCacheHashStays | FALSE | mutation (the code before 1.8.0) | EmbeddingsOfItsList |

- Fixed in 1.8.0: after a kill between the two files, and the old tag list put back, the old hash vouched for the new array, and every photo got the tags of another list with as many tags. An array cut short kept the service from tagging until someone deleted it.

## ThumbnailPublishBusy

Promise: a thumbnail another program holds open for a moment (the web server sending it, a virus scanner, the search indexer) delays a publish but does not fail it, the publisher never sleeps while it holds the row locks (on SQLite the write lock every other writer waits for), and a publish that fails leaves all the photo's thumbnails new or all old. On Windows `os.replace` onto or from a file held open without delete sharing fails with WinError 5 or 32 (issue 67 of the error tracker, 1.8.0).

| Action | Backend |
|---|---|
| `Early` | a program has a thumbnail open when the publish starts |
| `Open`, `Close` | another program opens a thumbnail later (`LateOpens` times) and lets it go, after at most `Hold` of the publisher's waits |
| `WaitFree` | `api/thumbnails/render.py` `publish_thumbnails` -> `_wait_until_free`, before `transaction.atomic()`: `_wait_while_held` renames each staged and published file onto itself, which Windows refuses with WinError 32 only while the file is held; a sleep (0.05, 0.1, 0.2, 0.4, 0.8 s) and another try, `Retries` tries after the first; out of tries, `ThumbnailFileBusyError` before anything is replaced |
| `Replace` | `_replace_all` -> `_replace`, inside the transaction: `os.replace` of the next file, tried once; a refusal rolls back (WinError 32 as `ThumbnailFileBusyError`, anything else as it is) |
| `Restore` | `_restore`: the backup of every file already replaced goes back, tried once; a held file ends the publish mixed (`mixed`, logged as an error) |

Constants: `Files` (2: the big thumbnail and the square), `Retries`, `Hold`, `Early`, `LateOpens`, `Probe` (the wait before the transaction), `WaitInLock` (the waits inside it), `Rollback`. Invariants: `TypeOK`, `AllOrNothing`, `NoSleepUnderLock`; properties: `Ends`, `PublishedThroughAShortHold`.

| Config | Changed constants | Kind | Expected |
|---|---|---|---|
| ThumbnailPublishBusy | `Retries` 5, `Hold` 5, `Early`, no later opens | current code | ok |
| ThumbnailPublishBusyLongHolds | `LateOpens` 2 (holds during the publish, and longer than the waits together) | current code, without `PublishedThroughAShortHold` | ok |
| ThumbnailPublishBusyNoRetry | `Probe`, `WaitInLock` FALSE | mutation (the code up to 1.8.0) | liveness |
| ThumbnailPublishBusyWaitInLock | `Probe` FALSE, `WaitInLock` TRUE | mutation (the first version of the fix) | NoSleepUnderLock |
| ThumbnailPublishBusyNoRollback | no early hold, `LateOpens` 1, `Rollback` FALSE | mutation | AllOrNothing |

Left out: the rows `_record_published` writes after the files (see RotateRegen), the time a sleep takes, and which refusal means what: a file opened in the few milliseconds between `_wait_until_free` and the replace fails the publish (a warning for WinError 32; WinError 5, also what a read-only file or a folder without write access gives, is reported), and the next scan renders the photo again.

Last confirmed against the code at the commit that added it (1.9.0). VideoRebuild was compared again when a video whose ffmpeg Windows does not let start became a `VideoToolBlockedError`, logged once as a warning (1.9.0): a subclass of `VideoThumbnailError` raised where the render failed before, so no step changed.

## MovieExport

Promise: an export of a movie is imported into the library at most once, holds the version it was started for, imports nothing once the movie is deleted or the export cancelled, and the state the movie shows is `done` exactly when its video is in the library.

| Action | Backend (`apps/backend/api/movies/`) |
|---|---|
| `Save` | `store.py` `save_movie`: `base_version` checked and bumped under the movie's row lock |
| `Start(j)` | `exports.py` `start_export` / `_queue`: under the row lock no export runs; the snapshot is renamed into `exports/<job id>/`, the job and task are queued, the last export's folder is removed |
| `Claim(j)` | `export_movie`: the movie pointing at the job and its version, else the orphan job is cancelled; `LongRunningJob.claim`, and the folder of a job that has ended is removed |
| `Render(j)` | `_finish`, `_render`: a movie whose `export_photo` is set needs nothing more; else `movie.mp4` is rendered from the snapshot |
| `Import(j)` | `_import`: one transaction holding the movie row, only while the movie exists, points at the job and the job is open; the photo holding the same content is reused |
| `Finish(j)` | `job.complete`, then the folder is removed |
| `Stop(j)` | a cancel seen by the render's check, or any failure: the folder is removed and an open job fails |
| `Kill(j)` | the worker dies; `_settle_job` puts the row back to queued and the task is delivered again |
| `Cancel` | `cancel_running` (`DELETE .../export/`, a movie's deletion): not once the movie has its `export_photo`; a task taken off the queue has its folder removed |
| `JobsCancel(j)` | the job list's cancel, `LongRunningJob.cancel` at any time |
| `Delete` | `store.py` `delete_movie`: cancels, deletes the row and `protected_media/movies/<id>/` |

`Reported` is `export_state`. Constants: `Jobs` (exports in a row), `MaxVersion`, `MaxDeliveries`; `Dedupe`, `Guarded`, `Snapshot`, `PhotoFirst` and `CleanEnded` are TRUE in the code; `JobListCancel` turns on `JobsCancel`, after which a folder can stay until the movie's next export or deletion (`LeftBehindOnlyCurrent`), so `FilesGo` is checked without it.

| Config | Jobs | MaxVersion | MaxDeliveries | Kind | Expected |
|---|---|---|---|---|---|
| MovieExport | {1, 2} | 3 | 2 | current code | ok |
| MovieExportFilesGo | {1, 2} | 3 | 2 | current code, without the job list's cancel | ok |
| MovieExportNoDedupe | {1, 2} | 3 | 2 | mutation: a retried task renders and imports again | OneImportPerExport |
| MovieExportUnguarded | {1, 2} | 3 | 2 | mutation: the import does not check the movie row | NoStrayImport |
| MovieExportLiveDocument | {1, 2} | 3 | 2 | mutation: the task renders the saved document | SnapshotVersion |
| MovieExportJobFirst | {1, 2} | 3 | 2 | mutation: the state reads the job before the photo | ReportedMatchesLibrary |
| MovieExportLeftBehind | {1, 2} | 3 | 2 | mutation: an ended job's task and a cancel keep the folder | liveness FilesGo |

Not modelled: the wording of `error` in `Reported` (a failed export keeps one plain sentence: the person's problem from an `ExportProblemError`, else a fixed sentence; it changes no state), the render itself (one task, its ffmpeg children killed on any exit), the music upload (a converted file renamed in under the row lock, the old one removed after commit; converted in the request within 50 s and the `ffmpeg_budget` thread share, a timeout leaving nothing), and the sync events of the import, which are an upload's.

Last confirmed against the code at the commit that added it (1.10.0).

## MovieDate

Promise: an exported movie has a date from the moment its row commits, the export's local time in the owner's time zone with its offset, and the import task and every rescan keep that date; only the person makes it a date set by hand.

| Action | Backend (`apps/backend/api/`) |
|---|---|
| `Import` | `movies/exports.py` `_import`: one transaction creates the photo row (`create_new_image`) and dates it from the file (`_date` -> `metadata/photo_datetime.py` `extract_date_time`) before it commits, with `DateInImport`; the import task is queued in it, without a device time |
| `ImportTask` | `jobs/upload_import.py` `import_uploaded_photo` -> `process_uploaded_photo` -> `_read_metadata` -> `extract_date_time` |
| `Rescan` | a rescan of the file (`extract_date_time`) or Read dates again (`reapply_date_rules`), at any time after the commit |
| `SetByHand` | the person sets `Photo.timestamp`, which wins over the rules |

`Read` is what the owner's date rules find in the file: with `WriteKeys` (`movies/ffmpeg_args.py` `encode_movie_args` writes `com.apple.quicktime.creationdate` with the offset, `+use_metadata_tags`) the rule "Local time from the video's QuickTime:CreationDate tag" (id 17) reads the export's local time before the file-name rule (id 3); without it only the UTC `creation_time` is there, read by rule 4 after the file name, so a title with a date (`TitleDated`) wins.

| Config | DateInImport | WriteKeys | TitleDated | Kind | Expected |
|---|---|---|---|---|---|
| MovieDate | TRUE | TRUE | TRUE | current code | ok |
| MovieDateUndatedRow | FALSE | TRUE | TRUE | the code before: the row committed undated | DatedWhenListed |
| MovieDateNoKeys | TRUE | FALSE | TRUE | mutation: no CreationDate key in the file | ExportDate |

Not modelled: an exif service that cannot be reached during the import (`_date` logs it and the import task dates the row, as before), a user whose saved rule list lacks rule 17 (rule 4 then gives the same time and offset, after the file-name rule), and a person who changes their time zone between the export and a rescan (the key carries the offset, so the date stays).

Last confirmed against the code of the PR that added it.

## MovieDuplicate

Promise: a copy of a movie that says it has music has its own music file, and a duplicate that fails leaves no file behind.

| Action | Backend (`apps/backend/api/movies/`) |
|---|---|
| `DLock` | `store.py` `duplicate_movie`: one transaction, the source's row under `select_for_update`, its `music_file` read |
| `DLink` | `files.link_or_copy` of the music into `protected_media/movies/<copy id>/` under a new name; a file gone meanwhile raises |
| `DCommit` | `Movie.objects.create` of the copy with that music, and the commit |
| `DLinkAfter` | only with `CommitFirst`: the link after the commit |
| `DFail` | any exception before the commit: rollback, and with `Cleanup` `files.remove_path` of the copy's folder |
| `DCrash` | the process is killed before the commit |
| `SrcClear` | `set_music` or `clear_music` on the source, under the same row lock; the old file is removed after its commit |

| Config | Cleanup | CommitFirst | Kind | Expected |
|---|---|---|---|---|
| MovieDuplicate | TRUE | FALSE | current code | ok |
| MovieDuplicateNoCleanup | FALSE | FALSE | mutation: a failed duplicate keeps the folder | NoStrayFile |
| MovieDuplicateCommitFirst | TRUE | TRUE | mutation: the row is committed before the music is linked | CopyMusicOnDisk |

A process killed between the link and the commit leaves the copy's folder without a row (`NoStrayFile` allows it after `DCrash`): nothing removes it, as nothing removes a music upload's part file killed the same way. Not modelled: two duplicates of one movie, which only read the source and write folders of their own.

Last confirmed against the code at the commit that added it (1.10.0).

## PhotoBookSave

Promise: two editors of one photo book never lose a save under each other: a save is stored only over the version it was made from, each stored save gets the next version, and a stale one is answered 409 with the version stored.

| Action | Backend (`apps/backend/api/photo_books/`) |
|---|---|
| `Load(c)` | `GET /api/photo-books/<id>/`, or the book a save answers: the editor's `base_version` |
| `Send(c)` | the editor's autosave sends `{title, document, base_version}` |
| `Save(c)` | `store.py` `save_book`: one transaction, the row under `select_for_update`, `base_version` compared with `version` (else `PhotoBookMovedOnError(version)`, 409 `photo_book_moved_on`), the photos checked, the document written and `version + 1` |
| `Check(c)`, `Write(c)` | only without `Locked`: the comparison on a row read outside the lock, the write from that read later |
| `Reload(c)` | after a 409 the editor loads the book again |

Constants: `Clients` (editors), `MaxVersion`; `Locked` is TRUE in the code.

| Config | Clients | MaxVersion | Kind | Expected |
|---|---|---|---|---|
| PhotoBookSave | {c1, c2} | 5 | current code | ok |
| PhotoBookSaveUnlocked | {c1, c2} | 5 | mutation: the version compared outside the row lock | NoLostUpdate |

Not modelled: `duplicate_book`, which reads the source row once and creates a new one (a save at the same time gives the copy the document before or after it, both stored versions), `delete_book` (a save after it is a 404), and the browser's autosave, which is the editor's model. `check_photos` runs inside the lock and also accepts a photo id the stored document already had, so a photo deleted since the last save does not refuse the next one.

Last confirmed against the code at the commit that added it (1.10.0).

## Not modelled

- The memory-mapped copies of the ONNX models (`_write_mapped` in `apps/backend/service/onnx_session.py`) are staged in a folder named after the process id and put in place by two renames, the weights and then the model. Two processes write the same bytes; two containers on one data folder can have the same process id and then share the staging folder, which is not covered.
- Two tags services with different tag lists on one data folder would replace each other's embeddings; one service per data folder is what the images run. Not covered.
- The sidecars that read faces, text, tags and captions answer one request at a time and keep nothing of it.
- The files of the similarity index are written as a new generation and named by a manifest that is replaced last (`apps/backend/image_similarity/retrieval_index.py`); the order of two rebuilds is `SimilarityRebuild`.
- Posters and the square thumbnails of old releases are made from the file when they are missing, and the colours of a video are a column written together with the thumbnail.
- The migrations that rename thumbnail files (0120, 0175) have shipped. One killed while it copied could leave a file cut short, which **Regenerate thumbnails** makes again.

- Deleting a user now queues `forget_similarity_index`, which sends `DELETE /build/` to the similarity sidecar; before 1.8.0 the deleted user's vectors stayed on disk. One request, no interleaving to model.

- Decoding an original through Pillow now shrinks it to the thumbnail's height first and raises `UnreadableImageError` when nothing can decode it (`api/thumbnails/decoding.py`, 1.8.0). Both happen inside one render, before anything is staged or published, so no step of RotateRegen or VideoRebuild changed. A WebP save that libvips refuses raises the same `pyvips.Error` with libvips' detail in its message (`_write_webp`), and a perceptual hash that cannot be made returns None as before, with a traceback unless Pillow could not decode the picture.

- A RAW file LibRaw cannot decode (unsupported, damaged, cut short) now makes the RAW thumbnail service answer 422 instead of 500, and `_request_raw_thumbnail` raises `UnreadableImageError` for it, logged as a warning that names the LibRaw error (1.9.0). The request fails inside one render, before anything is staged or published, as the 500 did, so no step of RotateRegen or VideoRebuild changed; a repair of such a photo's thumbnails ends with the same warning as one of an undecodable JPEG. A file the service cannot open or read (`LibRawIOError` from a missing file, a denied permission or a dropped share) stays a 500 and a reported error, and the rescan's change check (`_rendered_perceptual_hash`) only changes how it logs: it returns None as before.

### SearchTextRebuild

One existing photo receives a caption write, a file-path change and a new
place. Each writer can see its own uncommitted edit and the other writer's
committed inputs. This model covers the single search-row lock and its READ
COMMITTED input reads; it does not model row creation, file-system journalling
or multi-photo ordering. Every writer locks its rows in photo ID order, so a
multi-photo write cannot wait on another in a cycle.

| Action | Code |
| --- | --- |
| `Begin` | `PhotoCaption.set_captions` or `record_new_paths` stages its source change |
| `Lock` | `rebuild_search_texts` locks the `PhotoSearch` row |
| `Read` | `rebuild_search_texts` fetches the current photo, caption, and files |
| `Commit` | the search-row update and its caller's source write commit together |
| `Rollback` | an interrupted transaction releases its lock and leaves committed source and index unchanged |
| `PlaceLock` | `set_search_locations` locks the `PhotoSearch` row (the geocoder's `_update_search_location`, a location edit's `_set_search_locations`) |
| `PlaceRead` | `set_search_locations` reads the row's captions to fold them with the new place |
| `PlaceCommit` | the place and its folded text are written; `placed` records the new place |
| `PlaceRollback` | an interrupted location write releases its lock |

The fixed model keeps the indexed text in step with the committed sources.
The early-read mutation can let both writers capture the old value of the other
source, then overwrite the first rebuild with the stale copy. The
unlocked-location mutation (`LocationLocks = FALSE`, the geocoder's
`get_or_create` and `save()` did) reads the captions before a caption
write commits and writes them back after it, so the new caption is no longer
searchable (#3197).
