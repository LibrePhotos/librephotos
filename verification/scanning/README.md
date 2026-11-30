# scanning

TLA+ models of the scan: grouping exact copies into Photos, the lock order of grouping against a permanent delete, the missing-files check, and the sidecar watchdog lease.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at a1a9acf35 (GroupRace: this fix).

## GroupRace

Promise: a file on disk maps to at most one Photo of a user, and once every task for it has finished, the Photo holding it has it as its main file (so it gets thumbnails and metadata and shows up). Two scan tasks process two file groups whose files are exact copies (`IMG_1.jpg` and `IMG_1 (1).jpg`): both get the same File row and both group it into a Photo. A worker can be killed between any two statements; the task then runs again from the start.

Since the fix, `group_files_into_photo` looks for the Photo and inserts it (with its main file set and its files added) in one transaction that first locks the File row (`_photo_for_group`; `create_new_image` does the same in `_photo_for_file`), and the unique constraint `one_photo_per_main_file` on `(owner, main_file)` backs it. Before it, the lookups, the insert, `files.add` and the main-file save were separate autocommit statements.

| Action | Backend |
|---|---|
| `CreateFile` | `apps/backend/api/directory_watcher/file_handlers.py` `create_file_record` -> `apps/backend/api/photos/media_files.py` `get_or_create_file` (one File row, pk = content hash) |
| `LockedGroup` | `file_handlers._photo_for_group`: `_lock_photo_row` of the photo an unlocked lookup found, `_lock_file_row` (both `select_for_update(no_key=True)`), `_group_photo` again (by `main_file`, by `main_file__in`/`files__in`, by `image_hash`; start over when it moved), then `_adopt_files_into_photo` or `_insert_photo`, in one `transaction.atomic()`; the lock order is GroupLockOrder's |
| `Lookup` | before the fix: the three lookups, unlocked |
| `Adopt` | `file_handlers._adopt_files_into_photo`: `files.add`; with `FixAdopt` it also sets the main file of a Photo that has none |
| `Insert` | before the fix: `photo.save()` without a main file, visible to other workers at once |
| `AddFiles` | before the fix: `photo.files.add(f)` |
| `SetMain` | before the fix: `photo.main_file = main_file; photo.save(update_fields=[...])` |
| `Crash` | a hard kill between two statements; the task lease hands the task out again (`handle_file_group` restarts); inside the transaction it rolls back |

Constants: `Workers`, `MaxPhotos`, `MaxCrashes`; switches `Locked` (the lookup and insert in one locked transaction), `FixAdopt` (`_adopt_files_into_photo` sets a missing main file) and `Orphan` (start with a Photo without a main file, the row a kill left before the fix).

| Config | Workers | MaxCrashes | Locked | FixAdopt | Orphan | Kind | Expected |
|---|---|---|---|---|---|---|---|
| GroupRace | {w1, w2} | 2 | TRUE | TRUE | FALSE | current code | ok |
| GroupRaceCrash | {w1} | 1 | TRUE | TRUE | FALSE | current code | ok |
| GroupRaceOrphan | {w1, w2} | 2 | TRUE | TRUE | TRUE | current code, a Photo left before the fix | ok |
| GroupRaceUnlocked | {w1, w2} | 0 | FALSE | FALSE | FALSE | mutation (the code before the fix, #9) | OnePhotoPerFile |
| GroupRaceUnlockedCrash | {w1} | 1 | FALSE | FALSE | FALSE | mutation (the code before the fix, #18) | NoStuckPhoto |
| GroupRaceNoLock | {w1, w2} | 2 | FALSE | TRUE | FALSE | mutation (the adopt fix without the lock) | OnePhotoPerFile |
| GroupRaceNoAdopt | {w1, w2} | 2 | TRUE | FALSE | TRUE | mutation (the lock without the adopt fix) | NoStuckPhoto |

`MaxPhotos` is 3 in each.

- #9 (fixed): two tasks for exact copies made two Photos on one File; nothing in the schema forbade it. Migration `0263_one_photo_per_main_file` merges the Photos a race already made, then adds the constraint.
- #18 (fixed): a kill between the Photo insert and the main-file save left a Photo without a main file, invisible forever; the retry adopted it and did not set the main file.
- Not modelled: the constraint itself. Every insert takes the File-row lock, so it only matters for the writers that change `main_file` without it (stand-in, repair, the set-main-file view), which skip or refuse a file that is another Photo's main file. Two Files for the same bytes (a path another user scanned first) are two rows, so their lookups by image hash are not serialized by one lock.

## GroupLockOrder

Promise: a rescan grouping files into a photo and a permanent delete of that photo never deadlock, and the rescan never adopts files into the photo the delete removed. On PostgreSQL every locker takes the photo row before the `File` row: `remove_photo` (`apps/backend/api/photos/files.py`) updates the photo (`_mark_removed`) and then locks its File rows (`_unlink_files`); the scan's `_photo_for_group` looks the photo up without a lock, locks it, locks the main file's `File` row, looks again and starts over when the answer moved.

| Action | Backend |
|---|---|
| `ScanRead` | `file_handlers._photo_for_group`: the unlocked `_group_photo` |
| `ScanLockP` | `file_handlers._lock_photo_row` |
| `ScanLockF` | `file_handlers._lock_file_row` |
| `ScanCheck` | `_group_photo` under the locks; a different answer starts over (at most `GROUP_LOOKUP_ATTEMPTS`) |
| `ScanWriteP` | `_adopt_files_into_photo` writing the photo row (the main file moves to the JPEG of a RAW+JPEG pair), then the commit |
| `ScanInsert` | `_insert_photo`, then the commit |
| `RemoveLockP` | `files.remove_photo` -> `_mark_removed` (UPDATE of the photo row) |
| `RemoveLockF` | `files._unlink_files` (`select_for_update` of the File rows), then the commit |

Constants: `PhotoFirst` (the scan takes the photo row first), `Recheck` (it looks again under the locks), `MaxRetries`. Row locks are PostgreSQL's; on SQLite each side's `IMMEDIATE` transaction is one step, so no order matters there.

| Config | PhotoFirst | Recheck | MaxRetries | Kind | Expected |
|---|---|---|---|---|---|
| GroupLockOrder | TRUE | TRUE | 2 | current code | ok |
| GroupLockOrderFileFirst | FALSE | TRUE | 2 | mutation (the File row first, the first version of this fix) | deadlock |
| GroupLockOrderNoRecheck | TRUE | FALSE | 2 | mutation (no second lookup) | NeverIntoRemoved |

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
