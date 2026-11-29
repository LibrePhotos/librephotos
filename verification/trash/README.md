# trash

TLA+ models of the permanent delete of a photo (with its stacks, duplicate groups and files), the trash retention, and **Remove missing photos** racing a scan.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 94bd69a5e plus the fix of 1.8.0 (`fix/race-trash`).

## RemoveGroups

Promises (`apps/backend/api/photos/files.py` `remove_photo`; user guide `trash.md`):

- a file another photo still uses is only unlinked, and a file nobody uses any more is deleted, row and disk file (`NoLiveFileDeleted`, `FileMatchesRows`);
- all or nothing: the photo stays in the trash with every file it had, or it is removed and its files are gone, nothing left renamed aside (`FileMatchesRows`);
- a stack with live photos shows one of them in the timeline through its primary photo (`StackShown`, `apps/backend/api/timeline/photos.py` `shown_in_stack_q`), and a stack left with one photo is dissolved (`NoSingletonStack`).

One process per photo in `Removers` runs `remove_photo` for it, each in its own transaction. A process can be hard-killed at any point.

| Action | Backend |
|---|---|
| `Mark` | `transaction.atomic()` + `_mark_removed`: the conditional `UPDATE` (in the trash, not removed). SQLite takes the write lock here |
| `Dissolve` | `_dissolve_groups`: with `Fix`, `select_for_update` of the photo's stacks and duplicate groups by pk; `photo.stacks.clear()`; `group.photos.filter(removed=False).count() <= 1` dissolves; with `Fix`, `auto_select_primary()` when the removed photo was the primary |
| `Unlink` | `_unlink_files`: with `Fix`, `select_for_update` of the photo's `File` rows by pk; the `shared` check; `file.delete()` for an unshared file |
| `Stage` | `_stage_for_deletion`: `os.replace(path, "<path>.<hex>.librephotos-deleting")` |
| `Commit` | the commit of the atomic block |
| `OnDelete` | the `on_commit` `_delete_staged`: `os.remove` of the renamed file |
| `Die` | a hard kill: uncommitted writes roll back, a renamed file stays renamed |
| `RecoverAside` | `Fix` and `Recover`: `sweep_staged_deletions`, run by `manage.py start_cleaning_service` before the workers and the web server start, so only for a dead process: back to its path while its `File` row exists, deleted otherwise |

Constants: `Backend` (`"pg"`: READ COMMITTED, each statement sees committed rows plus its own writes; `"sqlite"`: BEGIN IMMEDIATE serializes the removals), `Removers`, `Kill`, `Fix` (TRUE: the code since 1.8.0; FALSE: the code before it), `Recover` (the start-up sweep), `NoSharedCheck` (mutation: drops the `shared` test), `SharedFile` (the photos sharing one file), `StackInit` (the photos of one stack; `A` is its primary).

| Config | Backend | Removers | Kill | Fix | Recover | NoSharedCheck | SharedFile | StackInit | Invariants | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| RemoveGroupsStackPg | pg | {A} | FALSE | TRUE | TRUE | FALSE | {} | {A, B, C} | StackShown | code | ok | |
| RemoveGroupsStackSqlite | sqlite | {A} | FALSE | TRUE | TRUE | FALSE | {} | {A, B, C} | StackShown | code | ok | |
| RemoveGroupsStackPgBroken | pg | {A} | FALSE | FALSE | FALSE | FALSE | {} | {A, B, C} | StackShown | mutation: no new primary | StackShown | 1 |
| RemoveGroupsStackSqliteBroken | sqlite | {A} | FALSE | FALSE | FALSE | FALSE | {} | {A, B, C} | StackShown | mutation: no new primary | StackShown | 1 |
| RemoveGroupsSingletonPg | pg | {B, C} | FALSE | TRUE | TRUE | FALSE | {} | {A, B, C} | NoSingletonStack | code | ok | |
| RemoveGroupsSingletonSqlite | sqlite | {B, C} | FALSE | TRUE | TRUE | FALSE | {} | {A, B, C} | NoSingletonStack | code | ok | |
| RemoveGroupsSingletonPgBroken | pg | {B, C} | FALSE | FALSE | FALSE | FALSE | {} | {A, B, C} | NoSingletonStack | mutation: no stack lock | NoSingletonStack | 5 |
| RemoveGroupsSharedFilePg | pg | {A, B} | FALSE | TRUE | TRUE | FALSE | {A, B} | {} | NoLiveFileDeleted FileMatchesRows | code | ok | |
| RemoveGroupsSharedFileSqlite | sqlite | {A, B} | FALSE | TRUE | TRUE | FALSE | {A, B} | {} | NoLiveFileDeleted FileMatchesRows | code | ok | |
| RemoveGroupsSharedFilePgBroken | pg | {A, B} | FALSE | FALSE | FALSE | FALSE | {A, B} | {} | NoLiveFileDeleted FileMatchesRows | mutation: no file lock | FileMatchesRows | 5 |
| RemoveGroupsSharedFileSqliteNoSharedCheck | sqlite | {A, B} | FALSE | FALSE | FALSE | TRUE | {A, B} | {} | NoLiveFileDeleted FileMatchesRows | mutation: no shared check | NoLiveFileDeleted | |
| RemoveGroupsKillSqlite | sqlite | {A} | TRUE | TRUE | TRUE | FALSE | {A} | {} | NoLiveFileDeleted FileMatchesRows | code | ok | |
| RemoveGroupsKillPg | pg | {A, B} | TRUE | TRUE | TRUE | FALSE | {A, B} | {} | NoLiveFileDeleted | code | ok | |
| RemoveGroupsKillSqliteBroken | sqlite | {A} | TRUE | TRUE | FALSE | FALSE | {A} | {} | NoLiveFileDeleted FileMatchesRows | mutation: no start-up sweep | FileMatchesRows | 4 |
| RemoveGroupsFixedPg | pg | {A, B} | TRUE | TRUE | TRUE | FALSE | {A, B} | {A, B, C} | all four | code, everything at once | ok | |
| RemoveGroupsFixedSqlite | sqlite | {A, B} | TRUE | TRUE | TRUE | FALSE | {A, B} | {A, B, C} | all four | code, everything at once | ok | |
| RemoveGroupsFixedPgBC | pg | {B, C} | TRUE | TRUE | TRUE | FALSE | {B, C} | {A, B, C} | all four | code, everything at once | ok | |
| RemoveGroupsFixedPgBrokenNoSharedCheck | pg | {A, B} | TRUE | TRUE | TRUE | TRUE | {A, B} | {A, B, C} | all four | mutation: no shared check | NoLiveFileDeleted | |
| RemoveGroupsFixedPgBrokenNoRecover | pg | {A, B} | TRUE | TRUE | FALSE | FALSE | {A, B} | {A, B, C} | all four | mutation: no start-up sweep | FileMatchesRows | 4 |

