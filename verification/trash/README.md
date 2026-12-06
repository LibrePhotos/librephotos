# trash

TLA+ models of the permanent delete of a photo (with its stacks, duplicate groups and files), the trash retention, **Remove missing photos** racing a scan, the job that trashes the photos outside a library, and the files made from a photo after its row is gone.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 0c8dafef0 plus the fix of 1.8.0 (`fix/race-trash`); DerivedFiles and OutsideLibrary at 2b0bc57f1, EditFiles at e0729769b, each plus their fixes.

EmptyTrashCount at the change that added `GET /api/photosedit/empty-trash/` (1.8.0).

## RemoveGroups

Promises (`apps/backend/api/photos/files.py` `remove_photo`, `sweep_staged_deletions`; user guide `trash.md`):

- a file another photo still uses is only unlinked, and a file nobody uses any more is deleted, row and disk file (`NoLiveFileDeleted`, `FileMatchesRows`);
- all or nothing: the photo stays in the trash with every file it had, or it is removed and its files are gone, nothing left renamed aside, also after a kill (`FileMatchesRows`);
- a stack never keeps a removed primary, and the primary a removal picks is out of the trash when a member of the stack is (`StackShown`, `apps/backend/api/timeline/photos.py` `shown_in_stack_q`); a stack left with one photo is dissolved (`NoSingletonStack`).

One process per photo in `Removers` runs `remove_photo` for it, each in its own transaction. A process can be hard-killed at any point, and with `Retries` the removal of its photo starts again once. The sweep runs at any time, also while another process still removes (a rolling deploy): its 10-minute lease is not modelled, so nothing in the model depends on it.

| Action | Backend |
|---|---|
| `Journal` | `_journal_staging`: one `StagedDeletion` row per file (original path, staged path, photo and file ids, token), committed before the transaction |
| `Mark` | `transaction.atomic()`, `_claim_journal` (`select_for_update` of the attempt's rows; one missing raises `StagingNotJournaledError`) and `_mark_removed`: the conditional `UPDATE` (in the trash, not removed). SQLite takes the write lock here |
| `Dissolve` | `dissolve_groups`: with `Fix`, `select_for_update` of the stacks the photo is in (no lock when it is in none); `photo.stacks.clear()`; `group.photos.filter(removed=False).count() <= 1` dissolves; with `Fix`, `auto_select_primary()` when the removed photo was the primary, among the members out of the trash first (`LivePrimary`) |
| `Unlink` | `_unlink_files`: with `Fix`, `select_for_update` of the photo's `File` rows by pk; the `shared` check; `file.delete()` for an unshared file |
| `Stage` | `_stage_for_deletion`: `os.replace(path, staged_path)` with the journaled staged path |
| `Commit` | the commit of the atomic block |
| `OnDelete` | the `on_commit` `_delete_staged`: `os.remove` of the renamed file, then the attempt's journal rows |
| `Die` | a hard kill: uncommitted writes roll back, a renamed file stays renamed, the journal rows stay |
| `Retry` | the photo's removal starts again (a second **Delete permanently**, the retention's next run) |
| `SweepLock` | `_settle_staged`: `transaction.atomic()` (SQLite: the write lock), `select_for_update(skip_locked=True)` of one journal row (`SweepRowLock`) |
| `SweepFile` (with `SweepByHash`) | `_paths_in_use`: `select_for_update` of every `File` row with the journaled hash or either path, and the `FileCopy` rows; without `SweepByHash` (the first fix) only a `File` row with the hash and the original path counts |
| `SweepAct` | a row at the staged path: keep the file there; a row at the original path: `_restore_staged` (back to the path, or next to it as `(restored)`, a name no file or row holds); same-hash rows only at other paths that are on disk: `_discard_staged`; same-hash rows whose files are all gone: restore; none: `_discard_staged`; then the journal row's delete and the commit |
| `ScanFinds` | without `ScanSkipsStaged`: a scan indexes the staged file, `get_or_create_file` moves the removed photo's `File` row onto it (`take_over_copy`, row still there) or creates a new row at the staged path (row gone) |
| `IndexCopy` | `CopyElsewhere`: after the `File` row is gone, a scan indexes an exact copy in another folder (a new row with the same hash at a path on disk) |

