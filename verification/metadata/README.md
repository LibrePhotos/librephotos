# metadata

TLA+ models of the photo editor's versions and renditions, a video's trim and its cut, the rating write-back, the one file claim of every write to a photo's file, the edits that wait for an external drive, the date of a photo without one, whole-row saves racing user edits, and the delta-sync feed.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at d681256e1.

The date rules were compared again when an impossible date in a file name became a DEBUG line and a rule without usable date parts a warning (`api/metadata/datetime_rules.py`, 1.8.0): the rule still answers None, so no step of a model changed.

## EditorVersions

Promise: a ready rendition on disk is the current version's picture, never an older one (and it is there); the version goes up by one on every store; the recipe the user stored last is the one kept, no background save writes an older one; every pending rendition is queued or rendering once the requests are over; and with lost render tasks, a pending rendition ends in the end.

| Action | Backend |
|---|---|
| `Save` | `PUT /api/photos/<id>/edit/` -> `apps/backend/api/editing/renditions.py` `save_edit`: `_render_preview` outside any lock, then `_store`, one transaction holding the `PhotoEdit` row (`select_for_update` on Postgres, BEGIN IMMEDIATE on SQLite): settings, version + 1, rendition "pending", and with `QueueInTxn` the render task `render_rendition(photo_id, version)` under the dedupe key `rendition:<photo id>:<version>` (`_queue_rendition`, `enqueue_task_at`), in the same transaction |
| `AfterStore` | `_store`'s `transaction.on_commit(_after_store)`: removes the rendition file; with `CleanupGuard` under the `PhotoEdit` row lock and only while the row is not "ready" (the preview only while the row's version is still the save's, not modelled). Without `QueueInTxn` (up to 1.7.0) a second callback, `_queue_rendition`, then queued the render task |
| `Crash` | the web process dies between the commit and its `on_commit` callbacks |
| `RALoad`, `RAStore`, `RAAfter` | `renditions.py` `render_again` (from `follow_main_file`, a rescan found the main file changed) and `rotate_edit`: `PhotoEdit.objects.filter(...).first()` without a lock, render, then `_store`; with `RAFence` it passes the loaded version as `base_version` and `_store` stores nothing when the locked row has moved on, so the loop loads the newer recipe again (`STORE_TRIES`); `RAAfter` is its `_after_store` |
| `TaskStart` | `render_rendition`: `_pending(photo_id, version).first()`, render that row's recipe |
| `TaskFinish` | `render_rendition`: one transaction, `_pending(version).update(rendition="ready")` and, only if it matched, `files.move_into_place` |
| `LoseTask` | with `CanLose`: the render task ends without ending the rendition (a task lost after its attempts, an unexpected error) |
| `Sweep` | with `Sweeps`: `renditions.py` `fail_lost_renditions`, hourly (`start_job_cleanup_service`): a rendition pending for longer than `LOST_RENDITION_AFTER` (modelled as no request in flight) whose key has no open task is marked "failed" with an update conditional on its version; no run while a render task without a key (queued before 1.8.0) is open |

A killed render task is delivered again (task lease) until its attempts run out, which `LoseTask` stands for.

Constants: `Tabs`, `Recipes`; switches `RenderAgain` (a rescan's `render_again` or a rotation runs), `CanCrash` (the web process may die after the commit), `VersionCheck` (FALSE: `render_rendition` marks ready without the version condition), `QueueInTxn` (the render task queued in the save's transaction; FALSE: in `on_commit`, up to 1.7.0), `RAFence` (`render_again` stores only on the version it loaded), `CleanupGuard` (the locked, ready-aware `_after_store`), `CanLose` (render tasks may be lost), `Sweeps` (`fail_lost_renditions` runs).

