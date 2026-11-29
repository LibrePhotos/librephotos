# uploads

TLA+ models of the upload path: chunked upload staging, the completion that copies and imports the file, the Import Uploads job that counts the imports, and the per-user upload follow-ups.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at a1779aa48.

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

Promise: two completions of the same bytes by one user under two upload ids (a client re-uploading after a timeout, or two devices) make one Photo; every Photo's file is on disk and complete once the requests are over; every Photo was hashed from the whole file; and a client told 200 (imported, duplicated or skipped) has the photo.

| Action | Backend |
|---|---|
| `CheckPhoto` | `apps/backend/api/views/upload.py` `UploadPhotosChunkedComplete.target_path`: `Photo.objects.owned_by(user).holding_content(image_hash)`; with `LockFix` a per-user lock taken here and held to the commit |
| `CheckPath` | `target_path`: `os.path.exists(photo_path)`, then `apps/backend/api/photos/media_files.py` `calculate_hash`; same hash answers "duplicated", a different one picks `<name>_<hash><ext>` (path Q) |
| `CopyCheck` | `UploadPhotosChunkedComplete.copy_and_import`: `copied_here = not os.path.exists(photo_path)` |
| `CopyStart`, `CopyEnd` | `copy_and_import`: `shutil.copyfile` (opens the target with `"wb"`, truncating what is there) |
| `ImpRead` | `import_photo` -> `apps/backend/api/directory_watcher/file_handlers.py` `create_new_image`: `is_valid_media`, `calculate_hash`, `_photo_of_path` (Postgres, READ COMMITTED) |
| `ImpCommit` | `import_photo`: `transaction.atomic()` commits the Photo, `apps/backend/api/jobs/upload_import.py` `attach_upload` and `enqueue_task` |
| `Imp` | SQLite: `ImpRead` and `ImpCommit` as one step (`transaction_mode` IMMEDIATE) |
| `ImpFail` | `import_photo` raises: rollback, `copy_and_import` removes "the copy it made", `apps/backend/chunked_upload/views.py` `ChunkedUploadCompleteView` reopens the upload, the client sees an error |
| `Delete` | `UploadPhotosChunkedComplete.delete_chunked_upload`, then the 200 answer |
| `Crash` | the web process is killed mid-request: the upload stays COMPLETE and the copy stays on disk |
| `Retry` | the client starts over (`apps/mobile/src/sync/upload/worker.ts` `processItem`: `GET /api/exists`, then a new chunked upload and completion) |

Constants: `C` (completions), `SQLite`, `MayFail` (one `import_photo` failure), `MayCrash` (one kill), `MaxReuploads`; switches `LockFix` (the proposed per-user lock from the photo check to the commit) and `StrayFix` (the proposed fix: a file at the path that no Photo holds is imported, not answered "duplicated").

Every config uses `C = {c1, c2}` and `MaxReuploads = 1`.

| Config | SQLite | MayFail | MayCrash | LockFix | StrayFix | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|
| UC_dup_pg | FALSE | FALSE | FALSE | FALSE | FALSE | current code | OnePhotoPerContent | #5 |
| UC_dup_sqlite | TRUE | FALSE | FALSE | FALSE | FALSE | current code | OnePhotoPerContent | #5 |
| UC_hash_pg | FALSE | FALSE | FALSE | FALSE | FALSE | current code | PhotoHashRight | #5 |
| UC_file_fail_pg | FALSE | TRUE | FALSE | FALSE | FALSE | current code | PhotoFileOnDisk | #5 |
| UC_file_fail_sqlite | TRUE | TRUE | FALSE | FALSE | FALSE | current code | PhotoFileOnDisk | #5 |
| UC_success_crash_pg | FALSE | FALSE | TRUE | FALSE | FALSE | current code | NoFalseSuccess | #10 |
| UC_success_crash_sqlite | TRUE | FALSE | TRUE | FALSE | FALSE | current code | NoFalseSuccess | #10 |
| UC_fixed | FALSE | TRUE | TRUE | TRUE | TRUE | fixed model | ok | |
| UC_fixed_sqlite | TRUE | TRUE | TRUE | TRUE | TRUE | fixed model | ok | |
| UC_fixed_broken_nolock | FALSE | TRUE | TRUE | FALSE | TRUE | mutation (fix without the lock) | OnePhotoPerContent | |
| UC_fixed_broken_nostray | FALSE | TRUE | TRUE | TRUE | FALSE | mutation (fix without the stray-file import) | NoFalseSuccess | |

