# uploads

TLA+ models of the upload path: chunked upload staging, the completion that copies and imports the file, the Import Uploads job that counts the imports, and the per-user upload follow-ups.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 2aff491a0, UploadImportJob and UploadFollowups with the fix for findings 12, 14, 15, 19 and 24.

## ChunkedUpload

Promise: every byte below the offset the server answers is on disk once no request is writing, so a client that follows the answered offset can always finish the upload. One staged upload of `N` chunks; requests for any chunk arrive at any time, again and in parallel (client retries, parallel senders); a write may fail and a web process may be killed mid-request. Chunk 1 is written by `write_first_chunk` before the model starts.

| Action | Backend |
|---|---|
| `Send` | `apps/backend/chunked_upload/views.py` `ChunkedUploadView._post` -> `get_chunked_upload`, `check_chunk` (the row's offset must equal the chunk's start) |
| `Claim` | `ChunkedUploadView.write_next_chunk` -> `apps/backend/chunked_upload/models.py` `claim_chunk` (conditional UPDATE `offset` start -> end where `status=UPLOADING`); with `ClaimInTxn` inside the `transaction.atomic()` that also writes, holding the row (PostgreSQL) or the database (SQLite IMMEDIATE) until the commit |
| `Write` | `models.py` `write_chunk` (`open(path, "r+b")`, seek, write); with `ClaimInTxn` the commit that makes the new offset visible |
| `WriteFail` | `write_chunk` raises: with `ClaimInTxn` the transaction rolls the claim back; before the fix `give_back_chunk` (conditional on `offset` still = end) |
| `Kill` | the web process dies mid-request: no except block runs; with `ClaimInTxn` the database rolls the open transaction back |
| `Complete` | `ChunkedUploadCompleteView._post`: `claim_completion`, `md5_check`, `reopen` on a mismatch |

Constants: `N` (chunks), `MaxFaults` (write failures plus kills), `ClaimInTxn` (the code since the fix: claim and write in one transaction), `WriteFirst` (an alternative fix: write the bytes, then claim).

| Config | N | MaxFaults | ClaimInTxn | WriteFirst | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|
| CU_current | 3 | 2 | TRUE | FALSE | current code | ok | #20 (fixed) |
| CU_broken_claimoutsidetxn | 3 | 2 | FALSE | FALSE | mutation (the code before the fix) | OffsetCoversBytes | |
| CU_nofault | 3 | 0 | FALSE | FALSE | code before the fix, no faults | ok | |
| CU_fixed_writefirst | 3 | 2 | FALSE | TRUE | model of the alternative fix | ok | |

- #20 (fixed): the chunk was claimed in its own statement before it was written, so a kill between the claim and the write left a hole below the offset and the upload could never complete. The claim now commits with the write.

## UploadComplete

Promise: two completions of the same bytes under two upload ids make one Photo per user. That holds for one user (a client re-uploading after a timeout, or two devices) and for two users whose uploads land in one folder (the same scan directory and no upload folder of their own). Every Photo's file is on disk and complete once the requests are over, and every Photo was hashed from the whole file. A client told 200 (imported, duplicated or skipped) has its photo. No name in the library ever holds a truncated copy, and a file with other bytes is never replaced.