Constants: `Backend` (`"pg"`: READ COMMITTED, each statement sees committed rows plus its own writes; `"sqlite"`: BEGIN IMMEDIATE serializes the transactions), `Removers`, `Kill`, `Retries`, `Fix` (TRUE: the code since 1.8.0; FALSE: the code before it, without locks, journal or sweep), `Recover` (the sweep), `SharedFile` (the photos sharing one file), `StackInit` (the photos of one stack; `A` is its primary), `Trashed` (other photos in the trash). Mutations: `NoSharedCheck` (drops the `shared` test), `NoFileLock` (drops the `File` row lock of `_unlink_files`), `LivePrimary = FALSE` (the new primary among every member), `ClaimJournal = FALSE` (no `_claim_journal`), `SweepRowLock = FALSE`, `SweepFileLock = FALSE` (the sweep's locks), `ScanSkipsStaged = FALSE` (a scan indexes a staged file; with `SweepByHash` it stands for a scanner of 1.7.0 during a rolling deploy), `SweepByHash = FALSE` (the first fix's narrow check), `RestoreOnAnyRef = TRUE` (the third fix: any reference restores), with `CopyElsewhere` (an exact copy in another folder).

| Config | Kind | Expected | Finding |
|---|---|---|---|
| RemoveGroupsStackPg, RemoveGroupsStackSqlite | code: removing the primary of {A, B, C} | ok | |
| RemoveGroupsStackPgBroken, RemoveGroupsStackSqliteBroken | the code before 1.8.0: no new primary | StackShown | 1 |
| RemoveGroupsTrashedMemberPg | code: removing primary A of {A, B, C} with B in the trash | ok | |
| RemoveGroupsTrashedMemberPgBroken | mutation `LivePrimary = FALSE`: B becomes the primary, C leaves the timeline | StackShown | 6 |
| RemoveGroupsSingletonPg, RemoveGroupsSingletonSqlite | code: B and C removed at once | ok | |
| RemoveGroupsSingletonPgBroken | the code before 1.8.0: no stack lock | NoSingletonStack | 5 |
| RemoveGroupsSharedFilePg, RemoveGroupsSharedFileSqlite | code: A and B share a file, in no stack | ok | |
| RemoveGroupsSharedFilePgBroken | the code before 1.8.0: no `File` row lock | FileMatchesRows | 5 |
| RemoveGroupsSharedFilePgBrokenNoFileLock | mutation `NoFileLock` of the code since 1.8.0 | FileMatchesRows | 5 |
| RemoveGroupsSharedFileSqliteNoSharedCheck | mutation `NoSharedCheck` | NoLiveFileDeleted | |
| RemoveGroupsKillSqlite, RemoveGroupsKillPg | code: kills (and a retry on SQLite) | ok | |
| RemoveGroupsKillSqliteBroken | no sweep | FileMatchesRows | 4 |
| RemoveGroupsSweepPg | code: kill, retry and the sweep at any time | ok | |
| RemoveGroupsSweepPgBrokenNoLocks | the sweep without its locks: it puts back the file of a removal that is still running | FileMatchesRows | 7 |
| RemoveGroupsSweepPgBrokenNoRowLock | mutation `SweepRowLock = FALSE` | FileMatchesRows | 7 |
| RemoveGroupsSweepPgBrokenNoFileLock | mutation `SweepFileLock = FALSE`: the file of a killed attempt goes back while a retry deletes the row | FileMatchesRows | 7 |
| RemoveGroupsSweepPgBrokenNoClaim, RemoveGroupsSweepSqliteBrokenNoClaim | mutation `ClaimJournal = FALSE` | FileMatchesRows | 7 |
| RemoveGroupsScanKillPg | code: kills, scans skip staged files | ok | |
| RemoveGroupsScanKillPgOldScanner, RemoveGroupsScanKillSqliteOldScanner, RemoveGroupsScanRetryPgOldScanner | code against a scan that indexes staged files | ok | |
| RemoveGroupsScanStrandedPg | code: a staged file left after the commit and indexed as new is kept | ok | |
| RemoveGroupsScanKillPgBroken | the first fix: the scan's take-over and the narrow sweep delete the photo's only copy | NoLiveFileDeleted | 8 |
| RemoveGroupsScanStrandedPgBroken | the first fix: a staged file indexed as new after the commit is deleted | ScannedFileKept | 8 |
| RemoveGroupsCopyKillPg, RemoveGroupsCopyKillSqlite | code: kills, a retry and an exact copy indexed elsewhere | ok | |
| RemoveGroupsCopyKillPgBrokenAnyRef | mutation `RestoreOnAnyRef`: the deleted file comes back once its copy is indexed | CopyKeepsDeleteDone | 9 |
| RemoveGroupsFixedPg, RemoveGroupsFixedSqlite, RemoveGroupsFixedPgBC | code, everything at once (two removers, a shared file, a stack, kills, the sweep) | ok | |
| RemoveGroupsFixedPgBrokenNoSharedCheck | mutation `NoSharedCheck` | NoLiveFileDeleted | |
| RemoveGroupsFixedPgBrokenNoRecover | no sweep | FileMatchesRows | 4 |

