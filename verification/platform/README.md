# platform

TLA+ models of the runtime platform: the SQLite backup before `migrate`, saving error reports, the standalone app's data-folder lock, preparing and swapping an update of the standalone app, the secret key, and starting an upgrade task.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at e9df8bdc9 plus the fix of 1.8.0 (`fix/race-platform`).

## BackupPrune

Promise (`apps/backend/api/runtime/db_backup.py` `backup_database`; docs `installation/upgrading.md`): while the database holds some of a release's migrations, the copy from before them is still in `db/backups` (`RestorePointKept`), and it is the newest copy named after that release (`NewestIsPreUpgrade`).

| Action | Code |
|---|---|
| `Backup` | `backup_database(only_if_pending=True)` before `migrate`: with `Fix = "skip_resumed"` none when `restore_point` finds a copy this release and git hash made "before migrating" whose pending migrations include every one still pending; else `backup_sqlite` and `prune_backups(keep)` |
| `Apply` | `migrate` commits the next migration |
| `Fail` | a migration raises or the process is killed: the earlier ones stay applied |
| `Restart` | the entrypoint's `until prepare_database` loop, or the user starting the Windows or macOS app again |

Constants: `N` migrations, `Keep` copies, `MaxStarts` retries, `Fix` (`"skip_resumed"`: the code since 1.8.0; `"none"`: the code before).

| Config | Kind | Expected | Finding |
|---|---|---|---|
| BackupPruneCode | code | ok | |
| BackupPruneBrokenNoSkip | the code before 1.8.0 | RestorePointKept | 1 |
| BackupPruneBrokenNoSkipNewest | the code before 1.8.0 | NewestIsPreUpgrade | 1 |

## ErrorRepeat

Promise (`apps/backend/api/error_reports/store.py` `save_event`, `background.py`): the same error within a day is one report, counted once per occurrence (`OneReport`, `CountedOnce`), so it is shared once.