The current-code configs each check one property; the fixed and mutation configs check all four.

- #5: the same bytes completed twice at once make two Photos, or a failing completion `os.remove`s the file the other one committed. UC_hash_pg is the same race seen from the hash: one completion hashes and imports the file while the other's `copyfile` has truncated it, so the Photo's hash is of a partial file.
- #10: a web process killed after the copy and before the import leaves the file on disk with no Photo; the re-upload is answered "duplicated" with `photo_id` None and the photo is never imported.

## UploadImportJob

Promise: one sealed Import Uploads job finishes only once each upload was processed or its task failed for good, a finished job has requested its follow-ups, and the job never stays "processing". Each upload is an `import_uploaded_photo` task of the at-least-once queue; workers are hard-killed (memory limit, OOM, deploy) at any point.

| Action | Backend |
|---|---|
| `Claim` | `apps/backend/api/jobs/store.py` `claim` (QUEUED -> RUNNING, attempts + 1) |
| `Record` | `apps/backend/api/jobs/upload_import.py` `import_uploaded_photo` -> `run_upload_steps`, then `record_upload` -> `apps/backend/api/directory_watcher/utils.py` `update_job_result` (`progress_current + 1`, committed) |
| `FinishCheck` | `utils.py` `finish_job_if_complete`: the conditional UPDATE `finished=True`, committed |
| `Hook` | `utils.py` `_on_job_finished` -> `upload_import.on_import_finished` -> `apps/backend/api/jobs/upload_followups.py` `request_upload_followups` |
| `Ack` | `apps/backend/api/jobs/worker.py` `run_task` -> `store.succeed` deletes the task |
| `Crash` | the worker dies holding the task: `store.requeue_worker` / `store.requeue_expired` -> `store._lost` (requeued, or failed after `MaxAttempts`) |
| `SweepFlip` | `upload_import.sweep_upload_imports` -> `_lost_jobs` (filters `progress_current < progress_target`) -> `_finish_lost`: `finished=True` |
| `SweepHook` | `_finish_lost`: `update_job_result(record_lost)`, `on_import_finished` |
| `SweepCrash` | the worker running the sweep dies; its rerun finds the job finished and returns |

Constants: `Ph` (uploads), `MaxAttempts`, `MaxCrashes`; switches for the proposed fixes `RecordOnce` (count each photo once), `HookInTxn` (request the follow-ups in the transaction that sets `finished`) and `SweepFinishes` (the sweep also finishes a sealed job that reached its target).

Every config uses `Ph = {p1, p2}` and `MaxAttempts = 2`.

| Config | MaxCrashes | RecordOnce | HookInTxn | SweepFinishes | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|
| IJ_early | 1 | FALSE | FALSE | FALSE | current code | NoEarlyFinish | #12 |
| IJ_hook | 1 | FALSE | FALSE | FALSE | current code | FollowupsRequested | #14 |
| IJ_ends | 2 | FALSE | FALSE | FALSE | current code | JobEnds | #15 |
| IJ_fixed | 3 | TRUE | TRUE | TRUE | fixed model | ok | |
| IJ_fixed_broken_norecordonce | 3 | FALSE | TRUE | TRUE | mutation (fix without RecordOnce) | NoEarlyFinish | |
| IJ_fixed_broken_nohooktxn | 3 | TRUE | FALSE | TRUE | mutation (fix without HookInTxn) | FollowupsRequested | |
| IJ_fixed_broken_nosweepfinish | 3 | TRUE | TRUE | FALSE | mutation (fix without SweepFinishes) | JobEnds | |