- 1: deleting a stack's primary photo left the stack pointing at it, so the rest of the stack vanished from the timeline.
- 4: a kill during a permanent delete stranded the renamed files: before the commit the photo kept its row with its file moved away, after it the renamed file stayed on disk.
- 5: on PostgreSQL two concurrent removals read the stack count and the shared-file check before the other committed, leaving a stack with one photo or an orphan file that the next scan imports as new. With the stack lock taken for every removal (the first fix), the `File` row lock was never needed in a model run; the stack lock is now only taken for a photo in a stack, as the code does.
- 6: the first fix picked the new primary among all members, so a member in the trash could become the primary and the live rest of the stack vanished from the timeline.
- 7: the first fix walked the library roots at start-up and assumed no other process was still removing; it could put back the file of a removal that then committed (the orphan came back as a new photo), and on Windows it rebuilt nested paths differently from `File.path`. The journal records the exact paths, and the sweep's row locks wait for a running removal.
- 8: the second fix let a scan index a staged file: after a kill the photo's `File` row took the staged file over, and the sweep, which looked for the row at its original path only, deleted the photo's only copy; a staged file left after a commit came back as a new photo and the sweep deleted its file. Scans now skip staged files, and the sweep deletes only a file nothing references (`ScannedFileKept`: a file a scan indexed at its staged path stays).
- 9: the third fix restored a staged file on any reference to its hash, so a committed permanent delete whose staged file survived (a kill, a failed `os.remove`) came back once an exact copy in another folder was indexed. Only a row at the original path restores now; same-hash rows elsewhere whose file is on disk let it be deleted.

## TrashDriveAway

Promise (user guide `trash.md`): a photo is deleted for good only with its files. While the drive with them is unplugged, or another drive has its letter or name, the photo stays in the trash with its files where they were (`DeletedWithItsFiles`, `KeptWithItsFiles`), and the other drive is left alone (`OtherDriveUntouched`).

| Action | Backend |
|---|---|
| `PreCheck` | `apps/backend/api/photos/files.py` `remove_photos` -> `_first_look`: `_refuse_any_away`, then `known_files.recognise` for the files on an undecided drive |
| `Stage` | `_stage_for_deletion`: one rename after `_refuse_unrecognised`, or a file that is not there (`_refuse_vanished`) |
| `Recheck` | `_refuse_away` after a file that is not there |
| `PutBack` | `_put_back`; when the drive is out, `sweep_staged_deletions` later, whose journal row waits for the drive |
| `Commit` | the transaction's commit; then the renamed files are deleted |
| `Pull`, `PlugIn` | the drive pulled out and plugged in |
| `Swap`, `TakeOut` | another drive plugged in at its place, and taken out again |

