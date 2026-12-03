# platform

TLA+ models of the runtime platform: the SQLite backup before `migrate`, saving error reports, the standalone app's data-folder lock, preparing and swapping an update of the standalone app, the secret key, and starting an upgrade task.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at e9df8bdc9 plus the fix of 1.8.0 (`fix/race-platform`).

## BackupPrune

Promises (`apps/backend/api/runtime/db_backup.py` `backup_database`; docs `installation/upgrading.md`): `migrate` never runs without a copy of the data it is about to change (`BackedUpBeforeMigrate`); while the database holds some of a release's migrations, the copy of its data from before them is still in `db/backups` (`RestorePointKept`), and it is the newest copy named after that release (`NewestIsPreUpgrade`).

| Action | Code |
|---|---|
| `Backup` | `backup_database(only_if_pending=True)` before `migrate`: with `Fix = "strict"` none when `restore_point` finds a copy this release and git hash made "before migrating" whose pending list holds every pending migration and more (so this release's `migrate` applied some since, and nothing else wrote: the release before refuses a database with them, librephotos.E002), the newest such copy; else `backup_sqlite` and `prune_backups(keep)` |
| `Apply` | `migrate` commits the next migration |
| `Fail` | a migration raises or the process is killed: the earlier ones stay applied |
| `Restart` | the entrypoint's `until prepare_database` loop, or the user starting the Windows or macOS app again |
| `Restore`, `RunOld` | the docs' "Going back": a copy from before the update over the database, then the release before runs and changes the data |

Constants: `N` migrations, `Keep` copies, `MaxStarts` retries and restores, `MaxGen` data versions, `Fix` (`"strict"`: the code since 1.8.0; `"subset"`: the first draft, any copy of ours whose list holds the pending ones; `"none"`: the code before). Which matching copy is reused does not change what is backed up (any match means one was made for the current data); the code names the newest.

| Config | Kind | Expected | Finding |
|---|---|---|---|
| BackupPruneCode | code | ok | |
| BackupPruneBrokenNoSkip | the code before 1.8.0 | RestorePointKept | 1 |
| BackupPruneBrokenNoSkipNewest | the code before 1.8.0 | NewestIsPreUpgrade | 1 |
| BackupPruneBrokenStaleCopy | mutation `Fix = "subset"`: a restored copy, used by the release before, is reused | BackedUpBeforeMigrate | |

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
| `Launch` | `instance_lock.acquire`, from `run_server` and again on each poll of `_wait_for_other_instance`: the exclusive lock on `librephotos.lock` (`flock`, `msvcrt.locking`), held for the root's life |
| `CheckMembers` | `Design = "members"`: `no_members_left`, an exclusive try-lock of `librephotos.members.lock` released at once; it fails while a child holds its shared lock there (`watch_root` calls `hold_shared`), and then `acquire` lets go of the main lock too |
| `DropEx`, `Share` | `Design = "downgrade"`: a `flock` conversion of the main lock to a shared one that releases before it relocks |
| `Migrate`, `Serve`, `DieLaunch` | `prepare_database`, the sidecars and server, a launch that dies |

`LateJoin` and `LateExit` are a child the old root started just before it died: `watch_root` takes its shared lock, then checks `root_alive` before the child does anything and exits when the root is gone (`LateChecksRoot`); one still holding its lock keeps a new start waiting until its root-watch thread ends it. A child that only checks on that thread can join a new instance's members after its check and write alongside it.

| Config | Kind | Expected | Finding |
|---|---|---|---|
| InstanceLockPosix, InstanceLockWindows | code | ok | |
| InstanceLockPosixBrokenRootOnly | the code before 1.8.0: only the root holds a lock | OneInstance | 3 |
| InstanceLockPosixBrokenDowngrade | mutation: the first draft, the root's lock converted to a shared one | OneInstance | |
| InstanceLockPosixBrokenLateAsync | mutation `LateChecksRoot = FALSE`: the late child checks its root only on the root-watch thread | OneInstance | |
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

## SettingsSync

Promises: after two saves of the automatic scan at once, the schedule is the one the setting names (`ScheduleFollowsSetting`); servers starting at once make one schedule per function (`OneSchedule`); a failed check for updates never hides a release another check found (`ReleaseKept`); nobody waits for ever (`AllEnd`).

| Action | Code |
|---|---|
| `Write` | `SiteSettingsView.post` (`apps/backend/api/views/site_settings.py`): each setting is its own commit |
| `Hold`, `Read`, `Apply` | `sync_scan_schedule` (`apps/backend/api/directory_watcher/scan_schedule.py`), `ensure_schedule` (`apps/backend/api/jobs/queue.py`) and `_keep_result` (`apps/backend/api/updates/check.py`): one transaction under a PostgreSQL advisory lock (`api/runtime/db_locks.py`); SQLite's `BEGIN IMMEDIATE` |

| Config | Kind | Expected | Finding |
|---|---|---|---|
| SettingsSync | code | ok | |
| SettingsSyncBrokenScan | the code before 1.8.0 | ScheduleFollowsSetting | 16 |
| SettingsSyncBrokenStart | the code before 1.8.0 | OneSchedule | 17 |
| SettingsSyncBrokenRelease | the code before 1.8.0 | ReleaseKept | 18 |

- 16: of two saves of the automatic scan at once, the slower one could remove the schedule the faster one had just made (or the other way round), so the setting said `Every day` and nothing was scheduled.
- 17: two servers starting at once each created the same schedule, and its task then ran twice, every time.
- 18: a failed check for updates wrote back the release it had read before another check stored a newer one.

## SettingDefault

Promise (`apps/backend/api/runtime/site_settings_backend.py`): what an admin saved in the site settings stays until the next save (`SavedStays`), also when it is the first save of that setting and other processes read it at that moment; every read answers (`ReadsAnswer`).

| Action | Code |
|---|---|
| `Look`, `Fill` | `SiteSettingsBackend.get`: no row for the setting yet, so its default is inserted unless a row came meanwhile (`Keeps`: `bulk_create(ignore_conflicts=True)`), and the value is read again |
| `Save` | `POST /api/sitesettings/` |

| Config | Kind | Expected | Finding |
|---|---|---|---|
| SettingDefault | code | ok | |
| SettingDefaultBroken | the code before 1.8.0: constance's own backend writes the default over the row | SavedStays | 20 |

- 20: the first read of a setting writes its default; when an admin's first save of it came between the two, the default replaced what was saved (an update check turned off was on again).

## SwitchCache

Promise (`apps/backend/api/runtime/features.py` `_SiteSwitches`): once a switch was saved in a process, its threads answer with it (`OwnSaveSeen`); a save in another process is seen when the copy runs out (`NewestSeen`).

| Action | Code |
|---|---|
| `Read`, `Keep` | `_site_switches`: `fresh`, `_read_site_switches`, `keep`, which drops what it read when a change was counted since `fresh` (`Counted`) |
| `Save`, `Drop` | constance commits the row, then `config_updated` -> `forget_site_switches` -> `drop` |
| `Elsewhere`, `Expire` | another process saves; `CACHE_SECONDS` |

| Config | Kind | Expected | Finding |
|---|---|---|---|
| SwitchCache | code | ok | |
| SwitchCacheBroken | the code before 1.8.0 | OwnSaveSeen | 19 |

- 19: a request that read the switches while another one saved them kept the old values for a minute in the process that had just saved.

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

Email settings are not modelled: each save is one `UPDATE` of the columns it was sent (`save(update_fields=...)` in `api/serializers/email_config.py`), and since 1.8.0 the card sends only the fields the admin changed (`changedSettings` in `apps/frontend/src/components/settings/EmailSettings.tsx`, rebased on the server's values when they change), so two admins saving different fields keep both. Every email reads the row when it is sent (`DynamicEmailBackend`). The other site settings are one row each, written by one `UPDATE` and read from the database on every use; only the feature switches have a copy per process (SwitchCache), and only a setting's first read writes (SettingDefault).