| Action | Code |
|---|---|
| `Error` | the transport queues an event in that process |
| `Take` | the background thread runs `save_event`; with `AtomicSave` the find and the create or count are one step: `transaction.atomic()` and `hold_fingerprint` (a PostgreSQL advisory lock on the fingerprint; SQLite's `BEGIN IMMEDIATE`) |
| `Read`, `Write` | without `AtomicSave`: the find, then the create (and `share_new_report`) or the count, in autocommit |
| `Fork` | a worker is forked; with `ClearOnFork` `start_empty_after_fork` gives it an empty queue |

| Config | Kind | Expected | Finding |
|---|---|---|---|
| ErrorRepeatCode | code | ok | |
| ErrorRepeatBroken | the code before 1.8.0 | OneReport | 2 |
| ErrorRepeatBrokenUnlocked | mutation: no lock, fork reset kept | OneReport | 2 |
| ErrorRepeatBrokenForkKeepsQueue | mutation: no fork reset | CountedOnce | |

## InstanceLock

Promise (`apps/backend/librephotos/instance_lock.py`, `root_watch.py`, `standalone.py` `run_server`): nothing migrates or serves a data folder while another instance's processes still write to it (`OneInstance`).

| Action | Code |
|---|---|
| `KillRoot` | Task Manager, Force Quit or a crash of the root; on Windows the job object ends every child with it |
| `ChildrenExit` | `root_watch.exit_with_root` in each child notices and exits |
| `Launch` | `instance_lock.acquire`: an exclusive `flock` (POSIX) or `msvcrt.locking` (Windows), then on POSIX a shared one; with `ChildrenHoldLock` each child holds a shared lock too (`watch_root` calls `hold_shared`), so the folder is free only once the last process is gone |
| `Retry` | `_wait_for_other_instance` tries `acquire` again on each poll and starts once it gets the lock |
| `Migrate`, `Serve`, `DieLaunch` | `prepare_database`, the sidecars and server, a launch that dies |

| Config | Kind | Expected | Finding |
|---|---|---|---|
| InstanceLockPosix, InstanceLockWindows | code | ok | |
| InstanceLockPosixBrokenRootOnly | the code before 1.8.0: only the root holds the lock | OneInstance | 3 |
| InstanceLockNoLockFile | mutation: only the health check | OneInstance | |

## StageMarker

Promise (`apps/backend/api/updates/stage.py` `stage_release`): a later try never meets a folder the updater made but cannot use (`NeverInTheWay`).

| Action | Code |
|---|---|
| `Try` | `is_staged` is ready; `staged.exists()` is `folder_in_the_way`; else download, verify and unpack |
| `WriteMarkerFirst` | the marker in the program (Windows) or, with `Fix`, beside the staged folder (macOS) before the rename; a failed rename removes it again |
| `Rename` | `program.rename(staged)` |
| `WriteMarkerAfter` | macOS before 1.8.0: the marker after the rename |
| `Kill` | the app is quit or crashes mid-way |

| Config | Kind | Expected | Finding |
|---|---|---|---|
| StageMarkerMac, StageMarkerWindows | code | ok | |
| StageMarkerMacBrokenMarkerAfter | the code before 1.8.0 | NeverInTheWay | 4 |

## FolderSwap

Promise (`apps/backend/librephotos/updater.py` `apply_swap`): once nothing runs the swap any more, starting LibrePhotos starts a release (`StartsARelease`). Actions `R0` to `R2` are the renames, `Kill` ends the finisher between them, `UserStarts` starts the program folder's binary; with `Recover` a launcher outside the folder renames `librephotos-old` back first.

| Config | Kind | Expected | Finding |
|---|---|---|---|
| FolderSwapCode | code | StartsARelease | 5 (open) |
| FolderSwapFixed | model of the proposed fix | ok | |

## SecretKey

Promise (`apps/backend/librephotos/secret_key.py` `load_or_create_secret_key`): every process signs with the key the file keeps (`OneKey`), and an upgrade keeps the old key (`KeepsLegacy`). `_publish` links a temporary file into place, which fails when the key exists.

| Config | Kind | Expected | Finding |
|---|---|---|---|
| SecretKeyFresh, SecretKeyLegacy | code | ok | |
| SecretKeyReplaceBroken | mutation: `os.replace` instead of `os.link` | OneKey | |

## UpgradeStart

Promise (`apps/backend/api/jobs/upgrade_tasks.py` `_start_once`, `_start_locked`): an upgrade task's job is queued once (`QueuedOnce`), and a startup and the admin's Start never wait for each other (`NoWaitCycle`; PostgreSQL would abort one).

| Action | Code |
|---|---|
| `Begin` | `transaction.atomic()` (SQLite: `BEGIN IMMEDIATE`) |
| `SUsers`, `SUpdate`, `SCheck` | `_start_once`: with `Fix` `lock_all_starts` first, then `_record_start` (the conditional `UPDATE`), then `_queue` and its `_refuse_running` |
| `AUsers`, `ABusy`, `ARecord` | `_start_locked`: `lock_all_starts`, `_refuse_while_busy` and `_queue`, `_record_start` |
| `Commit`, `Abort`, `Failed` | the commit, a rollback (a refusal, a kill, a deadlock victim) |

| Config | Kind | Expected | Finding |
|---|---|---|---|
| UpgradeStartPg, UpgradeStartSqlite | code | ok | |
| UpgradeStartPgBrokenOrder | the code before 1.8.0 | NoWaitCycle | 6 |
| UpgradeStartNoBusyCheck | mutation: the admin's Start skips the busy checks | QueuedOnce | |

- 1: retrying a failed `migrate` backed up the half-migrated database each time and pruned, so the copy the docs say to restore was the half-migrated one, and after three retries none from before the update was left.
- 2: one error raised in two processes made two new reports, and both were shared.
- 3: a relaunch right after a hard kill of the root process migrated while the old instance's children still wrote (Linux and macOS).
- 4: on macOS a kill between the rename and the marker blocked every later update with `folder_in_the_way`.
- 5: a kill between the two folder renames leaves no program folder. Open: the fix needs a launcher outside the swapped folder.
- 6: a startup and the admin's Start took the task row and the User rows in opposite order and deadlocked on PostgreSQL.

The email settings (`api/serializers/email_config.py`) are not modelled: since 1.8.0 a save writes only the fields it was sent (`save(update_fields=...)`), so two admins saving different fields keep both.
