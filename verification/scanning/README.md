# scanning

TLA+ models of the scan: grouping exact copies into Photos, the lock order of grouping against a permanent delete, the missing-files check, and the sidecar watchdog lease.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at a03479725 (GroupRace: #3198; ScanMissing: this fix).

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

Promise (`apps/backend/api/directory_watcher/mount_watch.py`, `missing_guard.py`, #2195): a share that drops is never taken for deleted files. Stated per photo: a file is detached, or a photo deleted, only on the word of a disk check made by that same pass that found the file gone while it really was gone, not because its share was down; the delete removes only photos still flagged missing when it locks them, and keeps a photo whose file was back before it started. And files deleted on purpose are still flagged and removed (`DeliberateDeleteFlagged`: without a drop or a restore the job ends, and the photos deleted on purpose are removed unless `too_many_missing` refuses).

One library root holds the photos in `Nas`, a share mounted below the root that can drop and come back, and the rest, on the root's own disk. Four passes run one after the other, each the same three steps: `Stat` (ask the disk, one photo per step), `Check` (read the mount table and check each mount point) and `Write` (change the database, one photo per step, under the row lock).

| Action | Backend |
|---|---|
| `Stat` | tally: `apps/backend/api/directory_watcher/scan_jobs.py` `_MissingTally.check` -> `apps/backend/api/photos/files.py` `missing_files`, and `MountWatch.saw_on_disk`; detach: `scan_jobs._detach_missing` -> `missing_files(photo, among=...)`; watch: `removed_paths._removed_candidates`, `_gone_files`; delete: `apps/backend/api/albums/auto_albums.py` `_gone_from_disk` -> `_back_on_disk` |
| `Check` | `mount_watch.MountWatch.check`: `read_mount_table` (`/proc/self/mountinfo`; elsewhere `os.path.ismount` on the root and its folders), a mount point seen before (`User.library_mounts`, or mounted when the job started) that is not mounted now, or mounted but unreadable or empty, holds its photos back; a folder whose device (`st_dev`) changed from what its files on disk had is held back too |
| `Decide` | `_MissingTally.leave_out_unmounted` (`MountWatch.holder`), then `missing_guard.too_many_missing` |
| `Write` | detach: `files.detach_missing_files`; watch: `removed_paths.detach_removed` (a 409 when a file is held back), in the view's transaction; delete: `auto_albums._lock_still_missing` (rows locked in pk order, `missing()` again), then the delete |
| `Drop`, `Return` | the share drops or comes back |
| `Restore` | the user puts a file back |
| `Relink` | another scan finds the file of a flagged photo and relinks it |

Constants: `N` (photos), `Nas`, `Deliberate` (photos whose files were deleted on purpose), `Floor`, `FracNum`/`FracDen` (the `too_many_missing` threshold), `MaxFlaps`, `MaxRestores`; switches `Guard` (`"mounts"`: `MountWatch`; `"sentinel"`: the first version of this fix, one known file per root, a root without one fails the job; `"none"`), `CheckAfterStat` (the mount check after the file checks of a batch), `LockRecheck` (the delete asks the database again under the lock) and `DeleteStats` (the delete asks the disk itself).

Model assumption: a share that drops stays down until the next mount check after a file check that found it down (`Return` waits for it). The file checks of one batch and the mount check after them are a few system calls apart; a share that drops and comes back in between is not seen, and nothing in user space can see it. The disk checks run before the delete's transaction; `LockRecheck` is what keeps that safe.

| Config | Deliberate | Floor | Guard | CheckAfterStat | LockRecheck | DeleteStats | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| ScanMissing | {1, 4} | 5 | mounts | TRUE | TRUE | TRUE | current code | ok |
| ScanMissingWholeFolder | {1, 2} | 5 | mounts | TRUE | TRUE | TRUE | current code, the root's own folder deleted on purpose | ok |
| ScanMissingTooMany | {1, 2, 3} | 0 | mounts | TRUE | TRUE | TRUE | current code, above the limit | ok |
| ScanMissingBefore | {} | 5 | none | TRUE | TRUE | FALSE | mutation (the code before the fix, #8) | NoFalseMissing |
| ScanMissingOneSentinel | {} | 5 | sentinel | TRUE | TRUE | TRUE | mutation (one known file per root) | NoFalseMissing |
| ScanMissingOneSentinelWholeFolder | {1..5} | 5 | sentinel | TRUE | TRUE | TRUE | mutation (one known file per root, no share) | DeliberateDeleteFlagged |
| ScanMissingCheckBeforeStat | {1, 4} | 5 | mounts | FALSE | TRUE | TRUE | mutation (mount check before the file checks) | NoFalseMissing |
| ScanMissingNoLockRecheck | {1, 4} | 5 | mounts | TRUE | FALSE | TRUE | mutation (disk checks before the lock, no database check under it) | NoDeleteOfLinked |
| ScanMissingDeleteUnchecked | {1, 4} | 5 | mounts | TRUE | TRUE | FALSE | mutation (the delete trusts the flag) | NoDeleteOfRestored |

`N` is 5, `Nas` {3, 4, 5} ({} in ScanMissingOneSentinelWholeFolder), `FracNum`/`FracDen` 1/2, `MaxFlaps` 4 and `MaxRestores` 2 in each (0 and 0 in ScanMissingOneSentinelWholeFolder, `MaxRestores` 0 in ScanMissingBefore). Every config checks `TypeOK`, `NoFalseMissing`, `NoDeleteOfLinked`, `NoDeleteOfRestored` and `DeliberateDeleteFlagged`.

- #8 (fixed): the root was checked once, so a share that dropped mid-tally got real files flagged missing, and **Remove missing photos** then deleted the rows.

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