Constants: `Files`, `Gone` (deleted by the user), `Copies` (files the other drive holds at the same paths), `Same` (those of them with the very same content), `Changed` (files another program changed on the right drive), `Rule` (`library_drives.away`: `"known"`, the code for a remembered drive; `"unread"`, the code for a drive whose identity was never read; `"connected"`, only a drive that is not connected; `"none"`, the code up to 1.7.0), `PreChecks`, `Rechecks`, `Contents` (a file on an undecided drive is compared with the known content first), `States` (only the file that was read is renamed, and one that was read and is gone now is not taken as deleted), `MaxPulls`, `MaxSwaps`. Assumptions: a drive that went away after a file was not found stays away until it is looked at again; a remembered drive is not swapped for another one between the first look and the end of the transaction (with `"unread"`, where files are read in between, it may be); the right drive comes back some day.

| Config | Kind | Expected |
|---|---|---|
| TrashDriveAway | current code | ok |
| TrashDriveAwayBefore | mutation: the code up to 1.7.0 | DeletedWithItsFiles |
| TrashDriveAwayConnectedOnly | mutation: another drive is not told apart | OtherDriveUntouched |
| TrashDriveAwayNoRecheck | mutation: only the look before the first file | DeletedWithItsFiles |
| TrashDriveAwayUnread | current code, the identity never read, the drive pulled out or swapped at any step | ok |
| TrashDriveAwayUnreadChanged | current code, another program changed a file: the photo stays | ok |
| TrashDriveAwayUnreadNoContents | mutation: a file at the path is deleted whatever it holds (the first version) | OtherDriveUntouched |
| TrashDriveAwayUnreadNoStates | mutation: the file is not looked at again before the rename | OtherDriveUntouched |
| TrashDriveAwayUnreadExactCopy | accepted gap: the other drive holds the very same file at the same path | OtherDriveUntouched |

## TrashRetention

Promise (`apps/backend/api/photos/retention.py` `empty_expired_trash`; user guide `trash.md`): the daily cleanup deletes a photo only when it has been in the trash longer than `TRASH_RETENTION_DAYS`, never one out of the trash. The owner restores (`restore_photos`, `trashed_at := NULL`) and trashes again (`trash_photos`, `trashed_at := now`) while the cleanup runs.

| Action | Backend |
|---|---|
| `List` | `empty_expired_trash` lists `_trashed_before(cutoff)` once |
| `Remove` | `remove_photo(photo, trashed_before=cutoff)` -> `_mark_removed`: one conditional `UPDATE` (`in_trashcan`, not `removed`; with `RecheckExpiry`, `trashed_at <= cutoff`) |
| `Restore`, `Trash` | `SetPhotosDeleted` -> `restore_photos` / `trash_photos` |

Constants: `RecheckTrash` (FALSE is a mutation), `RecheckExpiry` (TRUE: the code since 1.8.0), `MaxUserSteps`.

| Config | RecheckTrash | RecheckExpiry | Invariants | Kind | Expected | Finding |
|---|---|---|---|---|---|---|
| TrashRetention | TRUE | TRUE | NoRestoredPurged RetentionHonoured | code | ok | |
| TrashRetentionOnlyRestore | TRUE | FALSE | NoRestoredPurged | the restore check alone | ok | |
| TrashRetentionBrokenNoExpiryCheck | TRUE | FALSE | NoRestoredPurged RetentionHonoured | mutation: the code before 1.8.0 | RetentionHonoured | 3 |
| TrashRetentionBrokenNoTrashCheck | FALSE | FALSE | NoRestoredPurged | mutation: no trash check | NoRestoredPurged | |

- 3: a photo restored and trashed again while the cleanup ran was deleted at once, though its time in the trash had started over.

## DeleteMissing

Promise (user guide `trash.md` "Deleting missing images"): **Remove missing photos** (`apps/backend/api/albums/auto_albums.py` `delete_missing_photos`) never deletes a photo that has a file again when it is deleted. A scan meanwhile relinks a photo whose file is back (`apps/backend/api/directory_watcher/file_handlers.py` `group_files_into_photo`) or detaches a file that is gone (`api/photos/files.py` `detach_missing_files`).

| Action | Backend |
|---|---|
| `Snapshot` | `missing_pks = owned_by(user).missing()` once |
| `DeleteBatch` | `"code"`: `filter(pk__in=batch).delete()`; `"fixed"`: `_lock_still_missing` in one transaction (`select_for_update` of the batch in pk order, `owned_by(user).missing()` again, delete those) |
| `Recheck`, `DeleteChecked` | mutation `"recheck_unlocked"`: the re-filter and the delete as two unlocked steps |
| `Relink`, `Detach` | the scan |