| Action | Backend |
|---|---|
| `CheckPhoto` | `apps/backend/api/views/upload.py` `UploadPhotosChunkedComplete.publish_and_import`: `apps/backend/api/photos/upload_copies.py` `hold_uploads(folder)`, the first statement in the transaction (`LockFix`: `pg_advisory_xact_lock` keyed by the folder's real path, held to the commit or rollback; on SQLite the IMMEDIATE write lock of the transaction), then `existing_photo` (`holding_content(image_hash)`, the owner's photos, a fresh READ COMMITTED snapshot after the lock) |
| `CheckPath` | with `LinkPublish`: `upload_copies.publish` walks `upload_copies.candidate_names`: `<name>`, `<name>_<hash><ext>`, `<name>_<hash>_1<ext>` up to `_1000`, then one `<name>_<hash>_<random token><ext>` (P, then the owner's Q and R: the hash is md5 plus the owner's id). With no usable name left (`NoFreeName`) the completion answers 409 and deletes the staged upload; the client may upload again. A name whose file has another size is passed by without hashing it. A free name takes the temporary copy (`stage_beside`, made before the lock): `os.link` (`Publish = "link"`), or, where there are no hard links, `open(path, "xb")` to reserve it and `os.replace` (`"rename"`). A name holding the same bytes is imported in place (`StrayFix`); any other file is passed by. Before the fix, `target_path`: `os.path.exists(photo_path)`, then `calculate_hash`; same hash answered "duplicated", a different one picked `<name>_<hash><ext>` |
| `Fill` | the second step of `"rename"` (`os.replace`), or of the `"stream"` mutation (the first fallback, which copied into the reserved name) |
| `CopyCheck` | before the fix, `copy_and_import`: `copied_here = not os.path.exists(photo_path)` |
| `CopyStart`, `CopyEnd` | before the fix, `copy_and_import`: `shutil.copyfile` (opens the target with `"wb"`, truncating what is there) |
| `ImpRead` | `import_photo` -> `apps/backend/api/directory_watcher/file_handlers.py` `create_new_image`: `is_valid_media`, `calculate_hash`, `_photo_of_path` (the owner's photos; Postgres, READ COMMITTED) |
| `ImpCommit` | `import_photo`: `transaction.atomic()` commits the Photo, `apps/backend/api/jobs/upload_import.py` `attach_upload` and `enqueue_task`; the lock goes with the commit (`ReleaseAtCommit`) |
| `Imp` | SQLite: `ImpRead` and `ImpCommit` as one step (`transaction_mode` IMMEDIATE) |
| `ImpFail` | `import_photo` raises: its savepoint rolls back. `upload_copies.discard_unheld` removes a file this request put there that no committed Photo of any owner holds (before the fix: "the copy it made"). `apps/backend/chunked_upload/views.py` `ChunkedUploadCompleteView` reopens the upload, and the client sees an error |
| `Delete` | `UploadPhotosChunkedComplete.delete_chunked_upload`, then the 200 answer |
| `Crash` | the web process is killed mid-request: the upload stays COMPLETE and the copy stays on disk; the database ends the session, which frees its locks |
| `Retry` | the client starts over (`apps/mobile/src/sync/upload/worker.ts` `processItem`: `GET /api/exists`, then a new chunked upload and completion) |

Constants:

- `C` (completions), `SQLite`, `MayFail` (one `import_photo` failure), `MayCrash` (one kill), `MaxReuploads`.
- Switches for the fix: `LockFix` (the lock from the photo check to the commit), `StrayFix` (a file at the name that holds the same bytes is imported, not answered "duplicated") and `LinkPublish` (the code since the fix: the copy is published under the lock without replacing anything, and only a file this request put there is removed).
- Scenarios: `SharedRoot` (the second completion is another user's, into the same folder), `LockByFolder` (the lock is the folder's, as in the code, rather than the user's; SQLite's lock is one for the whole database either way), `ForeignP` (`<name>` holds other bytes before the uploads start), `Publish` (`"link"`, `"rename"`, or the `"stream"` mutation), `ReleaseAtCommit` (FALSE: the mutation of a lock that outlives its commit) and `NamesTaken` (every name of the first user holds other bytes, so there is no free name).

`Next` stutters once every completion is over (`Done`), and every config sets `CHECK_DEADLOCK TRUE`: a state where a completion can never go on (a lock nobody releases) is a deadlock, not a pass.

Every config uses `C = {c1, c2}` and `MaxReuploads = 1`. Unless the table says otherwise, `SharedRoot = FALSE`, `LockByFolder = TRUE`, `ForeignP = FALSE`, `Publish = "link"`, `ReleaseAtCommit = TRUE` and `NamesTaken = FALSE`.

| Config | SQLite | MayFail | MayCrash | LockFix | StrayFix | LinkPublish | Other | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|---|---|
| UC_dup_pg | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | | current code | ok | #5 (fixed) |
| UC_dup_sqlite | TRUE | FALSE | FALSE | TRUE | TRUE | TRUE | | current code | ok | #5 (fixed) |
| UC_hash_pg | FALSE | FALSE | FALSE | TRUE | TRUE | TRUE | | current code | ok | #5 (fixed) |
| UC_file_fail_pg | FALSE | TRUE | FALSE | TRUE | TRUE | TRUE | | current code | ok | #5 (fixed) |
| UC_file_fail_sqlite | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | | current code | ok | #5 (fixed) |
| UC_success_crash_pg | FALSE | FALSE | TRUE | TRUE | TRUE | TRUE | | current code | ok | #10 (fixed) |
| UC_success_crash_sqlite | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | | current code | ok | #10 (fixed) |
| UC_code | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | | current code | ok | |
| UC_code_sqlite | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | | current code | ok | |
| UC_code_foreign | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | ForeignP | current code, other bytes at the name | ok | V5 #1 upload part (fixed) |
| UC_code_rename | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | ForeignP, `"rename"` | current code without hard links | ok | |
| UC_code_rename_sqlite | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | ForeignP, `"rename"` | current code without hard links | ok | |
| UC_code_shared | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | SharedRoot | current code, two users in one folder | ok | |
| UC_code_shared_sqlite | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | SharedRoot | current code, two users in one folder | ok | |
| UC_code_shared_foreign | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | SharedRoot, ForeignP | current code, two users, other bytes at the name, each user's own hashed names | ok | |
| UC_code_shared_foreign_sqlite | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | SharedRoot, ForeignP | the same on SQLite | ok | |
| UC_code_no_free_name | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | NamesTaken | current code, no free name: the 409 that deletes the staged upload | ok | |
| UC_code_no_free_name_sqlite | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | NamesTaken | the same on SQLite | ok | |
| UC_code_broken_nolock | FALSE | TRUE | TRUE | FALSE | TRUE | TRUE | | mutation (the code without the lock) | OnePhotoPerContent | |
| UC_code_broken_nostray | FALSE | TRUE | TRUE | TRUE | FALSE | TRUE | | mutation (the code without the in-place import) | NoFalseSuccess | |
| UC_code_broken_userlock | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | SharedRoot, LockByFolder FALSE | mutation (a per-user lock) | PhotoFileOnDisk | |
| UC_code_broken_stream | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | `"stream"` | mutation (copy into the reserved name under the lock) | NoTruncatedFile | |
| UC_code_broken_neverrelease | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | ReleaseAtCommit FALSE | mutation (the lock outlives the commit) | deadlock | |
| UC_old | FALSE | TRUE | TRUE | FALSE | FALSE | FALSE | | mutation (the code before the fix) | NoFalseSuccess | |
| UC_fixed | FALSE | TRUE | TRUE | TRUE | TRUE | FALSE | | model of the first proposed fix (copy in place) | ok | |
| UC_fixed_sqlite | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | | model of the first proposed fix (copy in place) | ok | |
| UC_fixed_broken_nolock | FALSE | TRUE | TRUE | FALSE | TRUE | FALSE | | mutation (that fix without the lock) | OnePhotoPerContent | |
| UC_fixed_broken_nostray | FALSE | TRUE | TRUE | TRUE | FALSE | FALSE | | mutation (that fix without the stray-file import) | NoFalseSuccess | |

Which properties each config checks:

- `UC_dup_*`, `UC_hash_pg`, `UC_file_fail_*` and `UC_success_crash_*` check the one property their finding broke.
- `UC_code_broken_userlock` checks `PhotoFileOnDisk`, the property finding 4 of the review is about.
- The other `UC_code*` configs check all four properties, plus `NoTruncatedFile` and `ForeignKept`.
- `UC_old` and the `UC_fixed*` configs check the four.

Findings:

- #5 (fixed): the same bytes completed twice at once made two Photos, or a failing completion `os.remove`d the file the other one committed. UC_hash_pg is the same race seen from the hash: one completion hashes and imports the file while the other's `copyfile` has truncated it, so the Photo's hash is of a partial file.
- #10 (fixed): a web process killed after the copy and before the import left the file on disk with no Photo; the re-upload was answered "duplicated" with `photo_id` None and the photo was never imported. The file is now imported in place.
- Outside the models: in 1.7.0 every completion that sent a device date failed at `enqueue_task`, because the queue cannot encode a `CaptureTime`. The models take `enqueue_task` as a step that succeeds or, with `MayFail`, fails once, so a call that can never succeed is invisible to them. `test_upload_device_time_queue.py` sends both clients' dates through the real queue, and the `Queueable` type on the `enqueue_*` functions lets mypy refuse such an argument. The interleavings are unchanged. `legacy_import` turns the `CaptureTime` of an upload that waited in django-q during an upgrade into the same plain values; 1.7.0 dropped that task.
- Two users in one upload folder, with a per-user lock (`UC_code_broken_userlock`):
  1. A links `<name>`.
  2. B imports the same bytes in place.
  3. A's import fails, and A's `discard_unheld` cannot see B's uncommitted Photo, so it removes the file.
  4. B commits a Photo with no file.

  The lock is therefore the folder's.
- A fallback that copies into the reserved name under the lock (`UC_code_broken_stream`) shows a truncated file to scans, and a kill leaves it there. The code renames the finished copy in instead.

## UploadLeftovers

Promise: the hourly sweep never removes a file of a completion that is still running, however long the computer slept (`NoLiveSwept`), never removes the file a File row holds (`PhotoFileKept`), and nothing a killed completion left stays for good (`LeftoversGo`). Two completions into one upload folder, each at a name of its own (UploadComplete models the names they share); the web process may be killed at any step, and the computer may sleep for longer than `LEFTOVER_AGE_SECONDS`.

| Action | Backend |
|---|---|
| `Claim` | `apps/backend/chunked_upload/models.py` `claim_completion`: UPLOADING -> COMPLETE in a conditional UPDATE of its own, committed before the completion writes anything to the folder |
| `Stage` | `apps/backend/api/views/upload.py` `copy_and_import` -> `apps/backend/api/photos/no_replace.py` `stage_beside`: the hidden `.upload-*.part` copy |
| `Link` | `apps/backend/api/photos/upload_copies.py` `publish` -> `no_replace.place`: `os.link` (`Publish = "link"`) |
| `Reserve`, `Replace` | `no_replace._reserve_and_replace` where there are no hard links (`Publish = "rename"`): `open(name, "xb")`, then `os.replace` moves the copy onto the empty file |
| `Lost` | `os.link` or `os.replace` finds the copy gone: `_reserve_and_replace` removes the reserved name, `ChunkedUploadCompleteView._post` reopens the upload |
| `Commit` | the transaction of `publish_and_import` that writes the File row (`import_photo`) |
| `Discard` | the `finally` of `copy_and_import`: `discard(temporary)` |
| `Finish` | `delete_chunked_upload`: the row is gone |
| `Kill` | the web process dies: no `finally` runs, the row stays COMPLETE and the files stay |
| `Expire` | `apps/backend/chunked_upload/cleanup.py` `delete_expired_uploads` deletes the row of a killed completion a day later |
| `Age` | `LEFTOVER_AGE_SECONDS` (6 h) pass for the files nobody works on anymore |
| `Sleep` | the computer sleeps for longer than that, so the files of a running completion look old too |
| `List` | `apps/backend/api/photos/upload_leftovers.py` `_leftovers`: the `.upload-*.part` files, and the empty files no File row holds, whose `st_mtime` and `st_ctime` are both older than `LEFTOVER_AGE_SECONDS` |
| `Ask` | `_sweep_folder` -> `_completing`, after the listing: a COMPLETE upload of a user of the folder leaves the folder for the next run |
| `Remove`, `Removed` | `_remove`, one listed file at a time while completions run on: it looks at the file again with `_is_leftover` and removes it if it is still a leftover |
| `Check`, `ListRemove` | the mutation `CheckFirst`: `_completing` asked before the files are listed |

Constants: `C` (completions), `Publish`, `MaxKills`, `MaxSleeps`, and the switches `Sweeps` (FALSE: the code before this sweep), `CheckCompleting` (FALSE: by age alone), `CheckFirst` (TRUE: ask for COMPLETE uploads before listing) and `Recheck` (FALSE: remove what was listed without looking again).

Every config uses `C = {c1, c2}`, `MaxKills = 2` and `MaxSleeps = 1`.

| Config | Publish | Sweeps | CheckCompleting | CheckFirst | Recheck | Kind | Expected |
|---|---|---|---|---|---|---|---|
| UL_code | link | TRUE | TRUE | FALSE | TRUE | current code | ok |
| UL_code_rename | rename | TRUE | TRUE | FALSE | TRUE | current code without hard links | ok |
| UL_broken_nosweep | link | FALSE | TRUE | FALSE | TRUE | mutation (the code before the sweep) | LeftoversGo |
| UL_broken_agealone | link | TRUE | FALSE | FALSE | TRUE | mutation (the sweep by age alone) | NoLiveSwept |
| UL_broken_checkfirst | link | TRUE | TRUE | TRUE | TRUE | mutation (`_completing` before `_leftovers`) | NoLiveSwept |
| UL_broken_norecheck | rename | TRUE | TRUE | FALSE | FALSE | mutation (no second look before `os.remove`) | PhotoFileKept |

The `UL_code*` configs check all three properties, each mutation the one it breaks.

- By age alone (`UL_broken_agealone`): a completion stages its copy, the computer sleeps for more than six hours, and the sweep removes the copy the completion is about to publish. The completion fails and the client sends the file again. The copy is made before the folder lock is taken, so taking `hold_uploads` in the sweep would not keep it either: a COMPLETE upload of a user of the folder is what tells the sweep that a completion still runs.
- Asking first (`UL_broken_checkfirst`): the sweep finds no COMPLETE upload, a completion claims and stages, the computer sleeps, and the sweep lists and removes the new copy. Listed first, a file of a running completion was made after that completion's row turned COMPLETE, so the check that follows still sees the row.
- Without the second look (`UL_broken_norecheck`): on a file system without hard links the sweep lists a reserved empty name that looks old after a sleep; the completion moves its copy onto it, commits and finishes, and the sweep removes the photo's file.
- In this model the age is not needed for the promises: the COMPLETE check alone keeps the files of a running completion. The code keeps it, as the issue asks, as a margin for what the model leaves out.

Left out: the move of a photo into the upload folder (`api/photos/files.py`), which on a file system without hard links reserves an empty name there too, recorded in its journal: a killed move's placeholder that the sweep removes first leaves `finish_pending_moves` the same state it reaches by removing the placeholder itself, and a running move's only after the computer slept for more than six hours between the reservation and its `os.replace`. A completion whose upload folder changed while it ran (an admin set another upload folder), whose files then lie in a folder whose users no longer include its owner, so only the age keeps them. A computer that sleeps for longer than `CHUNKED_UPLOAD_EXPIRATION_DELTA` (a day) in the middle of a completion: `delete_expired_uploads` deletes the upload under it, so the completion answers an error whether or not the sweep runs, and the client's retry ends with the photo in the library. An exception in the middle of a completion: the code removes its own files then (`discard`, `_reserve_and_replace`), leaving at most a reserved name whose removal failed, which the sweep removes like a killed completion's.

## UploadImportJob

Promise: one sealed Import Uploads job finishes only once each upload was processed or its task failed for good, a finished job has requested its follow-ups, and the job never stays "processing". Each upload is an `import_uploaded_photo` task of the at-least-once queue; workers are hard-killed (memory limit, OOM, deploy) at any point.

| Action | Backend |
|---|---|
| `Claim` | `apps/backend/api/jobs/store.py` `claim` (QUEUED -> RUNNING, attempts + 1) |
| `Record` | `apps/backend/api/jobs/upload_import.py` `import_uploaded_photo` -> `run_upload_steps`, then `record_upload`: in one transaction `apps/backend/api/directory_watcher/utils.py` `first_count` (the upload's `CountedJobItem`, `item_key("upload", photo_id, path)`, unique per job; with `RecordOnce`) and `update_job_result` (`progress_current + 1`) |
| `FinishCheck` | `utils.py` `finish_job_if_complete`: the conditional UPDATE `finished=True`; with `HookInTxn` its transaction also runs `_FINISH_HOOKS_IN_TRANSACTION` (`upload_import.on_import_finished` -> `apps/backend/api/jobs/upload_followups.py` `request_upload_followups`) |
| `Hook` | before the fix: `utils.py` `_on_job_finished` -> `on_import_finished` after the commit |
| `Ack` | `apps/backend/api/jobs/worker.py` `run_task` -> `store.succeed` deletes the task |
| `Crash` | the worker dies holding the task: `store.requeue_worker` / `store.requeue_expired` -> `store._lost` (requeued, or failed after `MaxAttempts`) |
| `SweepFlip` | `upload_import.sweep_upload_imports` -> `_lost_jobs` (`progress_current < progress_target`, no task waiting or held) -> `_finish_lost`: `finished=True` while still short of the target; with `HookInTxn` the lost count and `on_import_finished` commit with it |
| `SweepFinish` | with `SweepFinishes`: `sweep_upload_imports` -> `_counted_jobs` (sealed, unfinished, `progress_current >= progress_target`) -> `finish_job_if_complete` |
| `SweepHook` | before the fix: `_finish_lost`: `update_job_result(record_lost)`, `on_import_finished` after the commit |
| `SweepCrash` | the worker running the sweep dies; its rerun finds the job finished and returns |
| `FinishFail` | with `HookFails`: the follow-up request raises inside the finishing transaction, which rolls back; the task raises and the queue retries it |
| `StartFailing`, `Recover` | the request starts failing (a database error that is not a lock conflict) and may recover; a lock conflict (`_is_lock_conflict`) is retried by every sweep and never counted, so it is a failure that recovers |
| `GiveUpFinish` | with `GiveUp`: `_attempt_finish` -> `_FinishFailure.record` once the job has failed to finish for `FINISH_GIVE_UP_AFTER` (6 h, abstracted away): `finished=True` with the error and the lost count, without the request |
| `BestEffort` | `_request_followups_anyway`: one `on_import_finished` after that commit, which succeeds only once the request works again |

Constants: `Ph` (uploads), `MaxAttempts`, `MaxCrashes`; the switches of the fix, all on in the code: `RecordOnce` (count each photo once), `HookInTxn` (request the follow-ups in the transaction that sets `finished`) and `SweepFinishes` (the sweep also finishes a sealed job that reached its target); `SharedPhoto` (the two uploads make one Photo: a RAW or a Live Photo video that `create_new_image` adopts into the image uploaded first, so both tasks carry one `photo_id` and two paths) and `KeyByUpload` (the count is keyed by the upload, photo id and path; FALSE is the mutation that keys it by the photo alone); `HookFails` (the follow-up request may fail and recover) and `GiveUp` (the code: a job that keeps failing is finished after `FINISH_GIVE_UP_AFTER`).

Every config uses `Ph = {p1, p2}` and `MaxAttempts = 2`; unless the table says otherwise, `SharedPhoto = FALSE`, `KeyByUpload = TRUE`, `HookFails = FALSE` and `GiveUp = TRUE`.

| Config | MaxCrashes | RecordOnce | HookInTxn | SweepFinishes | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|
| IJ_early | 1 | TRUE | TRUE | TRUE | current code | ok | #12 (fixed) |
| IJ_hook | 1 | TRUE | TRUE | TRUE | current code | ok | #14 (fixed) |
| IJ_ends | 2 | TRUE | TRUE | TRUE | current code | ok | #15 (fixed) |
| IJ_fixed | 3 | TRUE | TRUE | TRUE | current code, every property | ok | |
| IJ_fixed_broken_norecordonce | 3 | FALSE | TRUE | TRUE | mutation (without RecordOnce, as before the fix) | NoEarlyFinish | |
| IJ_fixed_broken_nohooktxn | 3 | TRUE | FALSE | TRUE | mutation (without HookInTxn, as before the fix) | FollowupsRequested | |
| IJ_fixed_broken_nosweepfinish | 3 | TRUE | TRUE | FALSE | mutation (without SweepFinishes, as before the fix) | JobEnds | |
| IJ_shared | 3 | TRUE | TRUE | TRUE | current code, two uploads of one Photo (SharedPhoto) | ok | |
| IJ_shared_broken_perphoto | 3 | TRUE | TRUE | TRUE | mutation (SharedPhoto, KeyByUpload FALSE: the count keyed by the photo) | AllProcessedCounted | |
| IJ_hookfails | 1 | TRUE | TRUE | TRUE | current code, the follow-up request may fail (HookFails) | ok | |
| IJ_hookfails_broken_nogiveup | 1 | TRUE | TRUE | TRUE | mutation (HookFails, GiveUp FALSE) | JobEnds | |

IJ_early, IJ_hook and IJ_ends each check the one property their finding broke; the others check all three and `AllProcessedCounted` (once every upload was processed, the count has reached the target). The `IJ_hookfails*` configs check `FollowupsRequestedUnlessGivenUp` instead of `FollowupsRequested`: the request after a give-up is best effort, so a job given up while the request still fails has none, and the user's next import job requests them again.

- #12 (fixed): a task re-run after a kill counted its upload twice, so the job finished before the other upload was processed. Each upload is now counted once per job, keyed by its photo and its path: a RAW or a Live Photo video shares the photo of its image but is an upload of its own.
- #14 (fixed): a kill after `finished=True` committed and before `on_import_finished` lost the follow-ups. The request now commits with `finished`, in the task and in the sweep.
- #15 (fixed): a job whose count reached its target with a task lost stayed "processing" forever, because the sweep only finished jobs with `progress_current < progress_target`. The sweep now finishes a sealed job that reached its target.

## UploadFollowups

Promise: every follow-up request is covered by a pass that saw `photos_added`, and two runs never do the steps at once. One user's requests from finished import jobs, the debounced schedule, `run_upload_followups` tasks of the at-least-once queue, the `FollowupLease` and the `photos_added` flag.

| Action | Backend |
|---|---|
| `ReqAdd` | `apps/backend/api/jobs/upload_followups.py` `request_upload_followups`: `photos_added=True`, `photos_added_requests + 1` |
| `ReqMark` | `request_upload_followups`: `FollowupLease.mark_dirty`, else `schedule_upload_followups` (`apps/backend/api/jobs/queue.py` `schedule_once_by`) |
| `Fire` | `apps/backend/api/jobs/scheduler.py` `fire`: the ONCE schedule is deleted and its task queued |
| `Acquire` | `run_upload_followups`: `FollowupLease.acquire`, else `_look_again_when_the_lease_expires` |
| `Take` | `_run_pass` -> `_photos_added` reads `photos_added` and `photos_added_requests` (before the fix `_take_photos_added` cleared the flag here) |
| `Steps` | `_run_pass`: `FOLLOWUP_STEPS` (`rebuild_similarity_index` needs `photos_added`), `lease.renew()` after each, then `FollowupLease.clear_photos_added`: the conditional UPDATE `photos_added=False` while the lease is held and `photos_added_requests` is what the pass read |
| `Release` | `FollowupLease.release`: `_free`, else `_go_again`, else schedule now |
| `Crash` | the worker dies mid-run: the task is queued again (`apps/backend/api/jobs/store.py` `_lost`); the lease stays held until it expires |
| `Expire` | `LEASE` (15 min) passes without a renew: the holder is dead, or (`SlowExpire` without `Heartbeat`) one step ran longer than the lease |

Constants: `Req` (requests), `Tasks` (task deliveries), `MaxCrashes`; `SlowExpire` (one step may run longer than the lease); `Heartbeat` (the code since the fix: every step renews the lease between its sidecar requests, `apps/backend/api/search/similarity.py` `build_image_similarity_index` after each page, and those requests' timeouts in `apps/backend/api/runtime/http_timeouts.py` are far below `LEASE`, so a live run's lease does not expire); `TakeAtEnd` (the code since the fix: `photos_added` is cleared only once the pass is through); and the mutations `ClearIgnoresRequests` (cleared without comparing `photos_added_requests`) and `FreeIgnoresDirty` (`_free` without its `dirty=False` condition).

Every config uses `Req = {q1, q2}` and `Tasks = {t1, t2, t3, t4}`.

| Config | MaxCrashes | SlowExpire | Heartbeat | TakeAtEnd | Mutation | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|
| FU_nocrash | 0 | FALSE | TRUE | TRUE | | current code, no crashes | ok | |
| FU_crash | 1 | FALSE | TRUE | TRUE | | current code | ok | #19 (fixed) |
| FU_slow | 0 | TRUE | TRUE | TRUE | | current code, slow step | ok | #24 (fixed) |
| FU_crash_broken_takeatstart | 1 | FALSE | TRUE | FALSE | | mutation (the flag cleared before the steps, as before the fix) | EveryRequestCovered | |
| FU_nocrash_broken_clearignoresrequests | 0 | FALSE | TRUE | TRUE | ClearIgnoresRequests | mutation | EveryRequestCovered | |
| FU_slow_broken_noheartbeat | 0 | TRUE | FALSE | TRUE | | mutation (a step without a heartbeat, as before the fix) | OneRunAtATime | |
| FU_nocrash_broken_freeignoresdirty | 0 | FALSE | TRUE | TRUE | FreeIgnoresDirty | mutation | EveryRequestCovered | |

FU_slow and FU_slow_broken_noheartbeat check only `OneRunAtATime`; the others check both properties.

- #19 (fixed): a pass killed after `_take_photos_added` lost `photos_added`, so the rerun skipped `rebuild_similarity_index` and the new photos stayed out of the similarity index. The flag is now cleared at the end of the pass, and only when no request came in meanwhile (`photos_added_requests`, migration 0266): a request during the pass keeps it for the next one.
- #24 (fixed): `rebuild_similarity_index` did not call `run.heartbeat`; a rebuild longer than `LEASE` let the lease expire, and a run queued meanwhile acquired it and did the steps while the first was still in them. The rebuild now renews the lease after every page, in the follow-ups and in the embedding job.

## Needs no model

- **An upload folder LibrePhotos may not write to, or a full disk** (`_writing_to_library` in `apps/backend/api/views/upload.py`): a refused write (`EACCES`, `EPERM`, `EROFS`) at `os.makedirs`, `stage_beside` or `publish` answers 503 `library_not_writable`, a full disk 507 `insufficient_storage`; up to 1.7.0 both were a 500. Only the answer changed. The steps are those of a write failure before: the exception leaves `publish_and_import` before `delete_chunked_upload`, its transaction rolls back, `copy_and_import` discards the temporary copy, and the staged upload stays for the next completion, as `ImpFail` in UploadComplete. Both answers are 5xx, so the mobile outbox retries them as it retried the 500.