Every config uses `Tabs = {t1, t2}` and `Recipes = {"crop", "exposure"}`. The `EditorVersionsLostTask*` configs run `FairSpec` (weak fairness on the cleanup, `render_again`'s store, the render task and the sweep) and check `PendingEnds`; the others run `Spec`.

| Config | RenderAgain | CanCrash | VersionCheck | QueueInTxn | RAFence | CleanupGuard | CanLose | Sweeps | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|---|---|---|
| EditorVersions | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | current code | ok | |
| EditorVersionsCrash | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | current code | ok | #21 fixed |
| EditorVersionsReadyHasFile | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | current code | ok | #25 fixed |
| EditorVersionsRenderAgain | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | current code | ok | #16 fixed |
| EditorVersionsLostTask | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | current code, lost tasks | ok | |
| EditorVersionsNoVersionCheck | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | FALSE | TRUE | mutation | NoStaleRendition | |
| EditorVersionsCrashQueueOnCommit | FALSE | TRUE | TRUE | FALSE | TRUE | TRUE | FALSE | TRUE | mutation (up to 1.7.0) | NoStuckPending | #21 |
| EditorVersionsReadyHasFileOnCommitQueue | FALSE | FALSE | TRUE | FALSE | FALSE | FALSE | FALSE | FALSE | mutation (up to 1.7.0) | ReadyHasFile | #25 |
| EditorVersionsReadyHasFileUnguarded | FALSE | FALSE | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | mutation | ReadyHasFile | |
| EditorVersionsRenderAgainUnfenced | TRUE | FALSE | TRUE | TRUE | FALSE | TRUE | FALSE | TRUE | mutation (up to 1.7.0) | LatestUserRecipeKept | #16 |
| EditorVersionsLostTaskNoSweep | FALSE | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | mutation | liveness (`PendingEnds`) | |

EditorVersions checks `NoStaleRendition`, `ReadyHasFile`, `VersionMonotonic`, `LatestUserRecipeKept` and `NoStuckPending`; EditorVersionsCrash `NoStuckPending` and `ReadyHasFile`; EditorVersionsRenderAgain `LatestUserRecipeKept` and `VersionMonotonic`; the others the property they are named for.

- #16 (fixed): up to 1.7.0 `render_again` and `rotate_edit` loaded the recipe without a lock and stored it back, overwriting a save the user made meanwhile. They now store only on the version they loaded and load again otherwise; `_mark_unrenderable` (a file the edit cannot be rendered from) marks only that version failed. The regression tests are in `apps/backend/api/tests/editing/test_edit_races.py` and, with two PostgreSQL connections, `test_edit_races_postgres.py`.
- #21 (fixed): up to 1.7.0 the render task was queued in `on_commit`, so a web process that died after the commit left the rendition pending forever. The task is now a row written in the save's transaction, and `fail_lost_renditions` ends a rendition whose task is gone.
- #25 (fixed): up to 1.7.0 an older save's `_after_store` that ran after a newer version's rendition was marked ready removed that rendition's file, so the row said "ready" with no file. With the task queued in the transaction this happens even with one save (`EditorVersionsReadyHasFileUnguarded`), so `_after_store` now holds the row lock and keeps a ready rendition; on Postgres the lock waits for the render's ready update to commit, on SQLite both are IMMEDIATE transactions. The same check keeps a newer save's preview from a late reset's cleanup (tests only).
- Not modelled: a cleanup that fails after the commit (a robust `on_commit` callback: it is logged and leaves only earlier files, the save stands), the preview file, a revert (`reset_edit`). Two tabs saving on top of each other are `EditorBaseVersion` below.

## VideoTrim

Promise: nobody but the owner gets footage a trim cut away (a trimmed video is served to them as a cut or not at all, and never as a cut newer than the row; its poster, big thumbnail and animated clip only once they are made from that cut, and the ThumbHash and dominant colour in API answers only once the thumbnails are of the ready cut); a ready trim's cut is on disk; the trim the owner stored last is the one kept, a rescan never writes back an older one; every pending cut is queued or cutting; and with lost cut tasks, a pending cut ends in the end.

| Action | Backend |
|---|---|
| `Save` | `PUT /api/photos/<id>/trim/` -> `apps/backend/api/editing/trims.py` `save_trim` -> `_store`: one transaction holding the `PhotoEdit` and `Photo` rows: the trim, version + 1, rendition "pending", and the cut task `cut_trim(photo_id, version)` under the dedupe key `trim:<photo id>:<version>` (`_queue_cut`), in the same transaction |
| `Revert` | `DELETE /api/photos/<id>/trim/` -> `reset_trim` -> `_store` with `_untrim`: no trim, version + 1, rendition "none"; `on_commit(_after_revert)` |
| `AfterRevert` | `_after_revert`: under `lock_shown_edits`, `files.remove_cuts`; with `RevertGuard` only while the row's version is still the revert's |
| `RSLoad`, `RSStore` | `cut_again` (from the rescan's rebuild in `directory_watcher/file_handlers.py`): loads the row without a lock, then `_save_on` with the loaded trim and the loaded version as `base_version`; with `RSFence` `_store` stores nothing when the row moved on and the loop loads again (`STORE_TRIES`); it answers True once a cut is queued or the trim reverted, so the rescan leaves the thumbnails to `_after_cut` or `_after_revert` |
| `TaskStart` | `cut_trim`: `_pending(photo_id, version).first()`, cut that trim |
| `TaskFinish` | `_publish`: one transaction, `_pending(version).update(rendition="ready")` and, only if it matched, `files.move_into_place`; `on_commit(_after_cut)` |
| `TaskFail` | `_fail`: ffmpeg failed, the row of that version is "failed" |
| `AfterCut` | `_after_cut`: `files.remove_cuts(below=version)` |
| `LoseTask` | with `CanLose`: the cut task ends without ending the rendition |
| `Sweep` | with `Sweeps`: `renditions.py` `fail_lost_renditions`, which also reads the open `trim:` keys |
| `RegenStart` | `render.regenerate_thumbnails` from any caller (`_after_cut`, `_after_revert`, a rotation, a regenerate job): `thumbnail_source.py` `video_thumbnail_source` picks the cut served to others, else the original |
| `RegenFinish` | `render.py` `publish_thumbnails` -> `_record_published`: the thumbnails and `Thumbnail.cut_version`, the cut they were made from (0 in the model, null in the row, for the original); a source removed meanwhile fails the render |
| `RegenFail` | the render fails (a full disk, ffmpeg); `trims._regenerate` only logs it |
| `OthersThumbs` (a definition) | `trims.hides_footage(photo, thumbnails=True)` in `views/media.py` `_generate_response`: anyone but the owner gets the thumbnails of a trimmed video only while `cut_version` is the cut they are served; without `ThumbGate` whenever the video is served |
| `OthersPlaceholder` (a definition) | `trims.placeholder_withheld` in the photo summaries (`serializers/simple.py` `summary_annotations`, `PhotoSummarySerializer`) and the sync feed (`views/sync.py`, `serialize_shared_photo_row`): anyone but the owner gets the ThumbHash and dominant colour of a trimmed video only while the rendition is ready and `cut_version` is its version, read from the rows (stricter than `OthersThumbs`, which also accepts an earlier cut on disk); without `PlaceholderGate` always |
| `Others` (a definition) | `thumbnail_source.py` `served_cut` and `trims.video_source` for anyone but the owner: the original when not trimmed, the current cut when ready, else the newest cut on disk, else nothing (404); with `OthersGetOriginal` the original while no cut is on disk |

Constants: `Tabs`, `Trims`, `MaxVer` (the bound on versions); switches `Rescans` (`cut_again` runs), `VersionCheck` (FALSE: `_publish` marks ready without the version condition), `RevertGuard`, `RSFence`, `OthersGetOriginal`, `CanLose`, `Sweeps`, `ThumbGate`, `PlaceholderGate`.

Every config uses `Tabs = {t1, t2}`, `Trims = {"head", "tail"}` and `MaxVer = 4`. The `VideoTrimLostTask*` configs run `FairSpec` (weak fairness on the cleanups, the rescan's store, the cut task and the sweep) and check `PendingEnds`; the others run `Spec` and check `TypeOK`, `ReadyHasCut`, `NoUncutFootageToOthers`, `NoCutAwayThumbsToOthers`, `OthersGetAStoredCut`, `LatestUserTrimKept` and `NoStuckPending`; `VideoTrim` and `VideoTrimPlaceholderUngated` also `NoCutAwayPlaceholderToOthers`. `PlaceholderGate` is TRUE except in `VideoTrimPlaceholderUngated`.

| Config | Rescans | VersionCheck | RevertGuard | RSFence | OthersGetOriginal | CanLose | Sweeps | ThumbGate | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|---|
| VideoTrim | TRUE | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | TRUE | current code | ok |
| VideoTrimLostTask | FALSE | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | current code, lost tasks | ok |
| VideoTrimNoVersionCheck | FALSE | FALSE | TRUE | TRUE | FALSE | FALSE | TRUE | TRUE | mutation | ReadyHasCut |
| VideoTrimRevertUnguarded | FALSE | TRUE | FALSE | TRUE | FALSE | FALSE | TRUE | TRUE | mutation | ReadyHasCut |
| VideoTrimRescanUnfenced | TRUE | TRUE | TRUE | FALSE | FALSE | FALSE | TRUE | TRUE | mutation | LatestUserTrimKept |
| VideoTrimOthersGetOriginal | FALSE | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | mutation | NoUncutFootageToOthers |
| VideoTrimThumbsUngated | FALSE | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | FALSE | mutation | NoCutAwayThumbsToOthers |
| VideoTrimPlaceholderUngated | FALSE | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | TRUE | mutation (`PlaceholderGate` FALSE) | NoCutAwayPlaceholderToOthers |
| VideoTrimLostTaskNoSweep | FALSE | TRUE | TRUE | TRUE | FALSE | TRUE | FALSE | TRUE | mutation | liveness (`PendingEnds`) |

- An earlier cut that a revert's cleanup kept (the row had moved on) is served to others until the newer cut is ready: it is still a cut, so `NoUncutFootageToOthers` holds.
- Not modelled: a partial render (only the missing thumbnails), which keeps `cut_version` only when it read the same cut and else clears it; the library copies and cached conversions (removed in the same callbacks as the cuts), a cleanup that fails after the commit (a robust `on_commit` callback), and a new picture on rescan (`forget_edit`, which ends the trim like a revert).

Last confirmed against the code of the PR that added it (`apps/backend/api/editing/trims.py`).

## EditorBaseVersion

Promise: a save never replaces an edit version that its user did not choose to replace: the version the editor opened on, or the one a 409 named and they answered with **Replace with mine**. Two editors (two tabs, or a tab and another client) and a rotation or `render_again` write the same `PhotoEdit` row.

| Action | Code |
|---|---|
| `Open(t)` | the web editor loads `GET /api/photos/<id>/edit/`; its `version` is the base (`useEditorPersistence` `baseVersion`) |
| `Send(t)` | Save: `PUT` with `base_version` (`BaseCheck`) |
| `Store(t)` | `save_edit` -> `_store` under the row lock (`select_for_update` / `BEGIN IMMEDIATE`): another stored version is a 409 `edit_moved_on` naming it (`EditMovedOn`), else the recipe is stored, version + 1 |
| `Rotate` | `rotate_edit` or `render_again`: a new version under the lock |
| `Replace(t)` | the dialog's **Replace with mine**: the save again, on the version the 409 named (`ReplaceOnSeen`) |
| `KeepEditing(t)` | the dialog's **Keep editing**: the base stays the version the editor opened on, so the next Save gets the 409 again (`AdoptOnAsk` moves it on the 409 already) |

Constants: `Tabs = {t1, t2}`, `MaxVer = 4`.

| Config | BaseCheck | ReplaceOnSeen | AdoptOnAsk | Kind | Expected |
|---|---|---|---|---|---|
| EditorBaseVersion | TRUE | TRUE | FALSE | current code | ok |
| EditorBaseVersionNoBase | FALSE | TRUE | FALSE | mutation (the web editor up to 1.7.0) | NoUnseenOverwrite |
| EditorBaseVersionBlindReplace | TRUE | FALSE | FALSE | mutation | NoUnseenOverwrite |
| EditorBaseVersionKeepAdopts | TRUE | TRUE | TRUE | mutation (the first version of this fix) | NoUnseenOverwrite |

The trim editor takes the same steps on the same row: `useTrimPersistence` (`apps/frontend/src/components/videoeditor/trim/`) opens on the version of `GET /api/photos/<id>/trim/`, saves with that `base_version`, answers a 409 `edit_moved_on` with **Replace with mine** on the version it names, and keeps its base on **Keep editing**, so `Open`, `Send`, `Replace` and `KeepEditing` stand for it unchanged and its conflict tests are in `useTrimPersistence.test.tsx`.

The regression tests are `apps/backend/api/tests/editing/test_edit_base_version.py` and the conflict tests in `apps/frontend/src/components/editor/PhotoEditor.test.tsx`. Older clients that send no `base_version` still overwrite; the model's promise holds for the web editor.

## RatingWriteBack

Promises: a rescan never takes away the rating the user gave last (`NoRevert`); once nothing is pending, queued or running, the file holds the rating (`FileMatchesWhenSettled`); and a pending write lands in the end (`WriteLands`, with fair workers). Rating edits, "Restore from file", their write-back jobs on one or two workers, and a rescan of the same file; no other app changes the file, so any move of the rating away from the user's last value is a revert.

| Action | Backend |
|---|---|
| `SetRating` | `apps/backend/api/metadata/edits.py` `set_rating`: UPDATE `photo.rating` and `rating_edits + 1` (with write-back off also `rating_edits_written`), `apps/backend/api/metadata/jobs.py` `queue_rating_write` -> `enqueue_task(write_photo_ratings)` (one job per edit, run by any free worker) |
| `JobLoad` | `jobs.py` `_write_each`: `Photo.objects.filter(id__in=...)`, the rating and `rating_edits` when the job starts |
| `JobWrite` | `apps/backend/api/metadata/photo_writer.py` `_write_rating` -> `write_photo_metadata`: ExifTool writes `XMP:Rating`, or nothing when `keeps_edits` is false (`KeepsEdits = FALSE`: a Nextcloud local copy); up to 1.7.0 nothing recorded the written value in `PhotoMetadata.file_rating` |
| `JobRemember` | only with `Fix = "remember"`: `file_rating` := the value written |
| `JobClearPending` | `Fix = "pending"`: one conditional UPDATE clears the write-pending mark where `rating` = the value written. `Fix = "counters"` (the first fix): `rating_edits_written` := the loaded `rating_edits` where it is still that value, then `file_rating` := the value written, also after a skipped write |
| `JobClaim` | `Fix = "fenced"` (the code): a `write_photo_ratings` job (an edit, a restore that could not end the write) or **Write metadata to files** (`with LibraryWrites`, `apps/backend/api/metadata/library_write.py` -> `FIELD_WRITERS["rating"]`): `apps/backend/api/metadata/photo_writer.py` `_write_rating`, `apps/backend/api/metadata/file_claim.py` `claim_file`, the photo's one file claim (`FileClaim`), `UPDATE ... SET file_writer = <token>, file_writer_until = Now() + lease WHERE file_writer IS NULL OR file_writer_until < Now()` (the database clock), then `apps/backend/api/metadata/rating_claim.py` `mark_rating_pending` (`UPDATE ... SET rating_edits = rating_edits + 1 WHERE rating_edits = rating_edits_written`), so a write that starts while none is pending counts as pending; a job that finds the photo claimed (by any writer of the file, or a rescan's read) marks the rating pending the same way and queues `retry_rating_writes` for `file_writer_until` (`api/jobs/queue.py` `enqueue_task_at`, key `rating:<photo id>:<claim end>`). `Fix = "fenced_unmarked"` (mutation): without the mark. `Fix = "claimed"` (an earlier version of the fix): a fixed 10-minute lease, and a job that finds the photo claimed drops itself |
| `JobRetry` | `"fenced"`: `api/metadata/jobs.py` `retry_rating_writes` (the delayed task, the re-queue after a release, the sweep): `write_pending_rating` writes nothing when the write is no longer pending, else claims like `JobClaim`; a claimed photo keeps it waiting: it queues itself again under `rating:<photo id>:<time>`, the claim's end but at least a second from now, a key that never collides with its own (see `FileClaim`, `FileClaimRetryKeyCollides`). It and `write_photo_ratings` read the owner's write-back mode when they run. `Fix = "fenced_retry_collides"`: the earlier key without the claim end, whose re-queue from a running retry was dropped |
| `LibraryWrite` | with `LibraryWrites`: **Write metadata to files** queues a write of a photo whose write is not pending |
| `SetRatingOff` | with `LibraryWrites`, `set_rating` with write-back off: `rating_edits_written` moves with `rating_edits` only while no job holds the photo (`rating_written_unless_claimed`); when that ends a pending write, `forget_unwritten_file_ratings` sets `file_rating` to `NULL` (`NoFr`), because a killed worker's write may have landed unrecorded, and the scan then keeps a rating the user edited since the last restore (`uedited`). `Fix = "fenced_stale_fr"` (mutation): `file_rating` stays |
| `JobRenew` | `"fenced"`: `file_claim.renew_file`, `UPDATE ... SET file_writer_until = Now() + file_write_lease WHERE file_writer = <token>` before every write, then a short read of the rating and `rating_edits`; a job whose renewal matches no row stops. The lease is `apps/backend/api/metadata/writer.py` `write_timeout` of the target (after which the ExifTool process is killed) plus `FILE_WRITE_MARGIN`. No transaction is open across the ExifTool write |
| `JobRecord` | `UPDATE ... SET rating_edits_written = <read> WHERE rating_edits = <read>` (`"fenced"`: `AND file_writer = <token>`), and `file_rating` when it wrote, in one short transaction; when an edit came meanwhile, read again and write again, at most `RATING_WRITE_TRIES` (3, `Tries`) times. `"fenced"`, when the claim is gone: `mark_rating_unwritten`, `rating_edits + 1` |
| `JobRelease` | `release_file`: clear the claim `WHERE file_writer = <token>`, so only its own; with `"claimed"` also queue a new job when a write is pending |
| `JobCheck` | `"fenced"`: queue `retry_rating_writes` when a write is still pending (`rating_write_pending`) |
| `JobFail` | `"fenced"`: an ExifTool error (`MetadataWriteError`): the claim is released in the `finally`, the job ends, `count_rating_write_failure` counts it, the pending write is left to the sweep |
| `Sweep` | `"fenced"`: `jobs.py` `write_pending_ratings`, hourly (`start_job_cleanup_service`): `retry_rating_writes` for the photos whose write is pending, that nobody holds and that have no `rating:<photo id>:<claim end>` task waiting, at most 5000 a run, and no run while a rating write without a key is open |
| `LeaseExpire` | the claim of a killed worker ends |
| `LiveExpire` | with `LiveExpiry`, the claim of a live holder ends (its host slept, its database calls stalled). With `"fenced"` the lease covers the ExifTool write, so this happens only outside it, unless `Stall` (a host asleep during the write, the database clock jumping, or, off Linux, an ExifTool process that outlives its killed worker: the writer's ExifTool is started with `die_with_parent`) |
| `RestoreStart`, `RestoreRead`, `RestoreApply` | with `Restores`, `edits.py` `revert_all` ("Restore from file"): `"fenced"` claims the photo like a job, reads `rating_edits`, then the file, and `rating_claim.save_restored_rating` sets the rating, `rating_edits + 1` and, only while it holds the claim, `rating_edits_written` with it in one `UPDATE ... WHERE rating_edits = <read>`, and `file_rating` in the same transaction; without the claim the write stays pending and one is queued; when the rating was edited meanwhile the `UPDATE` matches nothing, the edit wins and a write is queued. `"claimed"`: `rating_edits_written = rating_edits` only. A restore is the user's last choice from its start until a rating edit comes (`rlast`) |
| `RestoreSave`, `RestoreEnd`, `RestoreMeta` | `Fix = "fenced_split_restore"` (mutation, an earlier version of the fix): `photo.save()` sets the rating, `end_restored_rating` bumps the counters, `metadata.save()` sets `file_rating`, three statements |
| `JobLost` | the write never lands: a worker hard-killed in any step (it keeps its claim until the lease ends), an ExifTool error, or a queue failure. `MaxLost` bounds how many (0: no bound) |
| `ScanRead` | a full rescan: `apps/backend/api/metadata/photo_reader.py` `extract_exif_data` reads `rating_edits` and `rating_edits_written`, then `read_file_values` |
| `ScanApply` | `apps/backend/api/models/photo_metadata.py` `PhotoMetadata._apply_file_rating`: a file rating that differs from `file_rating` wins, then `file_rating` := the file's rating; with `"counters"`, `"claimed"` and `"fenced"` it is skipped while the counters read differ, and `_save_file_rating` writes it with `UPDATE ... WHERE rating_edits = rating_edits_written = <the value read>` |

Constants: `Ratings`, `MaxEdits` (rating edits plus restores), `CanLose` (writes may be lost), `MaxLost`, `Workers`, `KeepsEdits`, `Tries`, `LiveExpiry`, `Stall`, `MaxExpiries` (how many live claims may end), `Restores`, `LibraryWrites`, `Fix`: `"none"` (the code up to 1.7.0), `"remember"` (record the written rating), `"edited"` (a rating edited since the last read wins), `"pending"` (the fix proposed with the finding), `"counters"` (the first fix: the mark is `rating_edits_written` differing from `rating_edits`, cleared without a lock), `"claimed"` (an earlier version of the fix: the counters, a fixed-lease claim and a rewrite after an edit that came during the write), `"fenced"` (the code: the claim renewed before each write for as long as ExifTool may take, the record fenced on the claim, a job that finds the photo claimed queued again for the claim's end, a job that writes nothing once the write is no longer pending, a library write that marks the write pending first, an hourly sweep, a restore that claims the photo and saves the rating and the counters in one statement), `"fenced_unmarked"`, `"fenced_split_restore"` and `"fenced_unfenced_record"` (mutations, see above and below), `"unclaimed"` (mutation: `"claimed"` without the claim), `"counters_read_only"` (mutation: the scan checks the mark at its read only).

Every config but `RatingWriteBackCodeForeign` (`Ratings = {0, 2, -1}`: a rating another app stored, set again by a revert in the edit history, `edits.revert_to`) uses `Ratings = {0, 2, 5}`, `MaxEdits = 3` (2 in the liveness configs and `RatingWriteBackCodeLostLiveExpiry`, which stay within the checker's ten minutes) and `Tries = 3`. Unless the table says otherwise, `LiveExpiry = Stall = Restores = LibraryWrites = FALSE`, `MaxExpiries = 0` and `MaxLost = 0`. The liveness configs run `FairSpec` (weak fairness on every job step, the sweep and the restore) and check `WriteLands`; the others run `Spec` and check `NoRevert`, plus `FileMatchesWhenSettled` where the table says so. One worker is not enough: an older job can write after a newer one, and the proposed mark, the first fix and the rewrite loop without the claim all fail with two.

| Config | Fix | CanLose | Workers | KeepsEdits | Other | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|
| RatingWriteBackCode | "fenced" | FALSE | {1, 2} | TRUE | `LiveExpiry`, `MaxExpiries = 1`, `FileMatchesWhenSettled` | current code | ok | #13 fixed |
| RatingWriteBackCodeLost | "fenced" | TRUE | {1, 2} | TRUE | `FileMatchesWhenSettled` | current code, lost writes | ok | #13 fixed |
| RatingWriteBackCodeSkipped | "fenced" | TRUE | {1, 2} | FALSE | `LiveExpiry`, `MaxExpiries = 1` | current code, skipped writes | ok | |
| RatingWriteBackCodeRestore | "fenced" | FALSE | {1, 2} | TRUE | `Restores`, `FileMatchesWhenSettled` | current code, restores | ok | |
| RatingWriteBackCodeForeign | "fenced" | FALSE | {1, 2} | TRUE | `Restores`, `FileMatchesWhenSettled` | current code, a rating outside 0 to 5 | ok | |
| RatingWriteBackCodeLiveness | "fenced" | TRUE | {1, 2} | TRUE | `MaxEdits = 2`, `LiveExpiry`, `MaxExpiries = 1`, `MaxLost = 1`, `WriteLands` | current code, liveness | ok | |
| RatingWriteBackCodeLivenessRestore | "fenced" | TRUE | {1, 2} | TRUE | `MaxEdits = 2`, `Restores`, `MaxLost = 1`, `WriteLands` | current code, liveness with restores | ok | |
| RatingWriteBackCodeLibrary | "fenced" | FALSE | {1, 2} | TRUE | `LibraryWrites` | current code, Write metadata to files and write-back off | ok | |
| RatingWriteBackCodeLibraryLost | "fenced" | TRUE | {1, 2} | TRUE | `LibraryWrites` | current code, the same with lost writes and kills | ok | |
| RatingWriteBackCodeLostLiveExpiry | "fenced" | TRUE | {1, 2} | TRUE | `MaxEdits = 2`, `LiveExpiry`, `MaxExpiries = 1`, `FileMatchesWhenSettled` | current code, kills with a live claim that ends | ok | |
| RatingWriteBackRetryCollidesLiveness | "fenced_retry_collides" | TRUE | {1, 2} | TRUE | `MaxEdits = 2`, `LiveExpiry`, `MaxExpiries = 1`, `MaxLost = 1`, `WriteLands` | a dropped retry: the sweep still lands the write | ok | |
| RatingWriteBackFencedStaleFileRating | "fenced_stale_fr" | TRUE | {1, 2} | TRUE | `LibraryWrites` | mutation (earlier fix) | NoRevert | |
| RatingWriteBackFencedUnmarked | "fenced_unmarked" | FALSE | {1, 2} | TRUE | `LibraryWrites` | mutation (earlier fix) | NoRevert | |
| RatingWriteBackFencedSplitRestore | "fenced_split_restore" | FALSE | {1, 2} | TRUE | `Restores`, `FileMatchesWhenSettled` | mutation (earlier fix) | NoRevert | |
| RatingWriteBackCodeStall | "fenced" | FALSE | {1, 2} | TRUE | `LiveExpiry`, `Stall`, `MaxExpiries = 1` | current code, a holder stalled in the write | NoRevert | known residual |
| RatingWriteBackCodeStallSettled | "fenced" | FALSE | {1, 2} | TRUE | `LiveExpiry`, `Stall`, `MaxExpiries = 1`, `FileMatchesWhenSettled` only | current code, a holder stalled in the write | ok | |
| RatingWriteBackStallUnfencedRecord | "fenced_unfenced_record" | FALSE | {1, 2} | TRUE | `LiveExpiry`, `Stall`, `MaxExpiries = 1`, `FileMatchesWhenSettled` only | mutation: the record without the claim token and without `mark_rating_unwritten` | FileMatchesWhenSettled | |
| RatingWriteBackClaimedLiveExpiry | "claimed" | FALSE | {1, 2} | TRUE | `LiveExpiry`, `MaxExpiries = 1` | mutation (earlier fix) | NoRevert | |
| RatingWriteBackClaimedLiveness | "claimed" | TRUE | {1, 2} | TRUE | `MaxLost = 1`, `WriteLands` | mutation (earlier fix) | WriteLands | |
| RatingWriteBackClaimedRestore | "claimed" | FALSE | {1, 2} | TRUE | `Restores`, `FileMatchesWhenSettled` only | mutation (earlier fix) | FileMatchesWhenSettled | |
| RatingWriteBackCountersTwoWorkers | "counters" | FALSE | {1, 2} | TRUE | | mutation (first fix) | NoRevert | |
| RatingWriteBackCountersSkipped | "counters" | FALSE | {1} | FALSE | | mutation (first fix) | NoRevert | |
| RatingWriteBackPendingTwoWorkers | "pending" | FALSE | {1, 2} | TRUE | | mutation | NoRevert | |
| RatingWriteBackUnclaimedTwoWorkers | "unclaimed" | FALSE | {1, 2} | TRUE | | mutation | NoRevert | |
| RatingWriteBackNoMark | "none" | TRUE | {1} | TRUE | | mutation (up to 1.7.0) | NoRevert | |
| RatingWriteBackReadOnlyCheck | "counters_read_only" | TRUE | {1} | TRUE | | mutation | NoRevert | |
| RatingWriteBackRemember | "remember" | FALSE | {1} | TRUE | | rejected fix | NoRevert | |
| RatingWriteBackEdited | "edited" | TRUE | {1} | TRUE | | rejected fix | NoRevert | |
| RatingWriteBack | "pending" | TRUE | {1} | TRUE | | proposed fix, one worker | ok | |

- #13 (fixed): up to 1.7.0 `_write_rating` did not remember the rating it wrote, so a rescan after the write-back saw a "changed" file and restored an older rating. The regression tests are in `apps/backend/api/tests/metadata/test_rescan_after_rating_write_back.py`, including an older job writing last, a skipped write, a claim that ends, a restore during a write and the sweep.
- The `RatingWriteBackClaimed*` mutations are the earlier version of the fix: its fixed lease ended while a long ExifTool write still ran, so a newer job wrote and recorded first and the older write landed after it; a job that found the photo claimed dropped itself, so the write of a holder killed with the claim never landed; and a restore during a write did not bump `rating_edits`, so the holder's record still matched and left the older rating in the file.
- `RatingWriteBackCodeStall` is the known residual: a holder that stalls past its lease inside the ExifTool write. The holder marks the photo unwritten when it records, but a rescan between the late write and that mark takes the older rating. Only a host that sleeps during the write, the database clock jumping, or, off Linux, an ExifTool process that outlives its killed worker can do that; the claim's times are the database's, so the workers' clocks do not matter.
- `RatingWriteBackCodeStallSettled` and its mutation `RatingWriteBackStallUnfencedRecord` are the only configs where the record's claim token and `mark_rating_unwritten` do work: without a stall a holder's write cannot land after its claim ended, so a record checking `rating_edits` alone passes every other config. With a stalled holder, the record without the token clears the pending write while the holder's older write is in the file.
- `RatingWriteBackReadOnlyCheck` shows why the scan's write must be conditional: a rating set and written while the scan reads the file must win over the file value it read.
- The two rejected fixes show why the simpler ideas are not enough: remembering the written rating still loses to a stale job write followed by a rescan, and "the user's edit wins until the next read" loses to a stale job write landing after that read.
- The `RatingWriteBackFenced*` mutations are the next version of the fix: **Write metadata to files** did not mark the write pending, so a rescan that read the file before the write took the older rating; and Restore from file saved the rating, the counters and `file_rating` in three statements, so a rating set while it read the file was overwritten. `FileMatchesWhenSettled` is not checked with `LibraryWrites`: a rating set with write-back off leaves the file behind on purpose.
- `RatingWriteBackFencedStaleFileRating` is the round-5 code: a write lands, its worker is killed before it records, the claim ends, write-back is turned off and the user rates again; the edit ended the pending write but `file_rating` still held the older value, so the rescan took the landed write. `RatingWriteBackRetryCollidesLiveness` shows that a dropped retry only delays the write until the sweep; the key with the claim end removes even that delay.
- Not modelled: a restore whose own claim ends or that is killed; write-back switched off as a mode (the sweep's `retry_rating_writes` then ends the pending write instead of writing, and sets `file_rating` to `NULL` like `SetRatingOff`); the cap of five failed writes after which the sweep leaves a photo alone (`MaxLost` bounds the failures instead); the deduplication of the `rating:<photo id>:<claim end>` task (a duplicate for the same claim is one task waiting for the same end). The `Sweep` here queues a job only when none is queued, an abstraction of the hourly schedule, which skips a run while a rating write without a key is open.

## FileClaim

Promise: once nothing is pending, queued or running, the file holds the rating and the keywords the database has (`FileFollowsDb`), and every pending write lands in the end (`WritesLand`). Two kinds of writers, the rating write-back and the keyword write-back, write one photo's file, each with its own ExifTool on any worker. Two ExifTool processes writing one file at once fail: the second cannot create `<name>_exiftool_tmp` (ExifTool 13.59, confirmed by hand).

| Action | Backend |
|---|---|
| `SetRating`, `SetRatingOff`, `LibraryWrite` | `apps/backend/api/metadata/edits.py` `set_rating` with write-back on (a `write_photo_ratings` job) and off (the file falls behind), and **Write metadata to files** (`apps/backend/api/metadata/library_write.py`) |
| `SetTag` | a tag edit, then `write_photo_keywords`; with `KeywordMarker` its first step `apps/backend/api/metadata/keyword_pending.py` `mark_keywords_unwritten` adds the names to `Photo.unwritten_keywords` and bumps `keyword_edits`, in one locked transaction |
| `TakeRating`, `TakeKeywords`, `RetryKeywords` | `apps/backend/api/metadata/photo_writer.py` `_write_rating` and `write_unwritten_keywords`: `Claim = "split"` (up to this PR) a rating claim and a keyword claim; `Claim = "unified"` (the code) `apps/backend/api/metadata/file_claim.py` `claim_file`, which every ExifTool write to the photo's file or sidecar takes (rating, keywords, date, caption, location, rights, rotation, face regions, **Write metadata to files**). A job that finds the claim taken queues `retry_rating_writes` or `retry_keyword_writes` for the claim's end with a per-photo dedupe key `<kind>:<photo id>:<time>`; a rating job marks the rating pending first (`MarkWhenBusy`). The time is the claim's end but at least a second from now (`file_claim.retry_time`): a retry runs when its worker's clock reaches its time, which can be before the database's clock passes the claim's end (SQLite's `Now()` keeps milliseconds, and a PostgreSQL server's clock can lag the worker's), and it then finds the same claim. `RetryKeywords` models the keyword retries with their keys: a key is the claim it waited for and a counter; a retry may run early on the same claim at most `Early` times; one that finds the file still claimed queues itself again under the next key (`FreshKey`), and a key that is open already, its own included, is dropped (`api/jobs/store.py` swallows the unique-key `IntegrityError`). With `KeywordMarker = FALSE` the keyword writer stands for the writes that have no pending marker (caption, location, rights, date, rotation, faces) |
| `Load` | `renew_file`, then the rating and `rating_edits`, or `unwritten_keywords_of` |
| `Start`, `Finish`, `Fail` | ExifTool: `Start` reads the file and creates the temporary file, `Finish` renames it; `Fail` is the collision or, with `CanFail`, any other error (`count_rating_write_failure`, `count_keyword_write_failure`) |
| `Record`, `Check` | `_record_rating_write`, `record_keyword_write`: `UPDATE ... WHERE <edits> = <read> AND file_writer = <token>`, again on an edit that came meanwhile; then `release_file`, and a write still pending queues a retry |
| `Sweep` | `apps/backend/api/metadata/jobs.py` `write_pending_ratings` and `write_pending_keywords`, hourly |

Constants: `Claim` (`split`, `unified`, `keyword_unclaimed`: the rating writer takes the file claim and the keyword writer skips it), `KeywordMarker`, `MarkWhenBusy`, `CanFail`, `MaxFails`, `MaxEdits`, `Workers = {1, 2}`, `FreshKey`, `Early`. Every config sets `Early = 1`, and `FreshKey = TRUE` unless the table says otherwise.

| Config | Claim | KeywordMarker | MarkWhenBusy | CanFail | MaxEdits | Kind | Expected |
|---|---|---|---|---|---|---|---|
| FileClaimUnified | unified | TRUE | TRUE | TRUE (1) | 3 | current code | ok |
| FileClaimUnifiedLiveness | unified | TRUE | TRUE | TRUE (1) | 2 | current code, `FairSpec`, `WritesLand` | ok |
| FileClaimUnifiedUnmarked | unified | FALSE | TRUE | FALSE | 3 | current code, a writer without a pending marker: only the claim keeps it | ok |
| FileClaimSplit | split | FALSE | TRUE | FALSE | 2 | mutation: the split claims up to this PR | FileFollowsDb |
| FileClaimUnifiedNoMarker | unified | FALSE | TRUE | TRUE (1) | 2 | mutation: no keyword marker | FileFollowsDb |
| FileClaimUnifiedUnmarkedBusy | unified | TRUE | FALSE | FALSE | 3 | mutation: a busy rating write queued without the mark | FileFollowsDb |
| FileClaimKeywordSkipsClaim | keyword_unclaimed | FALSE | TRUE | FALSE | 3 | mutation: one writer skips the file claim | FileFollowsDb |
| FileClaimRetryKeyCollides | unified | FALSE | TRUE | FALSE | 2 | mutation: `FreshKey = FALSE`, the retry key of 7ea89ad67 | FileFollowsDb |

- `FileClaimSplit` is the finding of the #3188 review: a keyword write that starts while a rating write's ExifTool runs on the same file fails, and nothing retries it. The regression tests are in `apps/backend/api/tests/metadata/test_keyword_write_races.py` (a rating write during a keyword write and the reverse, on real ExifTool).
- `FileClaimUnifiedUnmarked` and `FileClaimKeywordSkipsClaim` show the claim doing the work alone: without a pending marker or other ExifTool errors, the sweep cannot mask a writer that skips the claim.
- `FileClaimRetryKeyCollides` is the finding of the second #3188 review: a retry that ran at the claim's end by its worker's clock, while the database still held the claim, re-queued under its own key and was dropped. The regression tests are `RetryKeyCollisionTest` in `apps/backend/api/tests/metadata/test_keyword_write_races.py` (caption, rating and keyword retries).
- Not modelled here: the claim's lease end and a stalled holder (`RatingWriteBack`), the rescan's short read lease (`organize/KeywordWriteBack`), the cap of five failures.

## FavoriteToggle

Promise: two favorite toggles with nothing between them give a photo the rating it had (`ToggleTwiceIsLossless`); a toggle gives it 0, the number of stars that makes a favorite, or the rating it really had when it last turned, never one that a later change replaced (`NoStaleRating`); and it never replaces a rating it has not seen (`NoRatingOverwritten`).

Last confirmed against the code of the PR that added it (`apps/backend/api/metadata/edits.py`).

| Action | Backend |
|---|---|
| `ToggleRead` | `POST /api/photosedit/favorite/` -> `edits.set_favorite` -> `_rate_batch`: the rating of up to `RATINGS_PER_TRANSACTION` photos under `select_for_update` (BEGIN IMMEDIATE on SQLite), then `_ratings_across`, the `MetadataEdit` rows of these photos from the newest back |
| `ToggleWrite` | `_store_rating` and `_record` in the same transaction: one UPDATE per new rating and one history row per photo |
| `Rate` | `set_rating`, `restore_ratings` (an Undo) and a revert in the edit history: the same transaction |
| `Record` | without `RecordsInTxn`: the history row in a step of its own after the commit, as up to 1.8.0 |
| `Scan` | `apps/backend/api/models/photo_metadata.py` `_save_file_rating`: a rescan takes a rating that changed in the file; it records nothing |
| `RestoreBegin`, `RestoreEnd` | `revert_all`: the `_all` row, then `save_restored_rating`, which keeps a rating the user gave since |

`across` is the rating the photo had when it last turned, whatever turned it; `back` the rating the next toggle must give, when the last change was a toggle.

`Walk` is how the toggle uses the history: `"chain"` (the code, `_rating_across`) goes back as long as each edit gave the rating that the one after it replaced, starting with the rating the photo has, and stops at an `_all` row; `"any"` starts at the newest edit that gave the present rating; `"newest"` starts at the newest edit whatever the photo has.

Every config uses two clients, ratings 0 to 4 and 3 stars for a favorite.

| Config | Locked | RecordsInTxn | Walk | MaxEdits | Kind | Expected |
|---|---|---|---|---|---|---|
| FavoriteToggle | TRUE | TRUE | chain | 4 | current code | ok |
| FavoriteToggleUnlocked | FALSE | TRUE | chain | 3 | mutation | NoRatingOverwritten |
| FavoriteToggleRecordedLater | TRUE | FALSE | chain | 4 | mutation (up to 1.8.0) | ToggleTwiceIsLossless |
| FavoriteToggleAnyEdit | TRUE | TRUE | any | 4 | mutation | NoStaleRating |
| FavoriteToggleNewestEdit | TRUE | TRUE | newest | 4 | mutation | NoStaleRating |

- What the model leaves out: a file that changes away from the rating of the newest edit and later back to it, with a rescan after each. Nothing records the rating in between, so the history looks as if the photo had kept its rating, and the toggle gives the one from before that edit. The regression tests are `FavoriteKeepsTheRatingTest` in `apps/backend/api/tests/photos/test_photo_favorite_endpoint.py` and, for the lock, `apps/backend/api/tests/metadata/test_restore_ratings_postgres.py`.

## LabelFileRead

Promise: a colour label or pick flag the user set stays the photo's label after any rescan, until the user restores the photo from its file (`UserLabelSurvives`). The two fields go the same way; the model has one.

Last confirmed against the code of the PR that added it (#3004).

| Action | Backend |
|---|---|
| `Label(v)` | `POST /api/photosedit/color-label/` and `/api/photosedit/pick/` -> `apps/backend/api/metadata/edits.py` `set_label` -> `_label_batch`: the rows under `select_for_update`, the UPDATE and the `MetadataEdit` rows in one transaction |
| `ScanTake` | with `Locked` (the code): `apps/backend/api/models/photo_metadata.py` `PhotoMetadata._apply_file_labels`: the row under `select_for_update`, the edit history (`_labels_to_take`) and the UPDATE in one transaction |
| `ScanRead`, `ScanWrite` | without `Locked` (mutation): the history is read first, the UPDATE runs later WHERE the label is still the one the scan loaded |
| `Restore` | `edits._revert_all`: the `_all` row and the file's label |

The file write of a label goes through `queue_field_write` and the file claim like a caption or copyright write, so `WaitingWrite` and `FileClaim` cover it.

| Config | Locked | Kind | Expected |
|---|---|---|---|
| LabelFileRead | TRUE | current code | ok |
| LabelFileReadUnlocked | FALSE | mutation | UserLabelSurvives |

- The mutation fails on a label set and set back while the scan runs: the WHERE sees the label it loaded and the file's label replaces the user's.

## RowLostUpdate

Promise: the user's last rating, capture date (with no UTC offset), location and caption stand once nobody is mid-write, a stored generated caption is not wiped by a user caption edit, and the stored place is the place of the stored position. A rescan, the geolocation job, an ML caption job and the user's edits read and write one photo's rows from different processes.

| Action | Backend |
|---|---|
| `ScanLoad` | the Photo row the scan holds: `apps/backend/api/directory_watcher/file_handlers.py` `create_new_image` / `group_files_into_photo` |
| `ScanSave` | `file_handlers._process_photo` -> `_read_metadata` -> `apps/backend/api/metadata/photo_reader.py` `extract_exif_data`. With `ScanFix` (the code): `apps/backend/api/geocode/photo_location.py` `save_file_position` reads the location columns again, runs `apply_file_position` on them (skipped when `location_source == "user"`) and writes with `UPDATE ... WHERE exif_gps_lat, exif_gps_lon, location_source = <read>` inside `transaction.atomic()`, rolling back and reading again when that matches no row; `apps/backend/api/models/photo_metadata.py` `PhotoMetadata.apply_file_values` saves only the columns read from the file (`update_fields`); `apps/backend/api/metadata/photo_datetime.py` `extract_date_time` writes the date with `UPDATE ... WHERE timestamp = <loaded>` and, for a typed date, `exif_timestamp_offset = <loaded>` (`DateCheck`); `file_handlers._save_screenshot_flag` skips a user's category. Each write is atomic and none writes a column from the loaded row, so they are one step here. Without `ScanFix` (up to 1.7.0): `apply_file_position` on the loaded row, `_apply_file_rating`, `extract_date_time`, then `photo.save()` of the whole row |
| `GeoLoad`, `GeoSave` | `apps/backend/api/directory_watcher/processing_jobs.py` -> `photo_location.geolocate_photo`: the position of the loaded row, the geocoder call, then the place, town, search location and Places albums in `transaction.atomic()` with `UPDATE ... WHERE exif_gps_lat, exif_gps_lon = <loaded>`, rolled back when the photo moved meanwhile (`GeoCheck`) |
| `CapLoad` | `apps/backend/api/directory_watcher/processing_jobs.py` `generate_caption_job` (also **Generate caption** in the photo's details, `api/views/photos.py` `GeneratePhotoCaption`): `PhotoCaption.objects.get_or_create(photo=photo)`; the tag job `generate_tag_job` -> `apps/backend/api/search/semantic.py` `generate_photo_tags` takes the same steps for `captions_json["openclip_vitb32"]` |
| `CapMerge`, `CapWrite` | with `CaptionFix` (the code), after the sidecar call, `apps/backend/api/classification/captioning.py` `caption_photo` -> `apps/backend/api/models/photo_caption.py` `PhotoCaption.store_generated_caption` (`store_tags` for the tag job) -> `PhotoCaption.set_captions`: reads the row again (`CapMerge`; with `CaptionLock`, `select_for_update()` inside `transaction.atomic()`, BEGIN IMMEDIATE on SQLite, held until the write), then writes what it read with only `im2txt` changed (`CapWrite`) |
| `CapSave` | without `CaptionFix` (up to 1.7.0): loaded `captions_json` + `im2txt`, `self.save()` |
| `SetRating` | `apps/backend/api/metadata/edits.py` `set_rating`: one UPDATE under the row lock (`FavoriteToggle`) |
| `SetDate` | `edits.py` `set_capture_time`: the typed date with no offset, also the same date again |
| `SetLocation` | `edits.py` `_move_photos`: `bulk_update` of `LOCATION_COLUMNS` with `location_source = "user"` and the new place |
| `CaptionLoad` | `edits.py` `set_caption` -> `_apply_caption`: `get_or_create` |
| `CaptionMerge`, `CaptionWrite` | with `CaptionFix`: `PhotoCaption.apply_user_caption` -> `set_captions`, the read under the row lock (`CaptionLock`) and the write with only `user_caption` changed, like `CapMerge`, `CapWrite` |
| `CaptionSave` | without `CaptionFix` (up to 1.7.0): `apply_user_caption` -> `self.save()` of the loaded dict |

`rating` is in `Photo.LIFECYCLE_FIELDS`: `Photo.save()` without `update_fields` writes it only when the instance changed it (`apps/backend/api/models/photo.py` `_whole_row_fields`). The scan writes the rating only when the file's rating changed, which this model leaves out (`RatingWriteBack` covers it).

The date: `stamp` is `Photo.timestamp` (0: none, the date rules read the file), `off` the `exif_timestamp_offset` (`"dev"`: an upload's device time, `"rule"`: read by a date rule, `"none"`: typed in) and `exif` the `exif_timestamp`. A photo starts with a file date or a device time.

Constants: `Ratings`, `Captions`, `MaxEdits`; `LifecycleGuard` (FALSE is the mutation: no `LIFECYCLE_FIELDS` guard), `ScanFix` (TRUE is the code since #1 was fixed; FALSE is the whole-row save up to 1.7.0), `DateCheck` (`"timestamp_offset"` is the code; `"timestamp"` and `"unconditional"` are mutations), `GeoCheck` (TRUE is the code; FALSE is the unconditional place write up to 1.7.0), `CaptionFix` (TRUE is the code since #3 was fixed: every `captions_json` writer goes through `set_captions`, which merges its keys into the row it read again; FALSE is the whole-dict save up to 1.7.0), `CaptionLock` (TRUE is the code: that read holds the row lock until the write; FALSE is the mutation without `select_for_update` and `atomic()`). The other writers of `captions_json` take the same lock: the scan's description import (`PhotoMetadata._import_description_to_caption` decides under it), "Restore from file" (`edits.revert_all`), the discard of a replaced picture's generated content (`generated_content._discard_generated_captions`) and the write-back's `_remember_file_description`.

Every config uses `Ratings = {0, 3, 5}`, `Captions = {"a", "b"}` and `MaxEdits = 3`. Unless the table says otherwise, `DateCheck = "timestamp_offset"`, `GeoCheck = TRUE` and `CaptionLock = TRUE`.

| Config | ScanFix | CaptionFix | LifecycleGuard | Checks | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|
| RowLostUpdate | TRUE | TRUE | TRUE | all six | fixed model | ok | |
| RowLostUpdateCodeRating | TRUE | TRUE | TRUE | RatingSurvives | current code | ok | |
| RowLostUpdateNoGuard | FALSE | FALSE | FALSE | RatingSurvives | mutation | RatingSurvives | |
| RowLostUpdateScanWholeRowDate | FALSE | FALSE | TRUE | UserDateSurvives | mutation (up to 1.7.0) | UserDateSurvives | |
| RowLostUpdateScanWholeRowLocation | FALSE | FALSE | TRUE | UserLocationSurvives | mutation (up to 1.7.0) | UserLocationSurvives | |
| RowLostUpdateDateUnconditional | TRUE, `DateCheck = "unconditional"` | TRUE | TRUE | UserDateSurvives | mutation | UserDateSurvives | |
| RowLostUpdateDateTimestampOnly | TRUE, `DateCheck = "timestamp"` | TRUE | TRUE | UserDateSurvives | mutation | UserDateSurvives | |
| RowLostUpdateGeoUnconditional | TRUE, `GeoCheck = FALSE` | FALSE | TRUE | PlaceMatchesPosition | mutation (up to 1.7.0) | PlaceMatchesPosition | |
| RowLostUpdateCode_UserDateSurvives | TRUE | TRUE | TRUE | UserDateSurvives | current code | ok | #1 fixed |
| RowLostUpdateCode_UserLocationSurvives | TRUE | TRUE | TRUE | UserLocationSurvives | current code | ok | #1 fixed |
| RowLostUpdateCode_PlaceMatchesPosition | TRUE | TRUE | TRUE | PlaceMatchesPosition | current code | ok | |
| RowLostUpdateCode_UserCaptionSurvives | TRUE | TRUE | TRUE | UserCaptionSurvives | current code | ok | #3 fixed |
| RowLostUpdateCode_GeneratedSurvives | TRUE | TRUE | TRUE | GeneratedSurvives | current code | ok | #3 fixed |
| RowLostUpdateCaptionWholeDict_UserCaptionSurvives | TRUE | FALSE | TRUE | UserCaptionSurvives | mutation (up to 1.7.0) | UserCaptionSurvives | |
| RowLostUpdateCaptionWholeDict_GeneratedSurvives | TRUE | FALSE | TRUE | GeneratedSurvives | mutation (up to 1.7.0) | GeneratedSurvives | |
| RowLostUpdateCaptionNoLock_UserCaptionSurvives | TRUE | TRUE, `CaptionLock = FALSE` | TRUE | UserCaptionSurvives | mutation | UserCaptionSurvives | |
| RowLostUpdateCaptionNoLock_GeneratedSurvives | TRUE | TRUE, `CaptionLock = FALSE` | TRUE | GeneratedSurvives | mutation | GeneratedSurvives | |

- #1 (fixed): up to 1.7.0 the scan's whole-row `photo.save()` wrote back the stale `timestamp` and location columns it loaded, reverting a capture date or location the user set meanwhile. The regression tests are `apps/backend/api/tests/scanning/test_scan_keeps_concurrent_user_edits.py` and `apps/backend/api/tests/places/test_geolocate_keeps_concurrent_moves.py`; the `RowLostUpdateScanWholeRow*`, `RowLostUpdateDate*` and `RowLostUpdateGeoUnconditional` mutations keep the old and the half-way behaviour failing.
- #3 (fixed): up to 1.7.0 `store_generated_caption`, `store_tags` and `apply_user_caption` saved the whole `captions_json` they loaded, so a caption or tag job wiped (or brought back) a user caption typed during its sidecar call, and a user caption save wiped a generated caption stored meanwhile (GeneratedSurvives, the same lost update the other way round). On PostgreSQL READ COMMITTED the second `select_for_update` waits for the first transaction and then reads its commit; on SQLite the IMMEDIATE transaction takes the write lock before the read. The regression tests are `apps/backend/api/tests/metadata/test_caption_jobs_keep_concurrent_edits.py` and, with two connections, `test_caption_lock_postgres.py`; the `RowLostUpdateCaptionWholeDict_*` mutations keep the old behaviour failing, and the `RowLostUpdateCaptionNoLock_*` mutations show that the re-read alone is not enough: without the row lock both promises fail at depth 7.

## FileDate

Promise: a photo without a date of its own is dated by its file and never moves to a later day by itself (`NeverLater`), however often the file is written; a date set by hand is kept (`HandDateWins`), the time the uploading device states wins over the time of the server's copy (`DeviceTimeWins`), and a date in the file's tags wins over both (`TagBeatsFile`).

Last confirmed against the code of the PR that added it (`apps/backend/api/metadata/photo_datetime.py`, `apps/backend/api/metadata/datetime_rules.py`).

| Action | Backend |
|---|---|
| `FileTimeMoves` | ExifTool writes a rating or a name into the file, a copy or a sync program gives it another modified time |
| `TagAppears` | another program writes a date into the file |
| `Scan` | `extract_date_time`: the date set by hand or by the device, else the rules; the last rule reads the modified time, and `_earliest_file_time` keeps the earlier of the two times it read |
| `Reapply` | `reapply_date_rules`, for a photo without a date set by hand; it keeps the earlier time as well |
| `DeviceTime` | `apply_device_timestamp_fallback` in `apps/backend/api/directory_watcher/file_handlers.py`, once after the import of an upload |
| `UserSets` | `set_capture_time` in `apps/backend/api/metadata/edits.py` |

Constants: `KeepsEarliest` (`_earliest_file_time` in a scan), `ReapplyKeeps` (the same when the rules are applied again), `DeviceBeatsFile` (the fallback asks `dated_by_file_time`). Every config uses `Times = {1, 2, 3}` and `MaxSteps = 4`, and checks every property.

| Config | Changed | Kind | Expected |
|---|---|---|---|
| FileDate | | current code | ok |
| FileDateFollowsFile | `KeepsEarliest = FALSE` | mutation | NeverLater |
| FileDateReapplyFollowsFile | `ReapplyKeeps = FALSE` | mutation | NeverLater |
| FileDateDeviceFillsGapsOnly | `DeviceBeatsFile = FALSE` | mutation | DeviceTimeWins |

Not modelled: a list of rules the user changed, and time zones: the code compares instants and reads the kept one in the zone the account has now. `DeviceTime` is one step here; the code reads the row and then saves it.

## WaitingWrite

Promise: an edit is written only into the files of the drive with the photos, never into a file of the same name on another drive (`StrangerUntouched`), and an edit made while that drive is away is written when it is back (`NothingForgotten`, `WrittenWhenBack`). A retry does not turn a photo twice (`WrittenOnce`).

Last confirmed against the code of the PR that added it (`apps/backend/api/photos/right_drive.py`, `apps/backend/api/metadata/waiting_writes.py`).

| Action | Backend |
|---|---|
| `Edit` | `queue_field_write` in `apps/backend/api/metadata/jobs.py`, queued with the commit of the edit |
| `StartTask` | `write_photo_fields`: `_write_each` loads up to 500 photos |
| `StartRetry` | `retry_waiting_writes`: the same, and `_write_waiting` reads the token (`waiting_write`); a turn's row is deleted here |
| `Claim` | `write_holding_file`: `claim_file` reads `WRITTEN_COLUMNS` again |
| `Check` | `refuse_wrong_drive` in `waiting_writes.py` (`on_wrong_drive` in `right_drive.py`) |
| `Write` | `write_metadata`; on a drive that was pulled out meanwhile the write fails and `noticing_a_drive_pulled_out` asks again |
| `Away` | `write_when_back`: the row gets a new token and no failures |
| `Adopt` | `_adopt_written_orientation`: the database takes the turn over that the file has now |
| `Refused` | ExifTool refuses the write: `count_waiting_failure`, for a turn after `wait_again` |
| `End` | `end_waiting`, after the file claim was released |
| `Kill` | the worker dies, the queue gives the task to another one |
| `Sweep` | `write_waiting_edits`, hourly, and at once when the drive watch finds the drive (`write_what_waited_for_the_drive`) |
| `Swap` | somebody changes the drive |

Constants: `Guard` (the drive is checked before the write), `Keeps` (a refused write leaves a row), `Token` (a retry deletes only the row it read), `AwayIsAFailure` (a drive that is away counts as a failed attempt), `GivesUpAfter` (`WAITING_WRITE_MAX_FAILURES`, 2 here and 5 in the code), `MaxFails` (how many retries ExifTool refuses), `ReadsInClaim` (the value is read again in the claim), `Once` (the field is a turn written into the media file, which is not the same when it is written twice), `EndsFirst` (the row is deleted before the write).

Every config uses two workers, `MaxKills = 1`, `MaxFails = 1` and `GivesUpAfter = 2`, except `WaitingWriteTurn` with `MaxKills = 0`.

| Config | MaxEdits | MaxSwaps | Changed | Kind | Expected |
|---|---|---|---|---|---|
| WaitingWrite | 3 | 4 | | current code | ok |
| WaitingWriteNoGuard | 2 | 3 | `Guard = FALSE` | mutation (up to 1.7.0) | StrangerUntouched |
| WaitingWriteDropped | 2 | 3 | `Keeps = FALSE` | mutation (up to 1.7.0) | NothingForgotten |
| WaitingWriteNoToken | 2 | 3 | `Token = FALSE` | mutation | NothingForgotten |
| WaitingWriteAwayIsAFailure | 2 | 3 | `AwayIsAFailure = TRUE` | mutation | NothingForgotten |
| WaitingWriteLoadedBefore | 2 | 3 | `ReadsInClaim = FALSE` | mutation | NothingForgotten |
| WaitingWriteTurn | 2 | 3 | `Once = TRUE`, `EndsFirst = TRUE` | current code, a turn | ok |
| WaitingWriteTurnKilled | 1 | 3 | the same, with a kill | current code, a turn | ok, without `NothingForgotten` and `WrittenWhenBack` |
| WaitingWriteTurnTwice | 1 | 3 | `Once = TRUE`, `EndsFirst = FALSE` | mutation | WrittenOnce |

A turn goes on top of the orientation the file has, so it must not be written twice, and only the database says that the file has it already. A worker killed between the file and the database therefore must not find the row again: it is deleted before the write. Killed before the write, the turn stays in LibrePhotos and out of the file, so the configurations with a kill do not check `NothingForgotten` for it. A turn that landed before a kill is still written twice by its own task delivered again, or by the task of a second turn, as up to 1.7.0: with `Once` only retries are killed, and those configurations have one edit.

What the model leaves out: the sweep's limit of 5000 rows, after which it queues itself for the rows behind the last one; how a drive is recognised (`scanning/ScanOtherDrive` and `scanning/DriveSwitch`), another drive that takes the place of the right one between the check and the end of the write (the check is at most a second old, and one drive is pulled out and the next one mounted in that time), and the setting being turned off, which ends the waiting. Ratings and keywords have their own pending state (`RatingWriteBack`, `FileClaim`): a drive that is away does not count as a failure there either, and their sweeps leave photos on such a drive out.

## SyncFeed

Promise: a committed change or tombstone the client has not received is still ahead of its cursor, so the next request or pass serves it (`NoMissedChange`, `NoMissedTombstone`), and a pass ends with every row and tombstone that was committed when it began (`PassDelivers`). The mobile delta feed and the writers that move `last_modified`: a writer takes its timestamp in Python and its row becomes visible only when its transaction commits.

Last confirmed against the code at 002f132c5 plus the 1.8.0 cursor (`SyncCursor` in `apps/backend/api/views/sync.py`).

| Action | Backend |
|---|---|
| `Begin` | SQLite only, a "txn" writer: BEGIN IMMEDIATE takes the write lock (e.g. `apps/backend/api/metadata/edits.py` `set_capture_times`, `apps/backend/api/editing/renditions.py` `_store`, `render_rendition`) |
| `Stage` | a writer in `BatchWriters` works over many rows before it writes: `classify_media` in `apps/backend/api/directory_watcher/processing_jobs.py`, `SetPhotosCategory.apply` with `auto` in `apps/backend/api/views/photos.py`; before 1.8.0 it stamped `last_modified` on the in-memory row here |
| `Stamp` | `timezone.now()` for `last_modified`: `OwnedQuerySet.bulk_update` (`apps/backend/api/models/scopes.py`) right before the write for a batch writer, `auto_now` pre-save or the `.update()` kwarg in `edits._record`, `edits.set_rating`, `renditions._touch`, `apps/backend/api/sync_signals.py` `_bump_photo_ids`; `DeletionLog.deleted_at` (`apps/backend/api/models/deletion_log.py`, `auto_now_add`) for the writers in `Deleters` |
| `Commit` | COMMIT: the autocommit statement or the end of `transaction.atomic()` |
| `Tick` | time passes; never more than `Lag` past a stamp that has not committed |
| `Pull` | `BaseSyncView.get`: `read_cursor`, `_apply_keyset`, `get_tombstones`, `_resume`; the client stores `resume_cursor` (`apps/mobile/src/sync/remote/applier.ts`) |

Constants: `Writers` (numbers, the keyset tie-break), `TxnWriters` (writers inside an IMMEDIATE transaction; the rest are autocommit `.update()`s whose stamp is taken before they wait for the lock), `Deleters` (writers that log a tombstone), `BatchWriters` (writers whose work between `Stage` and `Stamp` has no time bound), `StampAtWrite` (the stamp of a batch writer is taken at the write, not in `Stage`), `Mode` (`"pg"` or `"sqlite"`), `Design` (`"strict"`: the feed before 1.8.0; `"overlap"`: the 1.8.0 cursor), `PageSize`, `Lag` (stamp to commit plus clock skew between pods, the bound `CURSOR_OVERLAP` assumes), `Skew` (how far behind the server clock a stamp may start), `Overlap` (`CURSOR_OVERLAP`), `AnchorPerPage`, `DistinctStamps`, `MaxPulls`, `MaxTime`.

Every config uses `Writers = {1, 2, 3}`, `Lag = 2`, `MaxPulls = 5`, `MaxTime = 5`, and checks `TypeOK`, `NoMissedChange`, `NoMissedTombstone` and `PassDelivers`.

Every config has `StampAtWrite = TRUE` except SyncFeedEarlyStamp; `BatchWriters` is `{1}` in the overlap configs and `{}` in the strict ones.

| Config | Mode | TxnWriters | Deleters | Design | PageSize | Skew | Overlap | Other | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|---|
| SyncFeedCodePg | "pg" | {2} | {3} | overlap | 1 | 1 | 2 | | current code | ok |
| SyncFeedCodeSqlite | "sqlite" | {2} | {3} | overlap | 1 | 1 | 2 | | current code | ok |
| SyncFeed | "pg" | {2} | {3} | overlap | 2 | 0 | 2 | | current code, two-row pages | ok |
| SyncFeedEarlyStamp | "pg" | {2} | {} | overlap | 1 | 1 | 2 | StampAtWrite FALSE | mutation: a batch writer stamps before its work (Classify Media before 1.8.0) | NoMissedChange |
| SyncFeedSqliteAllTxn | "sqlite" | {1, 2, 3} | {3} | strict | 1 | 0 | 2 | DistinctStamps | the strict keyset when every writer is inside an IMMEDIATE transaction | ok |
| SyncFeedStrictPg | "pg" | {2} | {} | strict | 1 | 1 | 2 | | mutation: the feed before 1.8.0 | NoMissedChange |
| SyncFeedStrictSqlite | "sqlite" | {2} | {} | strict | 1 | 1 | 2 | | mutation: the feed before 1.8.0 | NoMissedChange |
| SyncFeedStrictTombstonePg | "pg" | {2} | {3} | strict | 1 | 1 | 2 | | mutation: the tombstones before 1.8.0 | NoMissedTombstone |
| SyncFeedShortOverlap | "pg" | {2} | {} | overlap | 1 | 1 | 1 | | mutation: an overlap shorter than the lag | NoMissedChange |
| SyncFeedAnchorPerPage | "pg" | {2} | {} | overlap | 1 | 1 | 2 | AnchorPerPage | mutation: the anchor taken on every page | NoMissedChange |

- Finding #2 (fixed in 1.8.0): `last_modified` is stamped in Python before the commit and the keyset was a strict `>`, so a row that committed after a later-stamped row was pulled sat below the client's cursor and was never delivered; the same held for tombstones. The 1.8.0 cursor starts every pass `CURSOR_OVERLAP` before the previous pass's anchor and serves the tombstones logged since then, so a late commit is served again as long as it commits within `CURSOR_OVERLAP` of its stamp. The client applies a row it already has as an upsert by id and a tombstone as a delete, so the overlap is idempotent. A writer must take its stamp when it writes: Classify Media and the reset of a category to auto stamped their in-memory rows and wrote them up to a whole library later, which no overlap covers (SyncFeedEarlyStamp); they now leave the stamp to `bulk_update`. What the model leaves out: a writer whose transaction stays open longer than `CURSOR_OVERLAP` (10 minutes; the SQLite busy timeout is 300 s), and the payload of a row.


## TakeoutZipImport

Promise: streaming a multi-part Google Takeout `.zip` export across restarts and replays never binds a sidecar to the wrong content digest (even when two files share a basename in different folders) and never stores duplicate payloads for identical bytes.

| Action | Code |
|---|---|
| `IngestMedia(p)` | `apps/backend/api/metadata/takeout_zip.py` `process_media_entry`: stores unique SHA-256 payload once in `disk_files` when `DedupeByDigest = TRUE`, records `(series_id, logical_path)` in `source_paths`, and reconciles any pending sidecar |
| `IngestSidecar(s)` | `process_sidecar_entry`: resolves `(series_id, target_path)` via `source_paths` or stages in `pending_sidecars` until its media arrives; idempotent on replay |
| `FinishZip1`, `FinishZip2`, `Restart` | `process_single_zip` + `save_state` / `load_state`: atomic state checkpointing across archive boundaries; `Restart` rolls back uncheckpointed in-progress state to `ckpt_*` while preserving already-written `disk_files` |

| Config | KeyByBasename | DedupeByDigest | Kind | Expected |
|---|---|---|---|---|
| TakeoutZipImport | FALSE | TRUE | current code | ok |
| TakeoutZipImportBasenameCollision | TRUE | TRUE | mutation | invariant (`SidecarsMatchTargetDigest`) |
| TakeoutZipImportNoDedupe | FALSE | FALSE | mutation | invariant (`NoDuplicateDigestPaths`) |

Last confirmed against the POC commit adding `apps/backend/api/metadata/takeout_zip.py`.