Constants: `Photos`, `BatchSize`, `Mode`, `MaxScanSteps`. On PostgreSQL the scan's through-row `INSERT` takes a key-share lock on the photo row, so it waits for the batch's `FOR UPDATE`; SQLite serializes writers.

| Config | Mode | Kind | Expected | Finding |
|---|---|---|---|---|
| DeleteMissing | "fixed" | code | ok | |
| DeleteMissingBrokenNoRecheck | "code" | mutation: the code before 1.8.0 | OnlyMissingDeleted | 2 |
| DeleteMissingFixedBrokenUnlocked | "recheck_unlocked" | mutation: re-filter without the lock | OnlyMissingDeleted | |

- 2: a photo a scan relinked after the job listed it was deleted by pk; its file was left without a photo and came back as a new one on the next scan.

## PurgeSelectAll

Promise: **Delete permanently** on a select-all in the trash deletes as many photos as the user confirmed (`PurgeCountConfirmed`), and only photos that were in the trash when the user was shown them (`PurgeOnlySeen`), while another tab or device trashes and restores photos.

| Action | Code |
|---|---|
| `Select` | the trash listing (`DayViewSet.list` with `in_trashcan`) answers `snapshot_at`, `database_now()` just before it reads the days, and `snapshot_digest`, a hash of the ids of the photos it read (`api/photos/trash_snapshot.py`, one read); **Select all** shows **Delete n photos permanently?** |
| `Stamp(p)`, `Commit(p)`, `Restore(p)` | another tab or device: `trash_photos` stamps `trashed_at` with the database's `Now()` when its statement starts, and other connections see it when it commits; `restore_photos` clears it |
| `Confirm` | `TrashcanActions.tsx`: the purge with the query, `expected_count = n` (`CountCheck`), `trashed_before = snapshot_at` (`Cutoff`) and `expected_digest = snapshot_digest` (`DigestCheck`) |
| `Server` | `DeletePhotos.delete` (`api/views/photos.py`): the query's pks with `trashed_at <= trashed_before`, under the listing's own `listed_q()` (a main file and a thumbnail), read once; another number than `expected_count`, or other photos than `expected_digest` names, is a 409 `selection_changed` with the current `count`, `snapshot_at` and `snapshot_digest`, which the dialog shows; else `remove_photos(..., trashed_before)`, each photo still in the trash and still trashed by then (`_mark_removed`) |
| `Reconfirm` | the dialog's red button for what the 409 named |

`stamp[p]` is `trashed_at` on the database clock. Constants: `Photos = {p1, p2, p3}`, `MaxClock = 4`.