- 1: deleting a stack's primary photo left the stack pointing at it, so the rest of the stack vanished from the timeline.
- 4: a kill during a permanent delete stranded the renamed files: before the commit the photo kept its row with its file moved away, after it the renamed file stayed on disk.
- 5: on PostgreSQL two concurrent removals read the stack count and the shared-file check before the other committed, leaving a stack with one photo or an orphan file that the next scan imports as new.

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
| TrashRetentionFixed | TRUE | TRUE | NoRestoredPurged RetentionHonoured | code (the fix as first modelled) | ok | |
| TrashRetentionOnlyRestore | TRUE | FALSE | NoRestoredPurged | the restore check alone | ok | |
| TrashRetentionBrokenNoExpiryCheck | TRUE | FALSE | NoRestoredPurged RetentionHonoured | mutation: the code before 1.8.0 | RetentionHonoured | 3 |
| TrashRetentionBrokenNoTrashCheck | FALSE | FALSE | NoRestoredPurged | mutation: no trash check | NoRestoredPurged | |

- 3: a photo restored and trashed again while the cleanup ran was deleted at once, though its time in the trash had started over.

## DeleteMissing

Promise (user guide `trash.md` "Deleting missing images"): **Remove missing photos** (`apps/backend/api/albums/auto_albums.py` `delete_missing_photos`) never deletes a photo that has a file again when it is deleted. A scan meanwhile relinks a photo whose file is back (`apps/backend/api/directory_watcher/file_handlers.py` `group_files_into_photo`) or detaches a file that is gone (`api/photos/files.py` `detach_missing_files`).

| Action | Backend |
|---|---|
| `Snapshot` | `missing_pks = owned_by(user).missing()` once |
| `DeleteBatch` | `"code"`: `filter(pk__in=batch).delete()`; `"fixed"`: `_lock_still_missing` in one transaction (`select_for_update` of the batch, `.missing()` again, delete those) |
| `Recheck`, `DeleteChecked` | mutation `"recheck_unlocked"`: the re-filter and the delete as two unlocked steps |
| `Relink`, `Detach` | the scan |

Constants: `Photos`, `BatchSize`, `Mode`, `MaxScanSteps`. On PostgreSQL the scan's through-row `INSERT` takes a key-share lock on the photo row, so it waits for the batch's `FOR UPDATE`; SQLite serializes writers.

| Config | Mode | Kind | Expected | Finding |
|---|---|---|---|---|
| DeleteMissing | "fixed" | code | ok | |
| DeleteMissingFixed | "fixed" | code (the fix as first modelled) | ok | |
| DeleteMissingBrokenNoRecheck | "code" | mutation: the code before 1.8.0 | OnlyMissingDeleted | 2 |
| DeleteMissingFixedBrokenUnlocked | "recheck_unlocked" | mutation: re-filter without the lock | OnlyMissingDeleted | |

- 2: a photo a scan relinked after the job listed it was deleted by pk; its file was left without a photo and came back as a new one on the next scan.

## Not modelled

Thumbnail and face-crop clean-up, rendition files, stored album and tag counts after a removal, PostgreSQL lock waits and deadlocks, and the exact copies (`FileCopy`) a permanent delete leaves on disk, which is by design: the copy in the other folder stays and comes back as a photo of its own on the next scan.
