# scanning

TLA+ models of the scan: grouping exact copies into Photos, the missing-files check, and the sidecar watchdog lease.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at a1779aa48.

## GroupRace

Promise: a file on disk maps to at most one Photo, and once every task for it has finished, the Photo holding it has it as its main file (so it gets thumbnails and metadata and shows up). Two scan tasks process two file groups whose files are exact copies (`IMG_1.jpg` and `IMG_1 (1).jpg`): both get the same File row and both group it into a Photo. `group_files_into_photo` runs in autocommit, and a worker can be killed between any two statements; the task then runs again from the start.

| Action | Backend |
|---|---|
| `CreateFile` | `apps/backend/api/directory_watcher/file_handlers.py` `create_file_record` -> `apps/backend/api/photos/media_files.py` `get_or_create_file` (one File row, pk = content hash) |
| `Lookup` | `file_handlers.group_files_into_photo`: the three lookups (by `main_file`, by `main_file__in`/`files__in`, by `image_hash`) |
| `Adopt` | `file_handlers._adopt_files_into_photo`: `files.add`, then returns when the Photo has no main file |
| `Insert` | `group_files_into_photo`: `photo.save()`, the INSERT, visible to other workers at once |
| `AddFiles` | `group_files_into_photo`: `photo.files.add(f)` |
| `SetMain` | `group_files_into_photo`: `photo.main_file = main_file; photo.save(update_fields=[...])` |
| `LockedGroup` | the proposed fix: lookup, create and main file in one transaction that locks the File row first |
| `Crash` | a hard kill between two statements; the task lease hands the task out again (`handle_file_group` restarts) |

Constants: `Workers`, `MaxPhotos`, `MaxCrashes`; switches `Locked` (the fix: one locked transaction) and `FixAdopt` (the second fix: `_adopt_files_into_photo` also sets a missing main file).

| Config | Workers | MaxPhotos | MaxCrashes | Locked | FixAdopt | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|
| GroupRace | {w1, w2} | 3 | 0 | FALSE | FALSE | current code | OnePhotoPerFile | #9 |
| GroupRaceCrash | {w1} | 3 | 1 | FALSE | FALSE | current code | NoStuckPhoto | #18 |
| GroupRaceFixed | {w1, w2} | 3 | 2 | TRUE | TRUE | fixed model | ok | |
| GroupRaceFixedBroken | {w1, w2} | 3 | 2 | FALSE | TRUE | mutation (fix without the lock) | OnePhotoPerFile | |

- #9: two tasks for exact copies make two Photos on one File; nothing in the schema forbids it.
- #18: a kill between the Photo insert and the main-file save leaves a Photo without a main file, invisible forever; the retry adopts it and does not set the main file.

## ScanMissing

Promise (`apps/backend/api/directory_watcher/missing_guard.py`, #2195): a library whose storage is unavailable (NAS unmounted, the mount point left as an empty folder) never gets its photos flagged missing. Stated per photo: a file that is really on the share is never detached by `scan_missing_photos`. The share can drop and come back at any moment.

| Action | Backend |
|---|---|
| `Guard` | `apps/backend/api/directory_watcher/scan_jobs.py` `scan_missing_photos` -> `missing_guard.library_root_problem`, asked once |
| `Tally` | `scan_jobs._MissingTally.check` per photo -> `apps/backend/api/photos/files.py` `missing_files` -> `_on_disk` (`os.path.exists`) |
| `Decide` | `missing_guard.too_many_missing` |
| `Detach` | `scan_jobs._detach_missing` -> `files.detach_missing_files`, one photo per step, without looking at the disk again |
| `Flap` | the share drops or comes back |

Constants: `N` (photos), `Floor`, `FracNum`/`FracDen` (the `too_many_missing` threshold), `MaxFlaps`; `Recheck` is the proposed fix (before each detach, ask `library_root_problem` and `os.path.exists` again; fail the job when unmounted).

| Config | N | Floor | FracNum/FracDen | MaxFlaps | Recheck | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|
| ScanMissing | 4 | 0 | 1/2 | 3 | FALSE | current code | NoFalseMissing | #8 |
| ScanMissingFixed | 4 | 0 | 1/2 | 3 | TRUE | fixed model | ok | |

- #8: the root is checked once, so a share that drops mid-tally gets real files flagged missing; "Remove missing" then hard-deletes the rows.

## SidecarLease

Promise (`apps/backend/api/models/sidecar_watch_lease.py`, `apps/backend/api/runtime/supervisor.py`): at most one watchdog run checks a sidecar at a time, and a run that dies holding the lease blocks it only until `expires_at`. Each run of `check_services` has its own holder (`uuid4`); the lease key includes the hostname, so time is one clock.

| Action | Backend |
|---|---|
| `Take` | `supervisor._take_watch` -> `SidecarWatchLeaseManager.take`: `get_or_create`, then one conditional UPDATE (expired, or held by me) |
| `TakeFailOpen` | `supervisor._take_watch` on `DatabaseError`: returns True and watches without a lease, on purpose |
| `Finish` | `check_services` `finally` -> `supervisor._give_back_watch` -> `SidecarWatchLeaseManager.give_back` (UPDATE where holder = me) |
| `Crash` | a hard kill while the run works; the lease is never given back |
| `Tick` | time passes; a run's probe, stop and start take at most `MaxWork` ticks |

Constants: `Runs`, `L` (lease length, `WATCH_LEASE_SECONDS`), `MaxWork` (longest probe + stop + start), `T` (time bound); `DbError` (TRUE: `take` raises and the run fails open).

| Config | Runs | L | MaxWork | T | DbError | Kind | Expected |
|---|---|---|---|---|---|---|---|
| SidecarLease | {r1, r2, r3} | 3 | 2 | 7 | FALSE | current code | ok |
| SidecarLeaseShortLease | {r1, r2, r3} | 1 | 2 | 7 | FALSE | mutation (lease shorter than the work) | OneWatcher |
| SidecarLeaseDbError | {r1, r2, r3} | 3 | 2 | 7 | TRUE | assumption violated (database down) | OneWatcher |

- SidecarLeaseShortLease shows why `WATCH_LEASE_SECONDS` (300 s) must exceed the patient probe, two stop grace periods and the start timeout; the code's value does.
- SidecarLeaseDbError is the accepted trade-off of failing open: while the database is down, two runs can watch one sidecar. It is not an open bug.
