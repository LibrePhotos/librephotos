# scanning

TLA+ models of the scan: grouping exact copies into Photos, the lock order of grouping against a permanent delete, the missing-files check, a library drive that comes back under another letter, a scan while another drive has the letter of the library, the watch that lets new photos appear by themselves, the sidecar watchdog lease, the repair that merges a RAW photo into its JPEG and how it walks the RAW photos, and the check of the files' contents.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at a03479725 (GroupRace: #3198; ScanMissing: #3276; PhotoLinks: migration 0273); RawMerge and ContentCheck at 05d4bca5f (#3281).

GroupRace was compared again when sound files (`AUDIO_EXTENSIONS`) stopped counting as videos or media (`is_video`, `looks_like_media`, and `is_valid_media` for an upload, 1.8.0) and when a Motion Photo whose video cannot be copied out logs a warning: both decide only whether a file of a group becomes a File row or variant before the grouping the model covers, so no step of the model changed.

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

- #9 (fixed): two tasks for exact copies made two Photos on one File; nothing in the schema forbade it. Migration `0263_one_photo_per_main_file` merges the Photos a race already made, and `0272_photo_shares_main_file` adds the constraint (which leaves out marked photos of the account `deleted`, see sharing/DeletedLibraries).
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

## PhotoLinks

Promise: a photo has one link to each of its files and one share per account, also when two tasks add the same link at once and while a worker of the old version still writes during the upgrade, and the migration that adds the unique indexes never fails. `files.add` inserts without a look first (nothing listens to `m2m_changed` of `Photo.files`) and relies on the unique index; PostgreSQL databases up to 1.7.0 had none.

| Action | Backend |
|---|---|
| `Insert`, `Commit` | `photo.files.add` in `file_handlers._attach_metadata_sidecar`, `_attach_embedded_motion_video` and `_adopt_files_into_photo` (`INSERT ... ON CONFLICT DO NOTHING`), then the commit |
| `Lock` | `_lock` in `apps/backend/api/migrations/0273_photo_link_unique_indexes.py` (`ACCESS EXCLUSIVE`) |
| `Delete` | `_delete_repeated_links` |
| `Create` | `CREATE UNIQUE INDEX` in `add_unique_indexes`, then the commit |

Constants: `Writers`, `Seed` (how many links the pair starts with), `Migrate` (the migration runs) and `LockFirst` (it locks the table before it deletes).

| Config | Seed | Migrate | LockFirst | Kind | Expected |
|---|---|---|---|---|---|
| PhotoLinks | 0 | TRUE | TRUE | current code | ok |
| PhotoLinksRepeated | 2 | TRUE | TRUE | current code, a pair linked twice before | ok |
| PhotoLinksNoIndex | 0 | FALSE | TRUE | mutation (PostgreSQL up to 1.7.0) | OneLink |
| PhotoLinksLockLater | 2 | TRUE | FALSE | mutation (the delete before the lock) | MigrationSucceeds |

- Not modelled: `_share_photos_with` (`apps/backend/api/views/photos.py`), which reads the shares and then inserts the missing ones. Its caller holds the row locks of the photos, so a second request of the same owner reads after the first committed (`test_photo_links_postgres.py`). SQLite, where the index was always there and one writer holds the database.

## ScanMissing

Promise (`apps/backend/api/directory_watcher/mount_watch.py`, `missing_guard.py`, `apps/backend/api/photos/files.py`, #2195): a share that drops is never taken for deleted files. Stated per photo: a file is detached, or a photo deleted, only on the word of a disk check made by that same pass that found the file gone while it really was gone, not because its share was down; the delete removes only photos still flagged missing when it locks them, and keeps a photo whose file was back before it started. And files deleted on purpose are still flagged and removed (`DeliberateDeleteFlagged`: with the share up and no drop or restore, the job ends, and the photos deleted on purpose are removed unless `too_many_missing` refuses).

One library root holds the photos in `Nas`, a share mounted below the root, and the rest, on the root's own disk. The share is `real` (mounted and answering), `remount` (the same share on a new device number: an NFS remount, a USB disk on another port), `stale` (in the mount table, every stat fails: a soft NFS mount that timed out), `placeholder` (in the mount table, but with another identity: a Docker bind mount of the host's mount-point folder, made while the host share was down, with a placeholder file in it) or `none` (not in the mount table). The mount-point folder under the share may hold stray files the tally sees while the share is down: `Strays` (a file at the path of a known photo) and `Fresh` (photos a scan imported from that folder after the share was last confirmed). `Nested` photos sit on a second share mounted inside the first, which stays mounted on its own device. Four passes run one after the other, each the same three steps: `Stat` (ask the disk, one photo per step), `Check` (read the mount table and compare it with the mounts remembered) and `Write` (change the database, one photo per step, under the row lock).