The current-code configs each check one property; the fixed and mutation configs check all three.

- #12: a task re-run after a kill counts its upload twice, so the job finishes before the other upload was processed.
- #14: a kill after `finished=True` commits and before `on_import_finished` loses the follow-ups.
- #15: a job whose count reached its target with a task lost stays "processing" forever, because the sweep only finishes jobs with `progress_current < progress_target`.

## UploadFollowups

Promise: every follow-up request is covered by a pass that saw `photos_added`, and two runs never do the steps at once. One user's requests from finished import jobs, the debounced schedule, `run_upload_followups` tasks of the at-least-once queue, the `FollowupLease` and the `photos_added` flag.

| Action | Backend |
|---|---|
| `ReqAdd` | `apps/backend/api/jobs/upload_followups.py` `request_upload_followups`: `_states(user).update(photos_added=True)` |
| `ReqMark` | `request_upload_followups`: `FollowupLease.mark_dirty`, else `schedule_upload_followups` (`apps/backend/api/jobs/queue.py` `schedule_once_by`) |
| `Fire` | `apps/backend/api/jobs/scheduler.py` `fire`: the ONCE schedule is deleted and its task queued |
| `Acquire` | `run_upload_followups`: `FollowupLease.acquire`, else `_look_again_when_the_lease_expires` |
| `Take` | `_run_pass` -> `_take_photos_added` (clears the flag before any work) |
| `Steps` | `_run_pass`: `FOLLOWUP_STEPS` (`rebuild_similarity_index` needs `photos_added`), then `lease.renew()` |
| `Release` | `FollowupLease.release`: `_free`, else `_go_again`, else schedule now |
| `Crash` | the worker dies mid-run: the task is queued again (`apps/backend/api/jobs/store.py` `_lost`); the lease stays held until it expires |
| `Expire` | `LEASE` (15 min) passes without a renew: the holder is dead, or (`SlowExpire`) one step ran longer than the lease without a heartbeat |

Constants: `Req` (requests), `Tasks` (task deliveries), `MaxCrashes`; `SlowExpire` (a live run's lease may expire mid-step), `TakeAtEnd` (the proposed fix: clear `photos_added` only once the pass is through), `FreeIgnoresDirty` (mutation: `_free` without its `dirty=False` condition).

Every config uses `Req = {q1, q2}` and `Tasks = {t1, t2, t3, t4}`.

| Config | MaxCrashes | SlowExpire | TakeAtEnd | FreeIgnoresDirty | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|
| FU_nocrash | 0 | FALSE | FALSE | FALSE | current code, no crashes | ok | |
| FU_crash | 1 | FALSE | FALSE | FALSE | current code | EveryRequestCovered | #19 |
| FU_slow | 0 | TRUE | FALSE | FALSE | current code, slow step | OneRunAtATime | unnumbered lead: step outlasts the lease |
| FU_fixed | 1 | FALSE | TRUE | FALSE | fixed model | ok | |
| FU_nocrash_broken_freeignoresdirty | 0 | FALSE | FALSE | TRUE | mutation | EveryRequestCovered | |

FU_slow checks only `OneRunAtATime`; the others check both properties.

- #19: a pass killed after `_take_photos_added` loses `photos_added`, so the rerun skips `rebuild_similarity_index` and the new photos stay out of the similarity index.
- Step outlasts the lease: `rebuild_similarity_index`, `cluster_new_faces` and `extract_text` do not call `run.heartbeat`; one that runs longer than `LEASE` lets the lease expire, and a run queued meanwhile acquires it and does the steps while the first is still in them. `_run_pass` notices only after the step, at `lease.renew()`.