| Config | CountCheck | Cutoff | DigestCheck | Property | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|
| PurgeSelectAll | TRUE | TRUE | TRUE | PurgeCountConfirmed | code | ok | |
| PurgeSelectAllSwap | TRUE | TRUE | TRUE | PurgeOnlySeen | code | ok | 7 fixed, 8 fixed |
| PurgeSelectAllNoCount | FALSE | FALSE | FALSE | PurgeCountConfirmed | mutation: the code before 1.8.0 | PurgeCountConfirmed | 7 |
| PurgeSelectAllNoCutoff | TRUE | FALSE | FALSE | PurgeOnlySeen | mutation: the count alone | PurgeOnlySeen | |
| PurgeSelectAllNoDigest | TRUE | TRUE | FALSE | PurgeOnlySeen | mutation: the count and the cutoff (before #3220) | PurgeOnlySeen | 8 |

- 7 (fixed): up to 1.7.0 a photo moved to the trash while the dialog was open was purged with the others. The count alone missed a restore and a trash elsewhere that keep the number the same; the snapshot cutoff spares a photo trashed (or restored and trashed again) after the listing.
- 8 (fixed, #3220): a trash is stamped when its statement starts but seen when it commits. A trash stamped before the listing and committed after it, plus a restore elsewhere, kept the count and fell inside the cutoff, so a photo the user never saw was purged. The listing now answers a digest of the photos it read and the purge refuses another set.
- The model takes the server's read and the purge as one step; in the code each removal re-checks `trashed_at <= trashed_before` in its conditional update, so a photo trashed again between the two is spared too.

## EmptyTrashCount

Promises (`apps/backend/api/photos/retention.py` `trashed_photos`, `empty_trash_job`; `EmptyTrashButton.tsx`, `useTrashCountQuery`; user guide `trash.md`): with nothing fetching, nothing marked stale and nothing changed elsewhere since the last refresh, the cached count is the number of photos Empty trash deletes, photos without a file included (`CountMatchesTrash`); a dialog opened then deletes as many photos as it named, unless another tab or device changed the trash while it was open (`EmptyDeletesConfirmed`).

| Action | Code |
|---|---|
| `Invalidate` | window focus or `invalidatePhotoLists`: the `photoGridKeys.trashCount()` query refetches |
| `Read`, `Land` | `EmptyTrashView.get`: `trashed_photos(user).count()`, the queryset `empty_trash_job` deletes; with `UseListed` the sum of the trash day lists, which leave out a photo without a file (the code before 1.8.0); the answer reaches the cache |
| `Toggle(p)` | a trash or restore in this tab (`useMarkPhotosDeletedMutation`): `applyTrashToggleToGrids` ends with an `invalidateQueries` of `photoGridKeys.all` that only leaves out the day lists it patched (`RefreshOnToggle`) |
| `Purge(p)` | **Delete permanently** on a selection (`usePurgeDeletedPhotosMutation`): `onSuccess` invalidates `photoGridKeys.trashCount()` (`RefreshOnPurge`) |
| `Resolve(p)`, `Revert(p)` | resolving a duplicate group trashes the other copy (`useResolveDuplicateMutation`), **Revert & restore photos** restores it (`useRevertDuplicateMutation`); both `onSuccess` invalidate `photoGridKeys.trashCount()` (`RefreshOnDuplicates`) |
| `Elsewhere(p)` | another tab or device trashes or restores a photo; this tab sees it at the next `Invalidate` |
| `Refused` | a **Delete permanently** of this tab answers 409 `selection_changed` after a change elsewhere: the tab now knows the trash moved, and the `onError` of `usePurgeDeletedPhotosMutation` invalidates `photoGridKeys.trashCount()` (`RefreshOnRefusal`) |
| `FileGone(p)` | the photo's `File` row goes; it stays in the trash and leaves the day lists |
| `Open` | the button shows with a count above 0; the dialog names the cached count |
| `Run` | `empty_trash_job`: every photo of `trashed_photos(user)` is removed |
| `JobEnd` | `useFollowEmptyTrashJob`: `invalidatePhotoLists` |

Constants: `Photos = {p1, p2, p3}` (any start in and out of the trash, with or without a file), `UseListed`, `RefreshOnToggle`, `RefreshOnPurge`, `RefreshOnDuplicates`, `RefreshOnRefusal`.

| Config | Kind | Expected |
|---|---|---|
| EmptyTrashCount | code | ok |
| EmptyTrashCountListed | the code before 1.8.0: the count from the day lists | EmptyDeletesConfirmed |
| EmptyTrashCountNoPurgeRefresh | mutation `RefreshOnPurge = FALSE` | CountMatchesTrash |
| EmptyTrashCountNoToggleRefresh | mutation `RefreshOnToggle = FALSE` | CountMatchesTrash |
| EmptyTrashCountNoDuplicateRefresh | mutation `RefreshOnDuplicates = FALSE` | CountMatchesTrash |
| EmptyTrashCountNoRefusalRefresh | mutation `RefreshOnRefusal = FALSE` | CountMatchesTrash |

- Up to 1.7.0 a photo in the trash whose file record was gone was deleted by **Empty trash** but left out of its count, and alone in the trash it hid the button.
- Empty trash deletes the trash as it is when the job runs (the user guide: every photo in your trash), so a photo trashed elsewhere while the dialog is open is deleted with the others; `EmptyDeletesConfirmed` leaves that case out through `dirty`.

## DerivedFiles

Promise: a file in use is never deleted (`FilesInUseKept`): thumbnails, edit files and face crops of a photo in the library, whatever database the server was started with in between. The files of a photo whose row is gone leave the disk (`NothingLeftBehind`), also when the process dies between the commit and the unlink. They are named after `Photo.image_hash`, and the same file added to the library again gets the same names. Thumbnails can be made again; a rendition marked ready and a face crop cannot.

| Action | Backend |
|---|---|
| `Delete` | a commit that takes the row: `cleanup_deleted_photos`, `delete_missing_photos`, or a re-key to a new picture (`_become_new_picture`). With `Record` the same transaction writes `DerivedFileRemoval` rows (`apps/backend/api/photos/file_removal.py` `remove_files_named_after`, `remove_file`) |
| `SettleOne` | `settle_removal`, an `on_commit` hook. Edit files: `_remove_unless_edited` with the PhotoEdit and Photo rows locked. A crop or an extracted motion video: only the file that was recorded, by size and modification time, and in a replay not one a Face or File row names |
| `SettleThumb`, `UnlinkThumb`, `Again` | `_remove_unused_thumbnails`: no photo and no Thumbnail row uses the hash; the unlink; `_render_again_if_taken` requests a render for a photo that took the hash meanwhile, and a replay does the same for one it finds without thumbnails |
| `Kill`, `Replay` | the process dies; `replay_file_removals`, every 10 minutes, settles records older than 10 minutes |
| `SwitchDb` | the server runs on an empty or older database, or one still being restored, with the same media folder, and later on the right one again. Records are rows of the right database |
| `Insert`, `Make` | `_insert_photo`, then its thumbnails (kept or rendered), edit and crops |
| `AbsenceSweep` | mutation: an earlier version of this fix deleted files no row knows |

| Config | Record | AskAgain | ByAbsence | CanKill | AddAgain | OtherDb | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| DerivedFiles | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | code | ok |
| DerivedFilesNoRecheck | TRUE | FALSE | FALSE | FALSE | TRUE | FALSE | mutation: the code before 1.8.0 | FilesInUseKept |
| DerivedFilesNoRecord | FALSE | TRUE | FALSE | TRUE | FALSE | FALSE | mutation: the code before 1.8.0 | liveness NothingLeftBehind |
| DerivedFilesByAbsence | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | mutation | FilesInUseKept |

- The model found one more step in the fix itself: killed between the unlink and the second look, a photo added meanwhile had no thumbnails, and the replay saw its hash in use and did nothing. The replay now asks for a render when the thumbnails are missing. Tests: `api/tests/photos/test_derived_file_cleanup.py`.
- Files left behind by a release before 1.8.0 have no record and stay. A record in a restored backup removes nothing the restored database uses; files that only the newer, lost database used can go, as that database's photos are gone too.

## OutsideLibrary

Promise: the job an admin starts after changing a user's library folder (`apps/backend/api/photos/outside_library.py` `trash_photos_outside_library_job`) only trashes photos that are outside the library at that moment and not on their way into it (`OnlyPhotosOutside`), and it ends (`JobEnds`). Meanwhile the folder is set back or added again, photos are moved into the library, restored, or deleted permanently.

| Action | Backend |
|---|---|
| `Pass` | the photos outside, listed once for the progress; the job goes over the list twice |
| `StepCheck`, `StepTrash` | `_trash_still_outside`, one transaction per step of 500: `share_library_folders`, the owner's row again, `lock_photos` (`FOR NO KEY UPDATE`), then the locked photos that are outside, whose file nobody claims (`file_free`) and that have no interrupted move (`SkipBusy`), `trash_photos` |
| `SetBack` | a folder change, which holds `hold_library_folders` |
| `MoveBegin`, `MoveCommit` | `_holding_file`: the claim, an UPDATE of the Photo row that waits for the step, then `_refuse_gone`; `Journal.end` and `record_new_paths` |
| `Restore`, `Remove` | `restore_photos`, `remove_photo` |

| Config | Recheck | StepLock | SkipBusy | Kind | Expected |
|---|---|---|---|---|---|
| OutsideLibrary | TRUE | TRUE | TRUE | code | ok |
| OutsideLibraryListedOnce | FALSE | FALSE | FALSE | mutation: the code before 1.8.0 | OnlyPhotosOutside |
| OutsideLibraryUnlocked | TRUE | FALSE | TRUE | mutation | OnlyPhotosOutside |
| OutsideLibraryDuringMove | TRUE | TRUE | FALSE | mutation: an earlier version of the fix | OnlyPhotosOutside |

- An admin who set the folder back while the job ran still saw the rest of the photos go to the trash, a photo moved into the library meanwhile went with them, and a photo deleted permanently was marked as trashed again. A photo that is busy in both passes (a move that takes longer than the job) stays where it is, and the job's result counts it (`still_outside_count`). Both passes stop on a cancel. Tests: `api/tests/photos/test_outside_library.py`, and on PostgreSQL `test_library_trash_postgres.py`.
- The step takes the Photo rows `FOR NO KEY UPDATE`, so that giving a things album a cover of a photo it holds does not wait for it.

## EditFiles

Promise: an edit keeps its files (`EditKeepsItsFiles`), and those of a photo whose row goes are removed (`OldFilesGo`). A photo removed more than 30 days ago is purged while the same file, added again under the same `image_hash`, is edited. With `RowStays` the photo is not purged but forgets its edit, because its picture was replaced or a video stands in for it (`apps/backend/api/editing/renditions.py` `forget_edit`, from `rekey_replaced_file` and `follow_main_file`), or because the user reverts it (`reset_edit`); its edit row stays and shows nothing.

| Action | Backend |
|---|---|
| `Check`, `Commit` | `apps/backend/api/photos/file_removal.py` `remove_files_of_deleted_edit` in the purge's transaction, and its commit |
| `Remove` | `_remove_unless_edited` (`Locked`): the PhotoEdit rows, then the Photo rows with the hash locked (`lock_shown_edits`), and the files go only when no edit is left; `_after_store` does the same after a revert; before 1.8.0 they went when `Check` had found none |
| `SaveStart`, `SaveCommit`, `Rendition` | `api/editing/renditions.py` `_store` under its Photo row lock, then `render_rendition` |

| Config | Locked | RowStays | Unchecked | CountsEmpty | Kind | Expected |
|---|---|---|---|---|---|---|
| EditFiles | TRUE | FALSE | FALSE | FALSE | code | ok |
| EditFilesForgotten | TRUE | TRUE | FALSE | FALSE | code | ok |
| EditFilesCheckedInside | FALSE | FALSE | FALSE | FALSE | mutation: the code before 1.8.0 | EditKeepsItsFiles |
| EditFilesForgottenUnchecked | TRUE | TRUE | TRUE | FALSE | mutation: the code before 1.8.0 | EditKeepsItsFiles |
| EditFilesForgottenCountsEmpty | TRUE | TRUE | FALSE | TRUE | mutation | OldFilesGo |

- Replacing the picture of one photo, or reverting its edit, removed the edit files another edited photo with the same hash still showed (`EditFilesForgottenUnchecked`). The check leaves out edits that show nothing, or the forgotten edit itself would keep the files for good.
- An edit saved between the check and the commit lost its full-size rendition, and the photo was served at preview size from then on.

## Not modelled

`ScanFinds` reaches a staged file only when the process that staged it has died, and never between the sweep's reference check and its delete. These are assumptions of the model, not guards in the code: they stand for a scanner of 1.7.0 during a rolling deploy, since a scan of 1.8.0 never reads a staged file. Without them the model finds the sweep deleting, or leaving stale, the staged file such a scan indexed (the reviewer's mutations of both guards). The residual risk is a removed photo's file, indexed by an old scanner at its staged path, being deleted or going stale; never a live photo's file. Also not modelled: `restore_photos` picking a new primary for a stack whose primary is in the trash, and the sweep restoring when the same-hash rows elsewhere all point at missing files.

The edit files of a revert or a changed main file when the process dies before their unlink (they go with the photo), a pg_restore that is running while a replay settles a record of a photo not restored yet, stored album and tag counts after a removal, PostgreSQL lock waits and deadlocks, and the exact copies (`FileCopy`) a permanent delete leaves on disk, which is by design: the copy in the other folder stays and comes back as a photo of its own on the next scan.