| Action | Backend |
|---|---|
| `Stat` | `apps/backend/api/photos/files.py` `on_disk` (`os.stat`; ENOENT/ENOTDIR is gone, any other error unknown): tally `scan_jobs._MissingTally.check` -> `missing_files(photo, unreadable=...)`, and `MountWatch.saw_on_disk`; detach `scan_jobs._detach_missing`; watch `removed_paths._removed_candidates`, `_gone_files`; delete `apps/backend/api/albums/auto_albums.py` `_gone_from_disk` -> `_back_on_disk` |
| `Check` | `mount_watch.MountWatch.check`: `read_mount_table` (`/proc/self/mountinfo`: mount point, `major:minor`, fs type, source; elsewhere `os.path.ismount` and `st_dev` of the roots, their direct folders and the remembered mount points). A mount point remembered (`LibraryMount`) or mounted when the job started is held back when it is not mounted now, when its identity changed (`same_share`: same fs type and device, and no other source) and the tally did not find more than half of the files known below it (photos added before the mount was last confirmed, `LibraryMount.seen_at`; files below a nested mount left out) on the mount's current device, with none known accepted at once, or when it fails `library_root_problem`; a folder whose `st_dev` changed since its files were seen is held back too |
| `Decide` | `_MissingTally.leave_out_unmounted` (`MountWatch.holder`), `MountWatch.remember`, then `missing_guard.too_many_missing` |
| `Write` | detach: `files.detach_missing_files`; watch: `removed_paths.detach_removed` (a 409 when a file is held back or cannot be read), in the view's transaction; delete: `auto_albums._lock_still_missing` (rows locked in pk order, `missing()` again), then the delete |
| `Drop`, `Return` | the share turns `none`, `placeholder` or `stale`, or comes back |
| `Restore` | the user puts a file back |
| `Relink` | another scan finds the file of a flagged photo and relinks it |

Constants: `N` (photos), `Nas`, `Deliberate` (photos whose files were deleted on purpose), `Floor`, `FracNum`/`FracDen` (the `too_many_missing` threshold), `MaxFlaps`, `MaxRestores`, `DropsTo` (what a drop turns the share into), `InitMount` (the share when the job starts), `Remembered` (the `LibraryMount` identity when the job starts; `"none"` is the first scan after the update), `Fresh`, `Strays`; switches `Guard` (`"identity"`: `MountWatch`; `"path"`: the second version of this fix, mount point paths only; `"sentinel"`: the first version, one known file per root, a root without one fails the job; `"none"`), `Learn` (when a changed identity is accepted: `"known"`, the code, none known, or more than half of the known files found on the new device; `"any"`, the third version, any file found below the mount point; `"source"`, the same source, or the known-files rule), `SameSourcePlaceholder` (the placeholder shows the share's source: a NAS exporting its empty folder), `CountNested` (the known files include the nested share's, the fourth version), `HalfIsEnough` (exactly half is enough, the fourth version), `ErrnoAware` (a failing stat is unknown, never gone), `CheckAfterStat` (the mount check after the file checks of a batch), `LockRecheck` (the delete asks the database again under the lock) and `DeleteStats` (the delete asks the disk itself).

`FolderChanged` is the desktop program after another folder was chosen and the photos of the old one were kept: the share is then an external drive that no library root holds, so `MountWatch` neither reads nor remembers its mount, and a drop is the drive unplugged (`DropsTo` none) or another drive connected under the same letter or name (`other`), which may hold copies of some known photos (`Strays`). `DriveRule` is what `MountWatch.holder` asks `library_drives.LibraryDrives.away` for each file: `"connected"`, the version before, only the lookup of the connected drives (`allowed_folders.UnpluggedDrives`); `"content"`, the code for a drive whose identity was never read, also a drive where no known photo is found; `"anyphoto"`, the same with any photo as a witness, also one imported from that drive (`Fresh`); `"identity"`, the code for a remembered drive, also a drive with another identity, and `"content"` while none is remembered; `"none"`, nothing. The same rules hold for the drive with the library folder itself, where the system has no mount table for it (Windows). `LearnDrive` is when `LibraryDrives.remember` takes the connected drive for the photo drive at the end of the tally: `"all"`, the code, when no file of the folder is gone; `"half"`, the first version, when more than half of the known ones were found; `"never"`. `countedOn` leaves out a check during which the drive was swapped; out and back again within one check is not modelled, so the configs that learn have `MaxFlaps` 1. Accepted gap: without a remembered identity, a drive that holds a copy of one known photo at the same place counts as the old drive (ScanMissingAnotherDriveWithCopies); `too_many_missing` is the guard then.

Model assumption: a share that leaves the mount table, or turns into the placeholder, stays so until the next mount check after a file check that found a file gone below it (`Return` waits for it). The file checks of one batch and the mount check after them are a few system calls apart; a share that drops and comes back in between is not seen, and nothing in user space can see it. A failing stat (`stale`) needs no such assumption: its file is unknown, never gone. The disk checks run before the delete's transaction; `LockRecheck` is what keeps that safe.

Accepted gap: the first scan after the update with a share already down behind a placeholder has nothing remembered, so the placeholder is learned as the share; only `too_many_missing` (floor and limit) guards it. ScanMissingFirstScanBigShare shows the limit refusing a share that is more than the limit of the library; ScanMissingFirstScanSmallShare shows a small share flagged. The user guide asks to have every share mounted for the first scan after updating.

| Config | Kind | Expected |
|---|---|---|
| ScanMissing | current code: `Deliberate` {1, 4}, the share drops to any state | ok |
| ScanMissingWholeFolder | current code, the root's own folder deleted on purpose (`Deliberate` {1, 2}) | ok |
| ScanMissingTooMany | current code, above the limit (`Deliberate` {1, 2, 3}, `Floor` 0) | ok |
| ScanMissingRemount | current code, the share remounted on a new device when the job starts; it must be learned again (`RemountLearned`) | ok |
| ScanMissingPlaceholder | current code, a bind mount over the placeholder when the job starts, holding a stray at a known photo's path and a fresh import | ok |
| ScanMissingPlaceholderSameSource | current code, the same with the share's source on the placeholder | ok |
| ScanMissingPlaceholderHalfStrays | current code, a placeholder holding strays of exactly half of the known files | ok |
| ScanMissingNestedRemount | current code, the outer share remounted on a new device with a bigger share mounted inside it; it must be learned again | ok |
| ScanMissingNoKnownFiles | current code, a mount point with no known photo below it takes its new identity | ok |
| ScanMissingFirstScanBigShare | current code, first scan (`Remembered` none), the share down and more than the limit | ok |
| ScanMissingFolderChanged | current code, another folder chosen, the drive with the old one unplugged and plugged in again at any step | ok |
| ScanMissingAnotherDrive | current code, the identity never read; the drive is unplugged or another one takes its place at any step | ok |
| ScanMissingAnotherDriveKnown | current code, the identity remembered; the other drive holds a copy of photo 3 | ok |
| ScanMissingAnotherDriveEmptied | current code, the identity remembered, every photo deleted from the drive on purpose: they are removed | ok |
| ScanMissingBackup | current code, a drive is remembered and a backup with two of its three photos is at its place: nothing is marked and the backup is not learned | ok |
| ScanMissingBackupWithAll | current code, the same with every photo on the new drive: it is learned | ok |
| ScanMissingForeignStick | current code, the identity never read; the other drive holds only a photo a scan imported from it | ok |
| ScanMissingForeignStickNeverLearned | current code, the identity can be read but nothing is remembered, and the other drive is there when the job starts | ok |
| ScanMissingFirstScanSmallShare | accepted gap (first scan, a small share down) | NoFalseMissing |
| ScanMissingBefore | mutation (the code before the fix, #8: no guard, `os.path.exists`, the delete trusts the flag) | NoFalseMissing |
| ScanMissingOneSentinel | mutation (one known file per root) | NoFalseMissing |
| ScanMissingOneSentinelWholeFolder | mutation (one known file per root, no share, everything deleted on purpose) | DeliberateDeleteFlagged |
| ScanMissingPathOnlyMemory | mutation (mount point paths only; drops to the placeholder) | NoFalseMissing |
| ScanMissingLearnFromAnyFile | mutation (`Learn` any, on the placeholder config) | NoFalseMissing |
| ScanMissingLearnFromSource | mutation (`Learn` source, on the placeholder config with the share's source) | NoFalseMissing |
| ScanMissingHalfIsEnough | mutation (`HalfIsEnough`, on ScanMissingPlaceholderHalfStrays) | NoFalseMissing |
| ScanMissingNestedCounted | mutation (`CountNested`, on ScanMissingNestedRemount) | RemountLearned |
| ScanMissingExistsHidesErrors | mutation (`os.path.exists` hides the errno; drops to stale) | NoFalseMissing |
| ScanMissingCheckBeforeStat | mutation (mount check before the file checks) | NoFalseMissing |
| ScanMissingNoLockRecheck | mutation (disk checks before the lock, no database check under it) | NoDeleteOfLinked |
| ScanMissingFolderChangedNoDriveCheck | mutation (the same without the lookup of the connected drives) | NoFalseMissing |
| ScanMissingAnotherDriveConnectedOnly | mutation (ScanMissingAnotherDrive with only the lookup of the connected drives, the code before) | NoFalseMissing |
| ScanMissingAnotherDriveWithCopies | accepted gap (ScanMissingAnotherDrive, the other drive holds a copy of photo 3) | NoFalseMissing |
| ScanMissingBackupHalfIsLearned | mutation (`LearnDrive` half, on ScanMissingBackup) | NoFalseMissing |
| ScanMissingForeignStickNotChecked | mutation (ScanMissingForeignStick with only the lookup of the connected drives, the first version for the library folder) | NoFalseMissing |
| ScanMissingForeignStickAnyPhoto | mutation (`DriveRule` anyphoto, on ScanMissingForeignStick) | NoFalseMissing |
| ScanMissingDeleteUnchecked | mutation (the delete trusts the flag) | NoDeleteOfRestored |

`N` is 5, `Nas` {3, 4, 5}, `Floor` 5, `FracNum`/`FracDen` 1/2, `MaxFlaps` 4, `MaxRestores` 2, `DropsTo` {none, placeholder, stale}, `InitMount` and `Remembered` real, `Guard` identity, `Learn` known, `FolderChanged` FALSE, `DriveRule` none, `LearnDrive` never and every other switch TRUE unless the row says otherwise. The placeholder configs (ScanMissingPlaceholder, ScanMissingPlaceholderSameSource and both Learn mutations) have `N` 6, `Nas` {3, 4, 5, 6}, `Strays` {3}, `Fresh` {6}, `MaxFlaps` 3 and `MaxRestores` 1; ScanMissingPlaceholderHalfStrays and ScanMissingHalfIsEnough `Nas` {3, 4, 5}, `Strays` {3}, `Fresh` {5}; ScanMissingNestedRemount and ScanMissingNestedCounted `N` 6, `Nas` {2, 3, 4, 5, 6}, `Nested` {4, 5, 6}, `MaxFlaps` 2; ScanMissingNoKnownFiles `Nas` and `Fresh` {5}; the FirstScan configs and ScanMissingOneSentinelWholeFolder have `MaxFlaps` 0. Every config checks `TypeOK`, `NoFalseMissing`, `NoDeleteOfLinked`, `NoDeleteOfRestored`, `DeliberateDeleteFlagged` and `RemountLearned`.

- #8 (fixed): the root was checked once, so a share that dropped mid-tally got real files flagged missing, and **Remove missing photos** then deleted the rows.

## DriveSwitch

Promise (docs `user-guide/library.md`, Photos on an external drive): when the drive with the photos comes back under another letter or name, the library follows it with its albums, people and ratings. By itself only to the drive it knows and only when there is one choice. Every library on the drive moves, or none.

| Action | Backend |
|---|---|
| `Look` | `apps/backend/api/directory_watcher/drive_watch.py` `DriveWatch.look`: `places_here`, `learn_drives`, `find_drive`, `certain`; run by `run` when the list of mounted volumes changed, and each minute while something waits |
| `FailedLook` | an exception in `look`, such as a drive that is not ready; `_failed` makes the next round look again |
| `Accept` | `POST /api/photo-drive/` -> `DriveWatch.accept`, which looks again and refuses when the drive is not the offered one any more |
| `Move` | `apps/backend/api/photos/drive_switch.py` `switch_drive`, one transaction |
| `Refused` | its checks: `LongRunningJob.objects.running()` under `lock_all_starts`, and `places_by_drive()` read again under `hold_library_folders` |
| `Quit` | the program is quit or killed; offers and what was seen are only in memory |
| `StartScan`, `EndScan` | any job that reads the library folder when it starts and writes paths below it |
| `ChooseFolder` | an admin saves another folder for one user (`api/accounts/directories.py`, the same locks) |
| `Unplug`, `PlugIn` | any drive at any place, between two looks |

`MustLook` is what makes the thread look: another list of mounted volumes (`drive_places`), a drive that did not answer before and does now (`silent_drives`), or a look or switch that has to be done again.

| Config | Change | Expected |
|---|---|---|
| DriveSwitch | current code; the photo drive, a backup of it and a stick | ok |
| DriveSwitchClone | current code; the photo drive and a clone with the same serial number | ok |
| DriveSwitchUnknown | current code; the identity was never read | ok |
| DriveSwitchPart | current code; the identity was never read, and a backup with most of the photos | ok |
| DriveSwitchTidied | current code; some photos of the known drive are in other folders now | ok |
| DriveSwitchContentOnly | mutation (a drive with the photos is taken without asking) | OnlyTheKnownDrive |
| DriveSwitchUnknownContentOnly | the same, the identity was never read | OnlyTheKnownDrive |
| DriveSwitchFirstOfTwo | mutation (of two drives with the same identity one is taken) | OnlyTheKnownDrive |
| DriveSwitchDuringScan | mutation (`ChecksJobs` FALSE) | PathsFollow |
| DriveSwitchNoRecheck | mutation (`ChecksFolders` FALSE) | ChoiceKept |
| DriveSwitchUserByUser | mutation (one transaction for each user) | TogetherOrNone |
| DriveSwitchNoRetry | mutation (a refused switch is not tried again) | Noticed (liveness) |
| DriveSwitchPartAsYours | mutation (`PartIsACopy` FALSE: a backup with most of the photos is offered and remembered like the photo drive) | OnlyAllPhotos |
| DriveSwitchTidiedNeedsMost | mutation (`KnownNeeds` "most": the known drive needs most photos in their old folders) | Noticed (liveness) |
| DriveSwitchNoRetryAfterError | mutation (a look that failed is not done again) | Noticed (liveness) |

`Places` is {E, F, G}, `MaxScans`, `MaxQuits` and `MaxFails` 1, `MaxMoves` 4, and 2 in the last seven configs and DriveSwitchUnknownContentOnly. There was no switch before this model; DriveSwitchContentOnly is what a switch by content alone would do.

Not modelled: a swap that the list of volumes does not show (on macOS two drives with the same name and device number within five seconds, a card changed in a card reader that keeps its letter); a drive that leaves between the look and the transaction after it (milliseconds). The library then points to where the drive was a moment ago, and the next look finds it again. A clone that is connected alone, without the drive it was copied from, has the same identity and is taken.

## ScanOtherDrive

Promise (docs `user-guide/library.md`, Photos on an external drive): a scan only reads the drive with the photos. While another drive has its letter or name, nothing of that drive comes into the library and no photo takes over a stranger's file (`NothingForeign`), and the right drive is still scanned (`MineIsScanned`).

| Action | Backend |
|---|---|
| `Start` | `apps/backend/api/directory_watcher/scan_jobs.py` `scan_photos`: `OtherDrives` (`LibraryDrives.confirmed`), then `remember_drives` |
| `Import` | `file_handlers.handle_file_group` of one group, with `swapped_meanwhile` first |
| `End` | the last group was counted |
| `Swap` | the drive is pulled out, or another one takes its place |

Constants: `Files`, `Names` (the known files the other drive has a file of the same name for), `RootCheck` (`"code"`: the identity, or the contents of a few known files; `"names"`: a file with a known name is enough; `"none"`), `GroupCheck`, `Readable` (the drives have an identity that lasts), `InitKnown`, `MaxSwaps`. Assumption: a drive does not change between the check of one group and the reading of its files.

| Config | Change | Expected |
|---|---|---|
| ScanOtherDrive | current code, the drive remembered, swapped at any step | ok |
| ScanOtherDriveFirstTime | current code, the identity can be read but was not yet | ok |
| ScanOtherDriveUnread | current code, no lasting identity, no swap during the scan | ok |
| ScanOtherDriveBefore | mutation: the scan reads what is there | NothingForeign |
| ScanOtherDriveNamesOnly | mutation: a file with a known name is enough | NothingForeign |
| ScanOtherDriveNoGroupCheck | mutation: the identity is only asked at the start | NothingForeign |
| ScanOtherDriveUnreadSwapped | accepted gap: no lasting identity, swapped during the scan | NothingForeign |

`Names` is {1}, `MaxSwaps` 3, and 0 in ScanOtherDriveUnread, ScanOtherDriveBefore and ScanOtherDriveNamesOnly.

## LibraryWatch

Promise: every file that is added or changed in a library folder is in the library in the end, also when it was written while LibrePhotos was closed or the drive was in another computer, when events were lost, when a scan ran, and when LibrePhotos was killed at any step. And it comes to rest: neither a file that cannot be read nor LibrePhotos' own writes start one scan after another. Last confirmed against the code in the PR that added it.

An event is only a hint that names a folder. `check_library` compares that folder with the library and scans what differs, so a late, repeated or wrong event does no harm, and a lost one only needs a look at the whole folder.

| Action | Backend (`apps/backend/api/directory_watcher/` unless named) |
|---|---|
| `Write` | another program writes the file; a running watch notes its folder (`FolderHints`), or the whole library folder when the system lost events (`Hints.lost`) |
| `Quiet` | the file has not changed for `QUIET_SECONDS` |
| `Watch` | `folder_watch.FolderWatch._follow_root`: the events start first, then the look is planned; after a return `_note_return` sets `LibraryLook.back_at` and clears `given_up` |
| `Look` | `_look_when_due` |
| `HandOver` | `_hand_over`: `request_check`, when no main check waits (`check_waiting`) and no scan runs |
| `Survey(k)` | `library_check.check_library` reads the folder (`library_survey.LibrarySurvey`) and what was tried (`_tried`); `k` is `main` (a hand-over or the check after a scan) or `again` (a folder whose file was still being written, `unsettled_key`), and both may run at the same time |
| `Decide(k)` | the rest of `check_library`: `_start_scan` queues the scan and the main check after it and writes `given_up` and `trying` in one transaction, unless `back_at` moved meanwhile; a second scan is refused (`JobAlreadyRunning`) and the check queued again; without a scan, `_check_again` asks for an `again` check when none of the folder is queued (`waiting_dedupe_keys`) |
| `ScanStart`, `ScanEnd` | `scan_jobs.scan_photos(scan_files=...)` and its file groups |
| `OwnWrite` | a write of LibrePhotos into the file, recorded by `indexed_mtimes.record_own_write` |
| `Leave`, `Return` | the drive is unplugged and plugged in |
| `Kill` | Quit, crash or power cut; the task is handed out again (`jobs/QueueLease`) |

Constants: `MaxWrites`, `MaxLeaves`, `MaxKills`, `MaxRaces` (own writes between `Survey` and `Decide`: each costs one scan for nothing) and `Design`. One of the versions of the file may be broken: a scan cannot read it. Another folder may hold a file that is never done (`Hog`), whose `again` check is always queued. The invariant `CheckAfterScan` says a scan is always followed by a main check.

| Config | Design | Writes | Leaves | Kills | Races | Kind | Expected |
|---|---|---|---|---|---|---|---|
| LibraryWatch | code | 2 | 2 | 1 | 1 | current code | ok |
| LibraryWatchHog | code | 2 | 1 | 0 | 0 | current code, with a file in another folder that is never done | ok |
| LibraryWatchLookFirst | lookFirst | 1 | 0 | 0 | 0 | mutation (look, then start the events) | InTheEnd |
| LibraryWatchLossy | lossy | 1 | 0 | 0 | 0 | mutation (lost events are ignored) | InTheEnd |
| LibraryWatchHasty | hasty | 1 | 0 | 0 | 0 | mutation (a file still being written is forgotten) | InTheEnd |
| LibraryWatchAbsent | absent | 1 | 1 | 0 | 0 | mutation (what an unplugged drive hid is given up) | InTheEnd |
| LibraryWatchLate | late | 1 | 1 | 0 | 0 | mutation (a check that overlaps the return stores what it gives up) | InTheEnd |
| LibraryWatchUnnoted | unnoted | 1 | 0 | 0 | 0 | mutation (own writes are not recorded) | AtRest |
| LibraryWatchStubborn | stubborn | 1 | 0 | 0 | 0 | mutation (a broken file is never given up) | AtRest |
| LibraryWatchBlocking | blocking | 1 | 0 | 0 | 0 | mutation (the checks of a file still being written count as waiting checks) | InTheEnd |
| LibraryWatchCounted | counted | 2 | 1 | 0 | 0 | mutation (no check is asked for while one of the folder is at work) | InTheEnd |

- `Absent` and `Late` were found by this model in the first version of the code. `Blocking` is that version's way to wait for a file still being written (a review found it); `Counted` was found by this model in the fix for it.
- Two queued main checks are modelled as one: they compare the same.
- Left out: the regular looks (once a day, every hour, every 6 hours), which only repeat `Look`; the daily retry of given-up files in a whole look, which only empties `givenUp` like a return; another drive under the same letter (ScanOtherDrive); a scan somebody starts by hand; a write that does not change the time of the file, which no scan notices.

## LibraryWatchGone

Promise: a photo whose file was deleted in a library folder is marked missing by itself, and no other photo is: not one whose drive is unplugged, replaced by another drive under the same letter or name, or away for a moment while the folders are listed, and not one whose file was moved to another place in the library. Last confirmed against the code in the PR that added it.

The check is the one of LibraryWatch (`library_check.check_library`); this model adds what it does with a recorded file that is not in its folder.

| Action | Backend (`apps/backend/api/directory_watcher/` unless named) |
|---|---|
| `Move`, `Delete` | somebody moves the file to another place in the library, or deletes it; a move by copying writes the new file for a while |
| `Settle` | the copy is written |
| `Stream`, `StreamEnds` | another file in the photo's folder is written, for example a recording, and is written to the end; `EndlessSpec` leaves out that a write ends |
| `Leave`, `Swap`, `Return` | the drive is unplugged, another drive gets its letter or name, it is back; a return is followed by a look (`folder_watch._note_return`) |
| `Begin` | `check_library` takes only the library folders that are there on their own drive (`_readable_roots`) |
| `List(p)` | `library_survey.LibrarySurvey`; a folder that cannot be listed goes into `survey.skipped` |
| `Compare` | `_compare`: new files are scanned first and the check runs again after the scan; `library_gone.gone_files` gives nothing when a folder could not be listed, and `_on_roots_still_there` keeps only what is on library folders still there on their own drive; while a file is still being written and one is gone, `_wait_for_writes` checks the whole library again as one check per user and nothing is asked for, up to `MaxWaits` times in a row (`UNSETTLED_PAUSES`, about 2 minutes); then what is gone is asked for |
| `Scan` | the scan finds the known photo at its new place |
| `Stat`, `Ask`, `Mark` | `library_gone.mark_missing`: `removed_paths.plan_removal` (`on_disk`, then `MountWatch`, `LibraryDrives`, the limit), then `detach_removed` under the user's lock |

Constants: `Design`, `MaxLeaves` and `MaxWaits`. `NeverWhileThere`: a photo whose file is where it was is never missing. `NeverWhileMoved`: a moved photo is never missing, unless the move fell between the listing of its old and its new place, or its copy was still being written when the check stopped waiting; the scan of the finished copy heals both (`InTheEnd`). `Marked`: a deleted photo is marked missing, also while another file is written forever.

| Config | Design | Leaves | Kind | Expected |
|---|---|---|---|---|
| LibraryWatchGone | code | 3 | current code | ok |
| LibraryWatchGoneBlind | blind | 0 | mutation (a gone file is never looked for) | InTheEnd |
| LibraryWatchGoneHurried | hurried | 0 | mutation (what is gone is marked before what is new is scanned) | NeverWhileMoved |
| LibraryWatchGoneListless | listless | 1 | mutation (marks although a folder could not be listed) | NeverWhileMoved |
| LibraryWatchGoneTrusting | trusting | 1 | mutation (never asks for the drive) | NeverWhileThere |
| LibraryWatchGoneUnsure | unsure | 2 | mutation (does not ask after the listing whether the folder is still on its drive) | NeverWhileMoved |
| LibraryWatchGoneSplit | split | 0 | mutation (waits for a copy in its own folder only and checks the folder of what is gone by itself) | NeverWhileMoved |
| LibraryWatchGoneEndless | code | 0 | current code, `EndlessSpec`: a write may never end | ok |
| LibraryWatchGoneUnbounded | unbounded | 0 | mutation (waits for as long as a file is written), `EndlessSpec` | Marked |

- `Listless` and `Unsure` were found by this model in the first version of the code: a drive that left during the listing, or was swapped for another one, made a moved photo look deleted. `Split` is that version's way to wait for a copy being written (a review found it): the folder the file was copied from was checked again by itself. `Unbounded` is how the fix for it first waited (review 2 found it): a recording, or a camera folder that writes all the time, kept every deleted photo from being marked.
- Left out: the own drive coming back while another drive with the same folders is being listed (two swaps of drives within one listing); a drive that leaves and is back between `Stat` and `Ask`; the limit for the share of a library (ScanMissing); a scan that starts between `Ask` and `Mark`, or comes and goes during the check, which `mark_missing` looks for under the user's lock.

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

## PhotosBeforeModels

Promise: on a new installation the photos are there as soon as the scan is through, however long the models take to download (`PhotosShown`); the recognition waits for them (`NotBlind`), and once there is internet every photo can be found (`Searchable`).

| Action | Code |
|---|---|
| `Init`, `AskScan` | `apps/backend/api/views/scan_triggers.py` `_start_photo_scan`: the scan on its own, then `download_missing_models`. The setup's settings step has queued the download before, or nobody has (an admin of the environment): then the scan is queued first |
| `Run` | `python manage.py worker`, one task per worker; in any order here |
| `EndLoad` | `apps/backend/api/runtime/ml_models.py` `download_models`; a second one waits for the first on the model's file lock. With the search model there, `resume_recognition` (`apps/backend/api/jobs/preparation.py`) queues the recognition of everybody whose last one ended without it |
| `EndScan` | the scan has queued the groups of files; with one worker the download may run before them |
| `EndRead` | `apps/backend/api/directory_watcher/scan_jobs.py` `_queue_followup_jobs`: `recognition_steps` behind `missing_models_prerequisites` while models are missing, with `continue_on_error`. `_add_in_order` (`apps/backend/api/jobs/queue.py`) waits behind the download that is open already, whose task `store.lock_open` locks until the chain is written |
| `EndRec` | tags, search, faces and text; without the models they end without a result |
| `Online`, `Retry` | the internet comes back; **Try again** (`POST /api/library/preparation/`, `start_recognition`), offered while the search model is missing only |
| `Save` | saving the site settings downloads the missing models (`start_model_download`) |

With one worker the photos still have to wait until the download lets go of it, so `PhotosShown` then needs a download that ends; with two it does not. `NotParked`: no worker waits for a download another one runs. Constants: `Workers`, `Design`, `Endless` (a download need not end).

Left out: the moment between the recognition finding no model and its row saying so. Models that arrive in it queue nothing; the next scan does. A download cancelled before it ran is not modelled either: `store.cancel_job_tasks` looks once more for tasks that were queued behind it meanwhile (`api/tests/jobs/test_preparation.py`).

| Config | Workers | Design | Endless | Kind | Expected |
|---|---|---|---|---|---|
| PhotosBeforeModels | 2 | code | FALSE | code | ok |
| PhotosBeforeModelsOneWorker | 1 | code | FALSE | code | ok |
| PhotosBeforeModelsEndless | 2 | code | TRUE | code, `PhotosShown` only | ok |
| PhotosBeforeModelsBrokenAfter | 2 | after | TRUE | the code before 1.8.0 | liveness PhotosShown |
| PhotosBeforeModelsBrokenUnchained | 2 | unchained | FALSE | mutation: the recognition does not wait | NotBlind |
| PhotosBeforeModelsBrokenParked | 2 | parked | FALSE | mutation: the recognition brings its own download | NotParked |
| PhotosBeforeModelsBrokenUnlocked | 2 | unlocked | FALSE | mutation: the open download is found without a lock | liveness Searchable |
| PhotosBeforeModelsBrokenForgotten | 2 | forgotten | FALSE | mutation: models by another route queue nothing | liveness Searchable |

## FolderAnswer

Promise: the empty timeline says that the drive with the photo folder is gone, and keeps saying so, also when a look into the folder never ends (`Told`); however often the page asks, one thread looks (`OneLook`).

| Action | Code |
|---|---|
| `Poll` | `GET /api/library/preparation/`: `problem_without_waiting` in `apps/backend/api/photos/folder_answer.py` |
| `Found`, `Failed` | the thread of `_ask` ends and stores what it found; `Failed` has no fairness, a look may hang for ever |
| `Age` | `NOT_ANSWERING_AFTER` |
| `Change` | the drive goes off or comes back, at most `Changes` times |

| Config | Design | Kind | Expected |
|---|---|---|---|
| FolderAnswer | code | code | ok |
| FolderAnswerBrokenWaits | waits | mutation: the request looks itself | liveness Told |
| FolderAnswerBrokenForgets | forgets | mutation: the last answer is not kept | liveness Told |
| FolderAnswerBrokenCrowd | crowd | mutation: a thread for each request | OneLook |

## RawMerge

Promise: the repair of file variants never takes away what the user gave a photo (`NothingLost`). It makes a photo that is only a RAW file part of the photo of the JPEG beside it and deletes the RAW photo's row, and with the row its albums, tags, ratings, comments, shares and edits.

| Action | Backend |
|---|---|
| `Give(p, g)` | any request that gives photo `p` something of its own |
| `Trash(p)` | `trash_photos`, `restore_photos` (hidden, archived and public count the same) |
| `Look` | `apps/backend/api/directory_watcher/repair_jobs.py` `_merge_raw_into_jpeg_photo`: `find_matching_jpeg_photo` |
| `Merge` | the same function: `lock_stacks` of both photos and of the stacks the RAW photo is in (`FOR UPDATE`), both read again, `_has_what_the_jpeg_lacks`, then `files.add`, `dissolve_groups` and `raw.delete()`, in one transaction |

| Config | Check | Known | Kind | Expected |
|---|---|---|---|---|
| RawMerge | "locked" | all gifts | current code | ok |
| RawMergeLooked | "looked" | all gifts | mutation (the pair judged without a lock) | NothingLost |
| RawMergeAlways | "none" | all gifts | mutation (the code before 1.8.0) | NothingLost |
| RawMergeForgets | "locked" | one of two | mutation (a gift the job does not look for) | NothingLost |

`Known` is what `_has_what_the_jpeg_lacks` looks for: states, rating, colour label and pick, corrected category and position, caption, keywords, turn, albums and their covers, event covers, people's covers, tags, named faces, shares, links, comments, hearts, edits, manual stacks, reviewed duplicates and pending moves. `test_every_field_and_relation_of_a_photo_is_known_here` (`api/tests/jobs/test_repair_keeps_what_the_user_gave.py`) lists every field and relation of `Photo` as a gift, or as one that the file or a job gives again, and fails for a new one.

- Fixed in 1.8.0: the repair runs after every scan, and merged every pair. A RAW photo the user had put into an album, tagged, rated or edited lost all of it, and one in the trash came back as part of the JPEG's photo.
- An insert that points at the RAW photo (an album, a tag) takes a `KEY SHARE` lock on its row, which waits for the repair's `FOR UPDATE` and then fails on the deleted row, so `Give` and `Merge` are one step each.

## RepairWalk

Promise: the repair of file variants holds at most one chunk of photos in memory (`Light`), its progress moves with the photos it has done (`Follows`), and never passes its target (`Bounded`), while scans add photos and the user changes or deletes them.

| Action | Backend |
|---|---|
| `Born(p)`, `Promote(p)`, `Remove(p)` | a scan or upload that adds a RAW photo, a scan that attaches an image, a delete |
| `Start` | `apps/backend/api/directory_watcher/repair_jobs.py` `repair_ungrouped_file_variants`: the ids of the RAW photos, `update_progress(target=...)` |
| `Read` | `_light_raw_photos`: the chunk of `RAW_CHUNK` ids, only the photos still with a RAW main file, without `HEAVY_PHOTO_COLUMNS` |
| `Visit(p)` | `_promote_image_main_file` or `_merge_raw_into_jpeg_photo` (RawMerge) |
| `Count` | `update_progress(current=...)` after each chunk |

| Config | Walk | Kind | Expected |
|---|---|---|---|
| RepairWalk | "ids" | current code | ok |
| RepairWalkWhole | "whole" | mutation (the code before 1.9.0) | Light |
| RepairWalkSilent | "silent" | mutation (the progress stays at 0) | Follows |
| RepairWalkCursor | "cursor" | mutation (`.iterator()` over the live table) | Bounded |

- Fixed in 1.9.0 (#3477): the job loaded every RAW photo of the user, with its embeddings and EXIF, and a library with 30,000 to 40,000 RAW photos took the worker over its 1500 MB limit three times. The progress stayed at 0 until the end.
- A list of ids, not `.iterator()`: the merge deletes rows of the table it walks, and SQLite gives no isolation between the cursor and those writes.

## LivePhotoPair

Promise: the two halves of a Live Photo end as one photo (`OnePhoto`), and a video that only shares its name with a photo ends as an item of its own (`TwoItems`), for every user of the folder, whatever the order of uploads, scans and repairs, and after a failure. No promise needs a later scan, so they hold for a library that only gets uploads.

| Action | Backend |
|---|---|
| `UploadStill`, `Look`, `Place` | `apps/backend/api/directory_watcher/file_handlers.py` `create_new_image`; `Look` is `_adopt_as_variant` with `live_photos.moves_with`, `Place` the attached file or `_photo_for_file` |
| `Scan`, `ScanBlind` | `handle_file_group`: `live_photos.split_group`, `group_files_into_photo` for each part (`_released_from_siblings`), then `settle`. A video whose file cannot be read stays where it is (`is_joined`) and is looked at again |
| `Start`, `Repair` | `apps/backend/api/directory_watcher/repair_jobs.py` `repair_live_photos`, from the job after every scan and from the upload follow-ups: `_show_hidden_videos` and `_join_live_photos`, which merges with the locks of RawMerge |
| `Settled` | `live_photos.settle`: `File.motion_checked` is one mark for all users, so it needs the photos of all of them to be right. It locks the file's row |
| `Fail` | a file that cannot be read, an error or a worker that dies. `_released_from_siblings` is one transaction, so the video stays in its photo |

| Config | Differs in | Kind | Expected |
|---|---|---|---|
| LivePhotoPair | - | current code | ok |
| LivePhotoPairFailed | Live = FALSE, Old = TRUE, Settle = always | mutation: A video that could not be shown is marked as looked at | TwoItems |
| LivePhotoPairFilm | Live = FALSE | current code | ok |
| LivePhotoPairFilmOld | Live = FALSE, Old = TRUE | current code on an older library | ok |
| LivePhotoPairFirstUser | Live = FALSE, Old = TRUE, Settle = one | mutation: The first user whose video is shown marks the file for all: it stays hidden for the others | TwoItems |
| LivePhotoPairMarked | Settle = always | mutation: The scan marks a video as looked at that its own photo still holds too: the repair never joins the two | OnePhoto |
| LivePhotoPairName | Live = FALSE, Rule = name | mutation: Every video with the name of a photo belongs to it (the code before 1.9.0) | TwoItems |
| LivePhotoPairNoRepair | Repairs = FALSE | mutation: Nothing joins a video that came before its photo (the code before 1.9.0) | OnePhoto |
| LivePhotoPairOld | Old = TRUE | current code on an older library | ok |
| LivePhotoPairOrphan | Live = FALSE, Old = TRUE, Atomic = FALSE | mutation: The video leaves the photo before it has one of its own: a failure in between leaves it in no photo | TwoItems |
| LivePhotoPairSplit | Unmarks = FALSE | mutation: A scan that cannot read the video leaves the mark another user's scan set: this user's two halves stay apart | OnePhoto |

- What the merge keeps of the user's is RawMerge: a video in an album its photo is not in stays a photo of its own.

## ContentCheck

Promise: a file that another program gave new contents under its old modification time is read again in the end, also when the worker that found it dies (`ReadAgain`).

| Action | Backend |
|---|---|
| `Replace` | another program |
| `Rekey` | `apps/backend/api/directory_watcher/content_check.py` -> `file_handlers.rekey_replaced_file` -> `_rekey_holders`; with `Marked` it also calls `indexed_mtimes.forget_read` |
| `Queue` | `queue_rescans`, at the end of the job and, since 1.8.0, after an unexpected error |
| `Kill` | a worker that dies; the task lease hands the job out again, and it then finds the file's hash right |
| `Rescan` | `scan_photos` with `force_files` |
| `Scan` | a scan of new and changed files: `_changed_since_read` in `scan_jobs.py`, against the times `indexed_mtimes` recorded |

| Config | MaxReplaced | MaxKills | Marked | Kind | Expected |
|---|---|---|---|---|---|
| ContentCheck | 2 | 2 | TRUE | current code | ok |
| ContentCheckUnmarked | 2 | 2 | FALSE | mutation (the code before 1.8.0) | liveness (ReadAgain) |

- Fixed in 1.8.0: between the new hash and the queued rescan only the job's memory knew which photos to read again. After a kill the hash was right, so neither the next check nor a scan looked at the file, and the photo kept the date, the place and the size of the old picture.
- A cancelled check queues the rescans of what it found (`JobCancelledError`), so it is `Queue`.

## Needs no model

- **The date rules job** and **refreshing exposure times** write one column of a photo from what the photo has at that moment, and a second run writes the same.
- **The import of the old task list** (`legacy_import`) moves each task in one transaction that also deletes its old row, so two of them carry a task over once.
- **Renaming the log files of an old release** is a rename per file, and a second start finds nothing to do.

GroupRace was compared again when a file group whose file is gone after a failure logs a warning instead of an error (`_gone_during_scan` in `api/directory_watcher/file_handlers.py`, 1.8.0): the group is counted failed with the same error as before and nothing else is written, so no step of the model changed.
