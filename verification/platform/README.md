# platform

TLA+ models of the runtime platform: the SQLite backup before `migrate`, saving error reports, which failures of the environment become error reports, the standalone app's data-folder lock, preparing and swapping an update of the standalone app, the secret key, starting an upgrade task, model downloads, the sidecar watchdog, the face service's replicas, quitting the standalone app, its port, what a failed start leaves behind, its own window on Windows and the Mac, two releases on one queue, the format of the stored passwords across releases, what follows from the site settings, and the update check's server id.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at e9df8bdc9 plus the fix of 1.8.0 (`fix/race-platform`); ModelInstall, ModelPick, RollingDeploy, SidecarSupervisor, AppQuit, SettingsSync, SettingDefault and SwitchCache at 2b0bc57f1 plus the fixes of the PR that added them; PortChoice, StartFailure and QuitSignal at d01d7ec55 plus the fixes of the PR that added them; QuitFromPage and UpdateNotice at a7b501203 plus the fixes of the PR that added them; StartWithComputer at 4dd75e1a2 plus the PR that added it; EncryptedFieldFormat at b910fd554 plus the PR that added it; UpdateCheckId at 120aeb708 plus the PR that added it; UpdateCheckOptOut at 2f717a650 plus the PR that added it; ReplicaScale at b910fd554 plus the PR that added it; ReportNoise at fa7a8c8e7 plus the PR that added it, its shutdown cancellation at 403458d0c plus the PR that added it. ReportRelease at 36c95c9c7 plus the PR that added it (and the tracker's `feat/triage-tags-resolve-in-release` branch of derneuere/librephotos-errors). AppWindowMac and AppWindowWindows at 59552164b plus the PR that added them; AppWindowMacPasswords at 75a8ff86c plus the PR that added it. SelfInstall at 75a8ff86c plus the PR that added it. PortShare, LinuxTray and LinuxInstall at ce5c6bb01 plus the PR that added them. FolderSwap at 9053731a4 plus the PR that added the waits.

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

## ReportNoise

Promises (`apps/backend/api/error_reports/capture.py` `_drop_noise`, `api/runtime/ml_models.py` `_try_download`, `api/views/sso.py` `_oidc_view`; docs `user-guide/error-reporting.md`, `user-guide/settings/single-sign-on.md`): a failure of the environment (the database host gone while Django connects, a model server that never answers, a sign-in provider that cannot be reached, a response uvicorn ends because it still streams when the server stops) never becomes an error report (`NoEnvironmentReport`); the user still learns why: the job fails with its message, the login page says the provider cannot be reached (`SaysWhy`); a failed query, an error page from the model server and any other error uvicorn logs for a request are still reported (`CodeErrorsReported`).

| Action | Code |
|---|---|
| `DbDown` | a request or a worker's lease renewal fails in `get_new_connection` and logs the `OperationalError` |
| `QueryFails` | a query on an open connection raises `OperationalError` |
| `Attempt` | one try of `_fetch`, resumed with a `Range` header after a cut |
| `Exhausted` | the last try failed: `_try_download` records the failure for the job's message; with `ExhaustedAsWarning` it logs a warning |
| `HttpError` | the model server answers with an error status: logged with `logger.exception` |
| `SsoLogin` | `openid_config` raises `requests.ConnectionError` or `requests.Timeout`; with `SsoRedirect` the view answers a redirect to `/login?sso_error=provider_unreachable` (any other `requests.RequestException`, an error answer of the provider, goes to `provider_error`, also with a warning) |
| `ShutdownCut` | uvicorn stops while a response still streams to a viewer that stopped reading (a paused video): after `--timeout-graceful-shutdown` it logs "Cancel N running task(s), timeout graceful shutdown exceeded" and the request's `CancelledError` on `uvicorn.error`; `librephotos/asgi.py` `Middleware` logs a warning naming the request |
| `ServerError` | any other error `uvicorn.error` logs for a request |
| `Report` | the Sentry SDK hands an ERROR record to `_drop_noise` |

Left out: a model download that stops because the disk is full (`ENOSPC`). It is not retried, and since 1.8.0 `_try_download` logs it as a warning too.

Constants: `Attempts`, `FilterConnect` (drop an `OperationalError` raised in `get_new_connection`, anywhere in the exception chain), `FilterAllOperational` (drop every `OperationalError`), `ExhaustedAsWarning`, `SsoRedirect`, `FilterShutdown` (drop `uvicorn.error`'s cancellation message and a `CancelledError` it logs), `FilterServerLogger` (drop every `uvicorn.error` record).

| Config | Kind | Expected | Finding |
|---|---|---|---|
| ReportNoise | code | ok | |
| ReportNoiseBefore | the code before 1.8.0 | NoEnvironmentReport | |
| ReportNoiseSsoError | mutation: no redirect, a server error | SaysWhy | |
| ReportNoiseExhaustedError | mutation: an exhausted download logged as an error | NoEnvironmentReport | |
| ReportNoiseDropsQueries | mutation: every `OperationalError` dropped | liveness | |
| ReportNoiseShutdownReported | the code before 1.9.0: the shutdown cancellation reported | NoEnvironmentReport | |
| ReportNoiseDropsServerErrors | mutation: every `uvicorn.error` record dropped | liveness | |

## ReportRelease

Promises (`apps/backend/api/error_reports/store.py` `save_event`, `facts.py` `release`, and the maintainers' tracker `src/db/store.ts` `saveOne` in derneuere/librephotos-errors; docs `user-guide/error-reporting.md`): a resolved issue reopens only on a build its resolve leaves out (`NoStaleReopen`); a fix that works, resolved in the release that ships it, is not reopened by the releases before it (`FixedReleaseQuiet`); a fix that did not help is noticed, also when the server updates within a day of the last report (`FailedFixNoticed`).

| Action | Code |
|---|---|
| `Error` | the server raises the error; `save_event` counts it on a report of the last day, which with `PerReleaseRepeat` must have the same release, or makes a new report that `share_new_report` sends |
| `Expire` | a day passes (`REPEAT_WINDOW`) |
| `Update` | the server runs a newer build: a release, or a dev build (`dev+<commit>`) |
| `Deliver` | the tracker ingests one sent event: records when it first saw the release, then decides whether a resolved issue reopens |
| `Resolve` | a maintainer resolves the issue in the next release (newer than the newest release seen, `inNextRelease` and a plain resolve) or in a release not out yet (`inRelease`, inclusive) |

Left out: plain `dev` and versions that do not parse, which never reopen; several servers. A dev build from before the fix that reports for the first time after the resolve reopens the issue once: the tracker orders dev builds by when it first saw them, not by their commits, so the promises speak of releases and of dev builds as the tracker saw them.

Constants: `Builds` (in the order they were made), `DevBuilds`, `FixedFrom` (the first build with the fix), `FixWorks`, `MaxTick` (bounds the resolves), `PerReleaseRepeat`, `ReleaseAwareReopen`. Bounds: builds 1 to 4 with dev builds 2 and 3, the fix from 3 (release 4 ships it), two resolves.

| Config | Kind | Expected | Finding |
|---|---|---|---|
| ReportRelease | code, the fix did not help | ok | |
| ReportReleaseFixed | code, the fix works | ok | |
| ReportReleaseBefore | the code before 1.9.0 | FixedReleaseQuiet | |
| ReportReleaseSharedRepeat | mutation: a repeat of any release | liveness | |
| ReportReleaseReopenOnAny | mutation: the tracker reopens on any event | NoStaleReopen | |

## InstanceLock

Promise (`apps/backend/librephotos/instance_lock.py`, `root_watch.py`, `standalone.py` `run_server`): nothing migrates or serves a data folder while another instance's processes still write to it (`OneInstance`).

| Action | Code |
|---|---|
| `KillRoot` | Task Manager, Force Quit or a crash of the root; on Windows the job object ends every child with it |
| `ChildrenExit` | `root_watch.exit_with_root` in each child notices and exits |
| `Launch` | `instance_lock.acquire`, from `run_server` and again on each poll of `_wait_for_other_instance`: the exclusive lock on `librephotos.lock` (`flock`, `msvcrt.locking`), held for the root's life; a failed start lets go of it once its children are stopped (`end_failed_start`, StartFailure) |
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

Promises (`apps/backend/librephotos/updater.py` `apply_swap`, `rename_when_free`): once nothing runs the swap any more, starting LibrePhotos starts a release (`StartsARelease`); a file held in the folders for a moment (a virus scanner, a process still closing) does not fail the update (`UpdatesDespiteLock`); after the swap gives up, the release that ran before runs again (`GaveUpRunsOld`).

| Action | Code |
|---|---|
| `Rename` | one attempt of `rename_when_free` in `apply_swap`'s loop: a `PermissionError` waits `RENAME_PAUSE_SECONDS` and tries again, the last of `Tries` attempts raises |
| `Undo` | `apply_swap`'s `except` branch: each rename done is reversed through `rename_when_free` (`UndoTries` attempts), one that still fails is logged and the next one is tried |
| `Launch` | `launch_release(request.old_dir)`: the new release after the swap, the old one after `_swap_or_restore` caught the failure |
| `Lock` | something holds a file in the folders: the next 1 to `LockLen` attempts fail |
| `Kill` | the finisher ends between two steps (logging off, a shutdown, a crash) |
| `UserStarts` | the user starts the program folder's binary; with `Recover` a launcher outside the folder renames `librephotos-old` back first |

Bounds: one hold; `Tries` stands for `RENAME_TRIES` (21 attempts, 10 seconds) at 3. Left out: errors other than `PermissionError`, which fail at once (the unit tests check that).

| Config | Kind | Expected | Finding |
|---|---|---|---|
| FolderSwapCode | code | StartsARelease | 5 (open) |
| FolderSwapFixed | model of the proposed fix | ok | |
| FolderSwapLock | code, a hold shorter than the wait | ok | |
| FolderSwapLockLong | code, a hold the undo outlasts | ok | |
| FolderSwapLockOutlasts | code, a hold longer than both waits | StartsARelease | 5 (open) |
| FolderSwapLockBrokenNoRetry | mutation: each rename tried once (the code before 1.9.0) | UpdatesDespiteLock | |
| FolderSwapLockLongBrokenNoUndoRetry | mutation: the undo tried once | GaveUpRunsOld | |

## SelfInstall

Promises (`apps/backend/librephotos/self_install.py`; docs `installation/macos.md`): opened on its disk image, LibrePhotos puts itself into Applications without ever leaving a half-copied app there (`NeverHalf`), never moves the older LibrePhotos away while it runs (`OldIsClosed`) and keeps it as the way back (`OldIsKept`); wherever it is stopped, there is a LibrePhotos to open, in Applications or on the disk image (`SomethingToOpen`); the installed copy is opened once, also when macOS runs it from a read-only place (`OpensOnce`).

| Action | Code |
|---|---|
| `Decide` | `_choose`: `next_step` with `instance_lock.acquire` |
| `Agree` | `Place.ask`: a click on Install or Replace |
| `CopyStarts`, `CopyEnds` | `copy_checked`: `ditto` into `<app>-installing`, `xattr -dr`, then `codesign --verify` |
| `MoveOld`, `MoveNew` | `swap_in`: `updater.apply_swap`, or one rename |
| `OpenNew` | `open_installed`: the lock is released, `open -n -a` with `LIBREPHOTOS_JUST_INSTALLED` |
| `Eject` | `macos_app.eject_after_exit` |
| `Kill`, `Again` | the program ends between two steps; the app on the disk image is opened again |
| `StartOld`, `QuitOld` | the older LibrePhotos is opened (it needs the lock) and quit |

Left out: an undone rename (`apply_swap` undoes its own), and an older LibrePhotos running with another data folder, which holds another lock and is found by `processes_in`. Bounds: 2 kills.

| Config | Kind | Expected | Finding |
|---|---|---|---|
| SelfInstallFirst, SelfInstallReplace | code | ok | |
| SelfInstallBrokenNoLock | mutation: the lock is not held | OldIsClosed | |
| SelfInstallBrokenInPlace | mutation: copied straight into place | NeverHalf | |
| SelfInstallBrokenNoMark | mutation: opened without the mark | OpensOnce | |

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

## UpdateCheckId

Promise (`apps/backend/api/updates/check.py` `instance_id`): every check sends the same server id, also when several checks find none at the same time (`OneId`), and the id a check sent is the one stored, so the next day's check sends it again (`SentIsStored`). Every check finishes (`AllSend`).

| Action | Code |
|---|---|
| `Read` | `config.UPDATE_CHECK_ID`; `SiteSettingsBackend.get` inserts the default `""` when there is no row (see [SettingDefault](#settingdefault)) |
| `Decide` | a 32-character hex id is sent as it is |
| `Replace` | anything else is replaced by a new `uuid4().hex`: with `Cas`, `replace_setting`, one `UPDATE` whose `WHERE` names the value that was read; without, a plain `config.UPDATE_CHECK_ID = new` |
| `Reread` | `config.UPDATE_CHECK_ID` again; that id is sent |

The row starts missing, empty or holding something that is not an id. `Checkers` are the daily schedule in several workers and the tray's **Check for updates**.

| Config | Kind | Expected | Finding |
|---|---|---|---|
| UpdateCheckId | code | ok | |
| UpdateCheckIdBroken | the obvious plain write | SentIsStored | |

## UpdateCheckOptOut

Promise (`apps/backend/api/updates/check.py` `update_check_counts`, `fetch_counted`; docs `installation/environment-variables.md`): a check that starts while **Count this server** is off sends no id to stats.librephotos.app (`OffSendsNoId`), and one that starts while it is on counts the server (`OnCounts`).

| Action | Code |
|---|---|
| `Flip` | the **Count this server** switch posts `update_check_count`; the site settings view writes `UPDATE_CHECK_COUNT` |
| `Read` | `update_check_counts()` reads `config.UPDATE_CHECK_COUNT`, constance's database row, on every check |
| `Send` | stats.librephotos.app with the id, or github.com without it |

The switch starts on (the constance default). `Cached` is the mutation: a copy of the switch each worker keeps from its start.

| Config | Kind | Expected | Finding |
|---|---|---|---|
| UpdateCheckOptOut | code | ok | |
| UpdateCheckOptOutBroken | a per-worker copy of the switch | OffSendsNoId | |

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

## ModelInstall

Promise (`apps/backend/api/runtime/ml_models.py`): what counts as an installed model is whole (`NothingPartialCounts`), whatever is killed and however many workers fetch it; the model gets there (`EndsWhole`); nothing a killed download left stays for good (`LeftoversGo`), and the sweep never deletes what a download that holds the model's lock wrote, however long the computer slept (`NoLiveSwept`).

| Action | Code |
|---|---|
| `Take` | `_model_download_lock`: an OS file lock in `data_models/.locks`, dropped with its holder; the second disjunct is a waiter that goes ahead after `_LOCK_WAIT_SECONDS` |
| `Check` | `_install_model`: `_flatten_wrapper_dir`, `_model_target_exists` |
| `Unwrap` | `_flatten_wrapper_dir`, one rename per step (zips unpacked before the wrapper folder was flattened) |
| `Fetch` | `_download_file` into a `.part` file of its own, which a cut connection resumes (`_fetch_attempt`) after comparing its size on disk with what was received, as `_check_size` does again at the end; `_unpack_archive` in a staging folder |
| `Aside`, `Publish` | `_replace_dir`: two renames, since a folder cannot replace a non-empty one; a model that is one plain file (`Zipped = FALSE`) is one `os.replace` |
| `Kill`, `Retry` | SIGKILL, OOM, a stopped container; `store.requeue_worker` or the next job |
| `Sleep` | the computer sleeps for more than a day during a download, so its files look abandoned until it writes again |
| `Sweep` | `remove_abandoned_downloads` (daily, and overdue after a sleep): `.part` files, staging and `.old` folders nobody wrote to for `ABANDONED_AFTER_SECONDS`, while it can take the model's lock (`SweepLock`) |

Constants: `Downloads` (two), `MaxKills`, `MaxSleeps`, `Old` (the folder at the start: `"none"` or the old `"wrapped"` layout), `Zipped`, `InPlace`, `ResumeUnwrap`, `SweepByAge`, `SweepLock`, `SizeCheck`, `Sweeps`.

A download that waited `_LOCK_WAIT_SECONDS` for the lock goes on without it, so a sweep after a day's sleep can still delete its file. It then starts again or fails, and `NothingPartialCounts` holds because of the size check.

| Config | Kind | Expected | Finding |
|---|---|---|---|
| ModelInstall, ModelInstallPlain, ModelInstallWrapped | code | ok | |
| ModelInstallBrokenHalfUnwrapped | the code before 1.8.0 | NothingPartialCounts | 7 |
| ModelInstallBrokenNoSweep | the code before 1.8.0 | LeftoversGo | 8 |
| ModelInstallBrokenInPlace | mutation: unpack into the target itself | NothingPartialCounts | |
| ModelInstallBrokenSweepAll | mutation: the sweep looks at neither the age nor the lock | NoLiveSwept | |
| ModelInstallBrokenSweepAsleep | mutation: the sweep looks at the age only | NoLiveSwept | |
| ModelInstallBrokenNoSizeCheck | mutation: the size on disk is not compared | NothingPartialCounts | |

Left out: power loss (a rename the disk had, whose data it had not), and a pinned checksum that changes for the same file name (the registry gives a new model a new name).

## ModelPick

Promise (`apps/backend/api/runtime/ml_models.py` `download_models`, `start_model_download`): the model an admin picked last is fetched without another save or a scan (`PickArrives`), and Download Models ends (`JobEnds`).

| Action | Code |
|---|---|
| `Save`, `Ask` | `POST /api/sitesettings/`: the setting's commit, then `start_model_download`, which queues nothing while a Download Models job is queued or running |
| `Refresh` | the worker's copy of the feature switches (`api/runtime/features.py`) runs out after `CACHE_SECONDS` |
| `Begin`, `LoopPass`, `Finish`, `Recheck` | `download_models`: `_next_selected` until every selected model was tried, `complete` or `fail`, then `_next_selected` once more and `start_model_download` |
| `FirstPass`, `SecondPass` | the code before 1.8.0: one pass over `ML_MODELS` and one over what it passed over |
| `Kill` | the worker dies and the task runs again; `OwnRow`: its job row was written with it (`enqueue_chain`'s prerequisites) |

The save writes and then looks for a job, the job ends and then reads the setting, so one of the two sees the other. Constants: `N` models, `MaxPicks`, `MaxKills`, `Design`, `FreshRead`, `RecheckAfter`, `OwnRow`.

| Config | Kind | Expected | Finding |
|---|---|---|---|
| ModelPick | code | ok | |
| ModelPickBroken | the code before 1.8.0 | liveness PickArrives | 9 |
| ModelPickBrokenNoRow | the code before 1.8.0: a chained download without its own row | liveness PickArrives | 10 |
| ModelPickBrokenNoRecheck | mutation: nothing after the job ended | liveness PickArrives | |
| ModelPickBrokenCachedSwitch | mutation: the worker answers from its copy of the switches | liveness PickArrives | |

A model that cannot be fetched counts as tried: the job fails, and the next save or scan tries again. The model's own check inside `download_model` is part of the pass that picked it.

## CaptionModelOnDemand

Promise (`apps/backend/api/runtime/ml_models.py` `ask_for_captioning_model`): the captioning model is fetched only once somebody asked for a caption (`NotUnasked`), and then it arrives without asking again (`CaptionArrives`), also when Download Models is running for another model at that moment.

| Action | Code |
|---|---|
| `Want`, `Start` | `GeneratePhotoCaption.post`, `GenerateCaptionsView` and `_start_captions` (`api/jobs/processing_status.py`): `ask_for_captioning_model` commits `CAPTIONS_ASKED_FOR`, then the download is queued unless one is |
| `OtherNeed` | a scan or a save of the site settings finds another model missing |
| `Begin`, `Pass`, `Finish`, `Recheck` | `download_models`, see [ModelPick](#modelpick); `_is_model_selected` reads the wish |

A server that has the model when it is updated (`hadIt`) keeps it complete without a wish.

| Config | Kind | Expected |
|---|---|---|
| CaptionModelOnDemand | code | ok |
| CaptionModelOnDemandStartFirst | mutation: the download is queued before the wish is stored | liveness CaptionArrives |
| CaptionModelOnDemandAlways | the code before 1.9.0: every server fetches it | NotUnasked |

## TextModelRetry

Promise (`apps/backend/api/directory_watcher/processing_jobs.py` `ocr_has_work`): on a server that cannot download the text recognition model, tags, search and faces never wait for it (`OthersGoOn`) and a failed download is not repeated by every scan (`QuietAfterAFailure`). Once the server reaches the internet or somebody puts the model in place, the text is read (`TextArrives`).

| Action | Code |
|---|---|
| `Scan` | `_queue_followup_jobs` in `apps/backend/api/directory_watcher/scan_jobs.py`; an upload asks `ocr_has_work` as well |
| `Tag` | the other jobs of the scan, behind `missing_models_prerequisites`, which leaves this model out |
| `Download` | `download_models`, then `generate_ocr` |
| `ByHand`, `Connect` | an admin copies the model, the internet comes back |

`Pause` counts scans, `MODEL_DOWNLOAD_PAUSE` in `apps/backend/api/runtime/ml_models.py` is a time. Left out: **Extract** started by hand, which always tries the download.

| Config | Kind | Expected |
|---|---|---|
| TextModelRetry | code | ok |
| TextModelRetryEveryScan | mutation: the last failure is not looked at | QuietAfterAFailure |
| TextModelRetryNever | mutation: the pause has no end | liveness TextArrives |
| TextModelRetryOneChain | mutation: one chain for every model | OthersGoOn |

## SetupResume

Promise (`apps/backend/api/accounts/first_setup.py`, `apps/frontend/src/components/setup/`): the questions of the first-time setup survive a reload, a closed tab, a restart of LibrePhotos and an update in the middle of the old wizard (`NotLost`). A folder that was saved is read before the setup ends (`ReadFirst`). Once answered, the questions never come back (`OnlyForward`, `Ends`).

| Action | Code |
|---|---|
| `Open` | `/login` and the app read `GET /api/firsttimesetup/` and `GET /api/firsttimesetup/step/` (`usePendingSetup`, `pending_setup_step`) |
| `SignUp` | `SetupNameStep`, `SignupUserSerializer.create`: the first account and `begin_setup` in one transaction; the next one gets `setup_done` and the sign-in page |
| `SaveFolder`, `StartScan`, `Finish` | `usePhotoFolder`, then `useSetupSteps` `finish`: `PATCH` with `null`, stored by `advance_setup` under `hold_signups` |
| `Without` | `SetupFolderStep`: "Continue without a folder", after it asked again whether one is saved |
| `Reload` | the tab, the browser or LibrePhotos closes |

Two tabs, because the second one may sign up or save a folder in between. Left out: who is asked (only the first admin gets a step), the answer to the first question (it stays in the browser and only changes texts), and the moment between the two requests of `Without`. Constants: `Tabs`, `MaxDetours` (reloads and steps back), `Start`, `Design`, `MapOld`, `ScanFirst`.

| Config | Kind | Expected |
|---|---|---|
| SetupResume | code | ok |
| SetupResumeUpdate | code, updated while the old wizard of five steps was open | ok |
| SetupResumeBrokenMemory | the code before 1.8.0: the step lives in the tab | NotLost |
| SetupResumeBrokenOldStep | mutation: the old steps are unknown values | NotLost |
| SetupResumeBrokenScanLast | mutation: the setup ends before the scan starts | action-property ReadFirst |

## OwnComputer

Promise (`apps/backend/api/accounts/own_computer.py`, `librephotos/open_key.py`, `librephotos/home_network.py`, `librephotos/owner_check.py`): the address for other devices is never open while there is no password (`PasswordFirst`). Without a password nobody but the browser the program opened gets in, and nobody chooses a new password without the confirmation of Windows or the Mac (`NobodyElse`), and its owner always does (`OwnerGetsIn`). Where the computer asks each time, nobody else sees the photos after a pause or a new start (`OnlyAsked`). The last choice holds, also after a crash and at the next start (`ChoiceHolds`).

| Action | Code |
|---|---|
| `Start` | `standalone.main`: the server for this computer, and a new secret for the keys (`OpenKeys.begin`) |
| `GiveKey` | the address the program opens (`OpenKeys.issue`), at a start or for `POST /api/own-computer/open/` |
| `SignUp` | `SignupUserSerializer`: the first account without a password needs a key |
| `Enter` | `POST /api/own-computer/enter/`: the key is redeemed once, only while nothing but this computer can connect |
| `Type` | `POST /api/auth/token/obtain/` |
| `Other`, `OtherUsed` | another account of the computer, another website, a tunnel or a proxy; they never get a key, at most one that was used |
| `On`, `OnNext` | `POST /api/own-computer/devices/`: password and `OTHER_DEVICES` in one transaction, then `HomeNetwork.open` |
| `Off`, `OffNext` | the same request the other way: the choice, then `HomeNetwork.close` |
| `Reopen` | after a start: `HomeNetwork` opens again when the choice is stored and there is a password |
| `AskNew`, `Confirm`, `Cancel` | `open_password_window`: `owner_check.confirm_owner` asks, one prompt at a time, and the token is made after "confirmed" only |
| `NewPassword` | `POST /api/auth/password/reset/confirm/` with that token |
| `TurnOn`, `TurnOff` | `POST /api/own-computer/asking/`, or `ask_each_time` of the first account: `ASK_EACH_TIME` |
| `Pause` | `Presence` forgets a sign-in 15 minutes after its last request, and `is_still_here` refuses its tokens. Only a window that is closed or hidden pauses: a visible one asks for the running jobs every 15 seconds |
| `SitDown` | somebody else at the desktop, without the PIN or password of the computer |
| `Crash` | the program ends, also inside a request |

Left out: an explicit `--host` and a second account (keys do not work then, and the sign-in page asks for a password), and that a key ends after an hour. Constants: `MaxCrashes`, `MaxSwitches`, `AutoSignIn`, `KeyTwice`, `Order`, `AsksPassword`, `Stores`, `Confirms`, `Asks`.

| Config | Kind | Expected |
|---|---|---|
| OwnComputer | code | ok |
| OwnComputerBrokenAutoSignIn | mutation: everybody on this computer is signed in | NobodyElse |
| OwnComputerBrokenKeyTwice | mutation: a used key works again | NobodyElse |
| OwnComputerBrokenAddressFirst | mutation: the address opens before the password is stored | PasswordFirst |
| OwnComputerBrokenChoiceAlone | mutation: the choice is stored first, and a start trusts it alone | PasswordFirst |
| OwnComputerBrokenNotStored | the code before 1.8.0: the choice is an option of one start | liveness ChoiceHolds |
| OwnComputerBrokenUnasked | mutation: the reset token is made without asking who it is | NobodyElse |
| OwnComputerBrokenOldSignIn | mutation: only a new window asks, an old sign-in goes on | OnlyAsked |
| OwnComputerBrokenKeyAlone | mutation: the key signs in without asking | OnlyAsked |

## RollingDeploy

Promise (`apps/backend/api/jobs/worker.py`, `release_guard.py`, `store.py`): while two releases share one queue, old code runs no task of a release that migrated the database (`NoOldCodeOnNewTasks`), a task the new release queued is not lost to an old worker (`NewTaskNotLost`), and the job ends (`JobEnds`).

| Action | Code |
|---|---|
| `Migrate`, `Enqueue` | `deploy/docker/backend/entrypoint.sh`: `migrate`, then `start_upgrade_tasks`, the server and `run_workers` |
| `Guard`, `OldClaim` | `Worker.run_one`: `ReleaseGuard.database_is_newer`, then `Worker._claim` -> `store.claim`, and the guard again (`PostCheck`), which puts the task back with `store.release` |
| `OldRun`, `NewRun` | `run_task`; a function this release lacks, or whose arguments it does not take or cannot read, goes through `store.leave_to_another_release` (`PutBack`): queued again in `UNKNOWN_FUNCTION_DELAY`, failed after `max_attempts` |
| `Tick`, `OldStops` | time while both run; the host stops the old container |

Constants: `Kind` (`"new"`: a function or a parameter only the new release has, `"shared"`, `"gone"`: one no running release has), `Migrates`, `PostCheck`, `PutBack`, `SettleJob`, `Bounded`, `MaxAttempts`, `Delay` (2 ticks for 2 minutes), `Overlap` (how long both run).

| Config | Kind | Expected | Finding |
|---|---|---|---|
| RollingDeployMigrated, RollingDeployMigratedShared | code, a release with a migration | ok | |
| RollingDeployNoMigration | code, a release without one, both running for less than 4 minutes | ok | |
| RollingDeployGone | code, a function no release has | ok | |
| RollingDeployNoMigrationLong | limit: both run for 4 minutes or more | NewTaskNotLost | |
| RollingDeployBrokenNoPostCheck | the code before 1.8.0 | NoOldCodeOnNewTasks | 11 |
| RollingDeployBrokenNoPutBack | the code before 1.8.0 | NewTaskNotLost | 12 |
| RollingDeployBrokenJobLeft | the code before 1.8.0 | liveness JobEnds | 13 |
| RollingDeployBrokenForever | mutation: an unknown function is put back without counting | liveness JobEnds | |

A task already claimed when the migration runs finishes on the old code, as documented. The queue itself (leases, retries) is in `../jobs`.

## EncryptedFieldFormat

Promises (`apps/backend/api/models/encrypted_fields.py`, `apps/backend/api/migrations/0277_encrypted_fields_fernet.py`): every running release reads every stored SMTP password and Nextcloud app password, also while two releases run next to each other during an update and after a step back to 1.7.0 or, with the reverse migration, to 1.6.0 (`NoUnreadable`); migration 0277 never stops on a value a configured key decrypts (`NeverStuck`). Two stored values; an old release writes django-cryptography's format, 1.8.0 Fernet.

| Action | Code |
|---|---|
| `Upgrade` | the next release starts next to the running one; 1.8.0 runs `migrate` first (`deploy/docker/backend/entrypoint.sh`): `reencrypt` turns every django-cryptography value into a Fernet token under `SECRET_KEY` (`legacy_decrypt` tries `SECRET_KEY`, then `SECRET_KEY_FALLBACKS`), leaves Fernet tokens alone and stops on a value it cannot read |
| `Stop` | one of the two running releases ends |
| `Write` | a running release saves a value: `encrypt_text` (Fernet) in 1.8.0, django-cryptography's format in 1.7.0 and older |
| `Rotate` | a new `SECRET_KEY`, the old one in `SECRET_KEY_FALLBACKS` |
| `StepBack` | 1.7.0 starts next to 1.8.0 again, without the reverse migration (`decrypt_text` of 1.7.0 reads Fernet) |
| `Reverse` | with LibrePhotos stopped, `migrate api 0276` (`restore_legacy_format`), then 1.6.0 starts |

Constants: `Route` (`"from17"`, `"from16"` through 1.7.0, `"skip17"` from 1.6.0 straight to 1.8.0), `ReadsLegacy` (1.8.0 still reads django-cryptography's format), `MigrateFallbacks`, `ReverseConverts`; every config uses `R = {r1, r2}`, `MaxWrites = 3`, `MaxRotations = 1`.

| Config | Kind | Expected |
|---|---|---|
| EncryptedFieldFormat | code, from 1.7.0 | ok |
| EncryptedFieldFormatFrom16 | code, from 1.6.0 through 1.7.0 | ok |
| EncryptedFieldFormatSkip17 | limit: from 1.6.0 straight to 1.8.0 with both running | NoUnreadable |
| EncryptedFieldFormatBrokenNoLegacyRead | mutation: 1.8.0 reads Fernet only | NoUnreadable |
| EncryptedFieldFormatBrokenNoFallbacks | mutation: 0277 decrypts with `SECRET_KEY` only | NeverStuck |
| EncryptedFieldFormatBrokenReverseKeeps | mutation: the reverse migration leaves Fernet tokens | NoUnreadable |

- From 1.6.0 or older straight to 1.8.0 (`EncryptedFieldFormatSkip17`): django-cryptography raises `BadSignature` on a Fernet token, and every User row holds an encrypted value (the empty default too), so until the old container stops, every request or task it handles that loads a user fails with a 500, logins and the signed-in API included. The docs (`user-guide/internal-files.md`) say so and advise updating through 1.7.0 or stopping the old container before starting 1.8.0.
- 1.8.0 has to keep reading django-cryptography's format (`EncryptedFieldFormatBrokenNoLegacyRead`): a 1.7.0 container that still runs after the migration writes that format again, and nothing converts it later. A release that drops the old reader has to convert again first. Migration 0277 also imports that reader.
- Left out: a Fernet token under a key in `SECRET_KEY_FALLBACKS` stays under that key (0277 converts only django-cryptography's format), as every other value Django signs with a fallback does; and a value no key decrypts, which stops the migration with the command that empties it (`api/tests/infra/test_encrypted_fields.py`).

## UndecryptableField

Promises (`apps/backend/api/models/encrypted_fields.py` `_from_database`, `_to_database`): loading a row whose stored secret `SECRET_KEY` does not decrypt never fails, so sign-in and lists keep working after the key changed (`LoadsNeverFail`); until someone enters a new value, the stored secret stays the one saved, so starting with the key it was saved with brings it back (`NoSilentLoss`). One stored value, two keys.

| Action | Code |
|---|---|
| `ChangeKey` | LibrePhotos restarts with another `SECRET_KEY` (a lost `secret.key`, a new `SECRET_KEY` variable) or the old one again |
| `Load` | `from_db_value` -> `_from_database`: the plaintext, or for a value no key decrypts an empty `UndecryptableText` holding the stored bytes and one warning per field (`_warn_undecryptable`) |
| `Save` | a save that does not assign the field: `_to_database` writes an `UndecryptableText`'s stored bytes back, anything else encrypted under `SECRET_KEY` |
| `Drop` | the request or task ends without saving |
| `Assign` | a new value entered and saved |

| Configuration | Kind | Expected |
|---|---|---|
| UndecryptableField | code | ok |
| UndecryptableFieldBefore | mutation: loading raises (the code before 1.9.0) | LoadsNeverFail |
| UndecryptableFieldBrokenSavesEmpty | mutation: the empty value is encrypted again on save | NoSilentLoss |

- `EmailConfig.is_configured` is False while its secret is an `UndecryptableText`, so no mail is sent with an empty password; `email_is_configured` logs the warning it logged before for the `BadSignature`. Likewise `nextcloud.server_address.connect` raises `AppPasswordUndecryptable` before contacting Nextcloud, and the scan job fails with that message as a warning. Both only refuse to use the value; neither writes it, so no step of the model changes.
- Left out: a full save that races an `Assign` (Django's usual last-save-wins for every field) and migration 0277, which reads the column itself and still stops on such a value (`EncryptedFieldFormat`).

Last confirmed against the code at 403458d0c plus the PR that added it.

## SidecarSupervisor

Promise (`apps/backend/api/runtime/supervisor.py`): one process serves a sidecar's port however many were started (`OneServes`), and once nobody switches, clicks or crashes any more, the sidecar runs when its feature is on and no process of it is left when it is off (`FollowsSwitch`).

| Action | Code |
|---|---|
| `Boot` | `start_service all` in the entrypoint and the standalone app |
| `WCheck`, `WStop`, `WStart` | `check_services` in the workers' supervisor: `check_service`, `WATCHDOG_ACTIONS`, `stop_service`, `start_service` (which asks `is_service_enabled` again). One run at a time: `SidecarLease` in `../scanning` |
| `AStart`, `AStop` | `ServiceViewSet.start`, `stop` in the web process, without the lease |
| `Toggle`, `Refresh` | a feature switch or a model choice saved; the watchdog's copy of it runs out |
| `Bind` | the process listens on the port or exits because another one does (`service/_wsgi_server.py`) |
| `Fault` | a crash, or a process that never answers again |

| Config | Kind | Expected |
|---|---|---|
| SidecarSupervisor | code | ok |
| SidecarSupervisorBrokenPortShared | mutation: two processes may listen on one port | OneServes |
| SidecarSupervisorBrokenOffIgnored | mutation: the watchdog leaves a switched-off sidecar alone | liveness FollowsSwitch |
| SidecarSupervisorBrokenHungIsHealthy | mutation: a running process counts as healthy | liveness FollowsSwitch |

A restart has no growing backoff: the watchdog's minute is the pause, and a sidecar that exits at once is started again every minute. The replicas of the face service (`sidecar_scaler.py`) take the same steps, each with a port and a lease of its own, and two hosts have ports of their own.

## ReplicaScale

Promise (`apps/backend/api/runtime/sidecar_scaler.py`, `supervisor.py`): once the demand for the face service holds still, every extra replica it wants serves and is seen by the sweep (`ServesDemand`; one that serves unseen gets a duplicate started every round) and none it does not want is left running (`RetiresIdle`), whatever name the binary runs under.

| Action | Code |
|---|---|
| `Round` | `ReplicaScaler.scale`: one sweep (`replica_processes` through `sidecar_processes`, command lines read only of processes named like an interpreter, a `librephotos-*` link or the binary itself), `start_replicas` for what it missed, `stop_replica` for what is not wanted |
| `Bind` | the started process parses `service <name> --replica <n>` (`librephotos/standalone.py` `build_parser`) and serves its port, or exits with code 2 |
| `Crash` | a replica process dies |
| `Demand` | heavy tasks queued or done (`parallel.heavy_demand`) |

| Config | Kind | Expected |
|---|---|---|
| ReplicaScale | code | ok |
| ReplicaScaleBrokenNoReplicaFlag | the code before 1.8.0 | liveness ServesDemand |
| ReplicaScaleBrokenUsualNamesOnly | mutation: the sweep misses a renamed binary | liveness RetiresIdle |
| ReplicaScaleBrokenUsualNamesOnlyServes | mutation: the sweep misses a renamed binary | liveness ServesDemand |

Bounds: two extra replicas, two demand changes, one crash. The wait before an unwanted replica stops (`IDLE_EXIT_SECONDS`), the memory ceiling and the leases are left out: they delay a step, and the watchdog's own checks are in SidecarSupervisor.

## AppQuit

Promise (`apps/backend/librephotos/standalone.py` `_shutdown`): quitting the standalone app fails no photo of a running job (`NoPhotoFailedByQuit`), the workers stop by themselves (`StoppedNotKilled`), and nothing is left running (`QuitEnds`).

| Action | Code |
|---|---|
| `Boot`, `Serve`, `Ready` | `run_server` starts the sidecars, `Startup.use_server`, then `run_workers`; the server runs and looks at `should_exit`; `Pool.stop_when_file_appears` |
| `Item`, `Watch` | a worker asks a sidecar about a photo; the watchdog restarts a sidecar that is down |
| `Quit`, `StopFile`, `WorkersEnd`, `KillWorkers` | the tray or menu bar; `_stop_workers`: the stop file, up to `WORKERS_STOP_SECONDS`, `kill_tree` |
| `StopSidecars`, `RootExit` | `stop_service` for this instance's processes; the Windows job object or `root_watch.exit_with_root` ends what started meanwhile |

| Config | Kind | Expected | Finding |
|---|---|---|---|
| AppQuit | code | ok | |
| AppQuitBrokenSidecarsFirst | the code before 1.8.0 | NoPhotoFailedByQuit | 14 |
| AppQuitBrokenStopLost | the code before 1.8.0 | StoppedNotKilled | 15 |
| AppQuitBrokenServerUnknown | the code before 1.8.0: a quit while the workers' process starts reaches no server | liveness QuitEnds | |

## PortChoice

Promises (`apps/backend/librephotos/web_port.py`, `standalone.py` `run_server`): without `--port` the app only fails for want of a port when every candidate is taken (`FailsOnlyWithoutPort`); it never takes a port another program has (`NobodyPushedAside`); a port from `--port` is never replaced (`GivenPortKept`); the address it moved to keeps working once the usual port is free again (`BothAddresses`); the browser is only ever sent to LibrePhotos (`OpensLibrePhotos`); a second start and an update's finisher find it wherever it is (`SecondEnds`, `FinisherEnds`).

| Action | Code |
|---|---|
| `OtherTakes`, `OtherFrees` | another program starts or stops listening |
| `Start`, `Claim` | `instance_lock.acquire`, which writes an empty address; `claim_free` binds port 8000, else the one in `web-port.json`, else the first free one, and keeps the sockets until the server has started; `claim_given` with `--port` |
| `Publish` | `InstanceLock.publish`, the start-up page, the browser |
| `SecondStart`, `SecondAsks`, `SecondTakesOver` | `_wait_for_other_instance` reads `holder_url` on every poll; `_already_running` wants LibrePhotos' own answer |
| `Update`, `FinisherAsks` | `restart_to_update`; `anyone_ready` asks the old address and the one in the lock file |

| Config | Kind | Expected |
|---|---|---|
| PortChoice, PortChoiceGiven | code | ok |
| PortChoiceBrokenUsualOnly | the code before 1.8.0 | FailsOnlyWithoutPort |
| PortChoiceBrokenAnyAnswer | the code before 1.8.0 | OpensLibrePhotos |
| PortChoiceBrokenReadOnce | mutation: the address is read once | liveness SecondEnds |
| PortChoiceBrokenFinisherOldAddress | mutation: the finisher asks the old address only | liveness FinisherEnds |

## StartFailure

Promises (`apps/backend/librephotos/standalone.py` `end_failed_start`, `Startup`; `startup_page.py`): an open start-up page ends in the app or in a clear state, also when the process dies (`PageEnds`); a click on LibrePhotos shows it or starts it, whatever the last start did (`ClickEnds`), and never two at a time (`OneAtATime`); the page does not say that LibrePhotos is closed while it runs (`NoFalseAlarm`), and a page in front says why a start failed (`SaysWhy`). How the page looks (its styles and fonts) is not modelled: no step reads it.

| Action | Code |
|---|---|
| `Succeed`, `Fail`, `Stopped` | the server has started; `Startup.fail` puts the failure on the page before `_shutdown` stops the rest |
| `OpenOther` | started at login without a browser; a second start opens the page of the first (`_wait_for_other_instance`) |
| `Read`, `NotRead`, `CloseBox` | `failure_was_read` waits while a page asked within `PAGE_OPEN_SECONDS`, whoever opened it: a page in front fetched the failure, so the process ends; else the page, the port, `console.log` and the data folder are let go of, then a message box opens |
| `Poll` | the page's script; after `Patience` requests without an answer it says so |
| `Quit`, `Quitted`, `Crash` | the tray or menu bar; Task Manager, Force Quit, a crash |
| `Click`, `Answered`, `StartsAgain`, `Lost` | macOS sends `applicationShouldHandleReopen` to the app that runs: `Startup.open`, and `start_again_if_asked` when it quits; elsewhere a second process in `_wait_for_other_instance` |

| Config | Kind | Expected |
|---|---|---|
| StartFailure, StartFailureMac | code | ok |
| StartFailureBrokenPageWaits | the code before 1.8.0 | liveness PageEnds |
| StartFailureBrokenBoxHoldsLock | the code before 1.8.0 | liveness ClickEnds |
| StartFailureMacBrokenNoReopen | the code before 1.8.0 | liveness ClickEnds |
| StartFailureBrokenOwnPageOnly | mutation: it only waits for a page it opened itself | SaysWhy |

## QuitFromPage

Promises (`apps/backend/api/views/desktop_app.py`, `librephotos/standalone.py` `Startup`, `librephotos/tray.py`; `apps/frontend/src/api_client/server`, `components/desktopapp`): after **Quit LibrePhotos** in the account menu the open page says that LibrePhotos is closed (`SaysClosed`), goes on by itself once it runs again (`GoesOn`) and never goes back to the program that is closing (`GoesOnForGood`); a double-click never opens a program that is closing (`NeverOpensClosing`); the tray icon stays and says so until the last process has ended (`TrayTells`); photos that are being read are only interrupted after the question (`StopsWorkOnlyAfterYes`).

| Action | Code |
|---|---|
| `AskToQuit`, `Confirm` | `useQuitDesktopApp`; `QuitDesktopAppView`: 409 `job_running` without `force`, else `Startup.quit`, which sets `closing` and the tray's last status before the answer is sent |
| `Answer`, `LostAnswer` | `reportClosedByUser`; `reportRequestFailure` when the connection broke first |
| `ServerEnds`, `ProcessEnds` | uvicorn ends (open requests get `CLOSING_PATIENCE_SECONDS`); `_shutdown`, then `Startup.close` takes the icon away |
| `LateStatus` | `Startup.status` from the thread that starts the services; `Tray.set_status` ignores it after `close_down` |
| `Poll` | `useBackendStatus`: `/api/healthz/ready/` answers 503 while it closes; `statusScreen` says closed at once after a quit from this page, after `CLOSED_AFTER_MS` otherwise |
| `Click`, `OpensOther`, `TakesOver` | `_wait_for_other_instance`: `_already_running` reads `closing` from `/api/healthz` and goes on waiting for the lock |

| Config | Kind | Expected |
|---|---|---|
| QuitFromPage | code | ok |
| QuitFromPageBrokenSecondStart | the code before 1.8.0 | NeverOpensClosing |
| QuitFromPageBrokenTrayFirst | the code before 1.8.0 | TrayTells |
| QuitFromPageBrokenReady | mutation: ready while it closes | GoesOnForGood |
| QuitFromPageBrokenLateStatus | mutation: a late status replaces Closing... | TrayTells |
| QuitFromPageBrokenLostAnswer | mutation: only the answer to the quit counts | liveness SaysClosed |
| QuitFromPageBrokenNoQuestion | mutation: a running job is not asked about | StopsWorkOnlyAfterYes |

## WindowKey

Promises (`apps/frontend/src/api_client/session.ts`, `ownWindow.ts`, `components/auth/useOpenKeyEntry.ts`): the window LibrePhotos opens with a key shows the photos (`WindowOpens`), and so does a tab from before that waited on **LibrePhotos is closed** and loads again at the same moment (`TabGoesOn`). After **Log out** no unused key signs anybody in again (`LoggedOutStaysOut`).

| Action | Code |
|---|---|
| `Load` | the page starts: `takeWindowAddress`, `followOtherTabs`, and the app or the sign-in page by the cookies |
| `RanOut` | `expireSession`: where the computer asks each time, the sign-in from before this start is refused |
| `LogOut` | `beginLogout`, `useLogoutMutation` |
| `Enter` | `useOpenKeyEntry`, `POST /api/own-computer/enter/`, `beginSession` |
| `Hear` | `sessionChangedElsewhere`: only `loggedOut` takes the key; a change of the person shown loads the page again |

Simplified: a tab hears the other before it uses its key.

| Config | Kind | Expected |
|---|---|---|
| WindowKey | code | ok |
| WindowKeyBrokenRanOutForgets | mutation: a sign-in that ran out takes the key too | liveness WindowOpens |
| WindowKeyBrokenLogoutKeeps | mutation: Log out leaves the key | LoggedOutStaysOut |

## StartWithComputer

Promises (`apps/backend/api/runtime/start_with_computer.py`, `api/views/desktop_app.py`; `apps/frontend/src/components/desktopapp`): whether LibrePhotos opens by itself when the computer starts is asked once, whatever the answer is (`AskedOnce`); what was turned on stays on until somebody turns it off, also when the same question is still open in another tab (`StaysOn`); a Yes is not taken as answered before it is done (`YesNotLost`).

| Action | Code |
|---|---|
| `Open` | `should_ask` in `GET /api/desktop-app/`; `DesktopAppExtras`, one dialog at a time through the prompt queue |
| `Yes`, `Set`, `Mark` | `POST /api/desktop-app/start-with-computer/` with `on: true`: `answer` writes the entry, then `START_WITH_COMPUTER_ASKED`, also when the computer refuses the entry |
| `No` | the same request with `on: null`, for No and for closing the dialog: the entry stays as it is |
| `Toggle` | `Tray._toggle_autostart`; `StartWithComputerSetting` with `on: true` or `on: false` |
| `Crash` | LibrePhotos ends between the two writes |

| Config | Kind | Expected |
|---|---|---|
| StartWithComputer | code | ok |
| StartWithComputerBrokenMarkFirst | mutation: stored before it is done | YesNotLost |
| StartWithComputerBrokenNoForgotten | mutation: No is not stored | AskedOnce |
| StartWithComputerBrokenNoTurnsOff | mutation: No turns the entry off | StaysOn |

## UpdateNotice

Promise (`apps/backend/api/updates/install.py` `Installer._begin`, `api/updates/tray.py` `download`, `move`): the last notification of a download is how it ended (`EndIsLast`, `HearsTheEnd`).

| Action | Code |
|---|---|
| `Begin`, `Say`, `StartThread` | `_begin`: the state is `downloading`, `on_started` shows **Downloading**, then the thread starts, also when the notification fails |
| `End` | the listener `_install_changed` says that the update is ready or could not be installed |

| Config | Kind | Expected |
|---|---|---|
| UpdateNotice | code | ok |
| UpdateNoticeBrokenThreadFirst | the code before 1.8.0 | EndIsLast |

## QuitSignal

Promises (`apps/backend/librephotos/quit_signals.py` `quit_on_signal`, `standalone.py` `Startup`): SIGTERM quits (`QuitHappens`), and a click on the app at the same moment never leaves the menu bar hanging (`NotStuck`, `MenuBarAnswers`).

| Action | Code |
|---|---|
| `Signal`, `RelayLocks`, `RelayQuits` | the C handler writes to the wakeup pipe; `relay_signals` calls `Startup.quit` on its own thread |
| `Click`, `ClickLocks`, `ClickEnds` | `applicationShouldHandleReopen` calls `Startup.open` on the main thread |
| `Handler` | Python runs `leave_to_the_relay` on the main thread at some point of what that does |

| Config | Kind | Expected |
|---|---|---|
| QuitSignal | code | ok |
| QuitSignalBrokenHandlerQuits | mutation: the Python handler quits too; CI's Mac hung on it | NotStuck |

## PortShare

Promises (`apps/backend/librephotos/web_port.py` `listen`, `Claim.hold_own_address`; `home_network.py` `HomeNetwork`), on Linux: letting other devices in never fails because this computer's own address holds the port (`OthersGetIn`), and two LibrePhotos never hold the same port (`OneProgramPerPort`).

| Action | Code |
|---|---|
| `Claim` | `web_port.listen` without `SO_REUSEPORT`, the next port when somebody has this one |
| `Hold` | `Claim.hold_own_address` sets `SO_REUSEPORT` on the socket that has the port |
| `Open`, `Close` | `HomeNetwork.open` binds `0.0.0.0` with `SO_REUSEPORT`; `HomeNetwork.close` |
| `Quit` | the program ends |

Constants: 2 programs, 2 ports, `MaxOpens` = 3, `ShareClaim`, `ShareHeld`. Left out: a program of somebody else that shares a port too; Linux only lets sockets of the same user share one.

| Config | Kind | Expected |
|---|---|---|
| PortShare | code | ok |
| PortShareBrokenClaim | mutation: the claim shares the port already | OneProgramPerPort |
| PortShareBrokenNotHeld | mutation: the claimed socket never shares it | OthersGetIn |

## LinuxTray

Promises (`apps/backend/librephotos/linux_tray.py` `Icon`): a panel that starts or restarts at any moment gets the icon (`IconShows`), and Quit ends the icon's loop (`QuitEnds`).

| Action | Code |
|---|---|
| `Connect`, `First`, `Second` | `Icon.run` opens the connection, `Icon._introduce` sends `AddMatch`, then `RegisterStatusNotifierItem` |
| `Check`, `Interrupted`, `Appeared` | the `while` of `Icon.run`, `ReceiveStopped`, `Icon._handle` on `NameOwnerChanged` |
| `PanelStarts`, `PanelEnds` | the owner of `org.kde.StatusNotifierWatcher` comes and goes |
| `StopSets`, `StopReads`, `StopInterrupts` | `Icon.stop` on another thread |

Constants: `MaxPanels` = 2, `ListenFirst`, `Interrupts`. Left out: what the menu sends and gets, a bus that goes away (`ConnectionError` ends the loop).

| Config | Kind | Expected |
|---|---|---|
| LinuxTray | code | ok |
| LinuxTrayBrokenRegisterFirst | mutation: registers before it listens | IconShows |
| LinuxTrayBrokenOnlyFlag | mutation: stop sets only its flag | QuitEnds |

## LinuxInstall

Promises (`apps/backend/linux/install.sh`): whatever interrupts an installation, a whole release stays on the disk (`AlwaysARelease`); after Ctrl+C or a logout it is the program folder (`SignalKeepsProgram`); an installation that ends has the new release, with its checksum checked (`DoneIsNew`).

| Action | Code |
|---|---|
| `Run`, `Download`, `CheckSum` | `main`: the script starts, possibly again, downloads and checks |
| `Clear`, `Aside`, `Place` | `put_in_place`: remove `librephotos-old`, rename the program to it, rename the new one into place |
| `Signal` | Ctrl+C, a closed terminal, a failed command: the `EXIT` trap runs `clean_up` |
| `Cut` | the power goes or `kill -9`: nothing runs |

Constants: `MaxRuns` = 3, `PutsBack`, `KeepsWithoutProgram`. After `Cut` between `Aside` and `Place` there is no program folder until the script runs again. Updating in the app is [FolderSwap](#folderswap).

| Config | Kind | Expected |
|---|---|---|
| LinuxInstall | code | ok |
| LinuxInstallBrokenNoPutBack | mutation: `clean_up` does not put the old release back | SignalKeepsProgram |
| LinuxInstallBrokenClears | mutation: `librephotos-old` is removed although there is no program folder | AlwaysARelease |

## AppWindowMac

Promises (`apps/backend/librephotos/macos_window.py` `MacWindow`, `standalone.py` `Startup.open`, `Startup.quit`, `Startup.close`): an Open from the menu bar, a Dock click or a double-click in Finder never makes a second LibrePhotos window (`OneWindow`); the Dock icon is there exactly while the window is (`DockFollowsWindow`); once Quit closed the window nothing opens it again (`QuitLeavesNoWindow`), and Quit ends the program with no window (`QuitEnds`); an Open before Quit shows the window (`OpenShows`).

| Action | Code |
|---|---|
| `TrayOpen`, `DockReopen` | `Startup.open` from the menu bar's Open, the start's `arrive` or `applicationShouldHandleReopen`: the check of `cancelled`, then a thread |
| `SecondStart` | a start from the Terminal while one runs: `_wait_for_other_instance` opens a browser tab (`AppWindow.show_for_other`) |
| `Submit` | that thread: `MacWindow.show` submits `present` to the main thread |
| `Present` | `MacWindow.present`: makes the window and sets the Regular policy, or shows the window it has |
| `CloseWindow` | Cmd+W or the red button: `windowWillClose_`, `MacWindow.closed` sets the Accessory policy |
| `Quit`, `End` | `Startup.quit` (menu bar, Cmd+Q through `applicationShouldTerminate`, the web app, a signal) submits `MacWindow.end` |
| `Exit` | `Startup.close`, then `end_process` |

Constants: `MaxOpens` clicks; `Reuse` (`present` shows the window it has), `EndGuard` (`present` does nothing after `end`).

| Config | Kind | Expected |
|---|---|---|
| AppWindowMac | code | ok |
| AppWindowMacBrokenNoReuse | mutation `Reuse = FALSE`: each Open makes a window | OneWindow |
| AppWindowMacBrokenNoEndGuard | mutation `EndGuard = FALSE`: an Open clicked just before Quit opens the window again | QuitLeavesNoWindow |

## AppWindowMacPasswords

Promises (`apps/backend/librephotos/macos_window.py` `CocoaScreen.passwords_wanted`, `open_passwords`): the key in a password field asks macOS for its Passwords list only while the window is in front with a LibrePhotos page (`NeverStray`); a double click asks once (`OneAtATime`); every press is answered, so the key works again (`KeyWorksAgain`).

| Action | Code |
|---|---|
| `Press` | the page's message: `passwords_wanted` sets `passwords_due` and starts `AppHelper.callLater` |
| `Fire` | `open_passwords` after `PASSWORDS_DELAY`: clears `passwords_due`, looks at the window again, sends the command |
| `ListCloses` | a login was picked or the list was closed; macOS owns the list |
| `Leave`, `Return` | another app, another window, Cmd+W or Quit takes the front, and gives it back |
| `Navigate` | the window goes to another origin, or back |

Constants: `MaxPresses` presses; `Guard` (`passwords_due`), `Recheck` (the conditions in `open_passwords`). Left out: what macOS fills in, which LibrePhotos never sees before the field has it.

| Config | Kind | Expected |
|---|---|---|
| AppWindowMacPasswords | code | ok |
| AppWindowMacPasswordsBrokenNoGuard | mutation `Guard = FALSE`: a double click asks twice | OneAtATime |
| AppWindowMacPasswordsBrokenNoRecheck | mutation `Recheck = FALSE`: the list opens over another app or page | NeverStray |

## AppWindowWindows

Promises (`apps/backend/librephotos/app_window.py` `ChromiumWindow`, `AppWindow.show_for_other`, `standalone.py` `Startup.quit`, `Startup.close`, `_wait_for_other_instance`): a click adds at most one window (`OnePerClick`); after Quit no browser process of the profile `<data folder>/app-window` runs, also when a second start raced the Quit (`QuitLeavesNothing`); Quit ends the program (`QuitEnds`). Chromium keeps one browser process per profile, so a start while one runs hands its window to it and exits.

| Action | Code |
|---|---|
| `TrayOpen`, `OpenRuns` | `Startup.open`, then on its thread `ChromiumWindow.show`: `bring_to_front` of a noted browser with a window, else `load` under the lock: nothing once `closed`, else `start_detached` and `remember` (writes `app-window.json` at once) |
| `Settle` | `ChromiumWindow.settle` after `HANDOVER_SECONDS`: drops a browser that handed its window over or failed |
| `SecondCheck`, `SecondLaunch`, `SecondRecheck` | a double-click while it runs: `_wait_for_other_instance` finds it answering, `show_for_other` shows or starts the window and notes it, then asks `_already_running` again and calls `end_launched` when the server stopped meanwhile |
| `CloseWindow`, `BrowserEnds` | the person closes a window; the browser ends with its last one or stays in the background |
| `Quit`, `QuitClose` | `Startup.quit` starts the thread of `AppWindow.close` in the program that holds the data folder's lock (`Startup.owns_window`): its `ChromiumWindow`, or one read from `app-window.json` when no Open ran (a start with `--no-browser`), sets `closed`, then `end_process` of every noted browser that is still the app window |
| `ServerStops` | uvicorn stops answering |
| `Exit` | `Startup.close` in `run_app`'s `finally` closes again, then the process ends; a server that stopped by itself (Ctrl-C) counts as a Quit there (`Startup.stopped`) |

Constants: `MaxOpens` clicks, `MaxLaunch` browser starts; `RecordAtLaunch`, `Recheck`, `FinalClose`, `NotedClose` as above. `opened`: an Open of this program ran; the model starts without one, as a start with `--no-browser` does. Left out: a crash of LibrePhotos (the window stays and says LibrePhotos is not open, as a tab does), and a restart to update, which keeps the window on purpose (`handed_over`).

| Config | Kind | Expected |
|---|---|---|
| AppWindowWindows | code | ok |
| AppWindowWindowsBrokenRecordLate | mutation: noted only after the handover wait | QuitLeavesNothing |
| AppWindowWindowsBrokenNoRecheck | mutation: a second start does not ask again | QuitLeavesNothing |
| AppWindowWindowsBrokenNoFinalClose | mutation: `Startup.close` does not close again | QuitLeavesNothing |
| AppWindowWindowsBrokenOpenerOnly | mutation `NotedClose = FALSE`: Quit closes only a window this program opened | QuitLeavesNothing |

- 1: retrying a failed `migrate` backed up the half-migrated database each time and pruned, so the copy the docs say to restore was the half-migrated one, and after three retries none from before the update was left.
- 2: one error raised in two processes made two new reports, and both were shared.
- 3: a relaunch right after a hard kill of the root process migrated while the old instance's children still wrote (Linux and macOS).
- 4: on macOS a kill between the rename and the marker blocked every later update with `folder_in_the_way`.
- 5: a kill between the two folder renames leaves no program folder. Open: the fix needs a launcher outside the swapped folder.
- 6: a startup and the admin's Start took the task row and the User rows in opposite order and deadlocked on PostgreSQL.
- 7: a kill in the middle of the repair of an old face model folder left half of its files in place and the rest in a hidden folder; the half counted as installed and was never completed.
- 8: each killed download left its `.part` file or staging folder for good, several hundred megabytes at a time.
- 9: a model picked while Download Models was in its second pass, or just before it ended, was not fetched: the save saw a running job and queued nothing, and the job never looked again.
- 10: Download Models in front of a scan wrote its job row when it ran. After a kill the retry wrote a second one, and the first said running for a day; a model picked meanwhile was not fetched.
- 11: a worker of the old release that passed the release guard just before the new one migrated took a task and ran it on the new database.
- 12: without a migration between two releases, an old worker that took a task whose function only the new one has removed it.
- 13: a task that failed before it started its job (an unknown function, a missing argument, an exception) left the job running for a day, and a new start was refused with `job_already_running`. `JobRetryRaiseUnsettled` in `../jobs` is the same for a head that raises.
- 14: quitting the standalone app stopped the sidecars first, while the workers still sent them photos: twenty in a row failed Scan Faces with "Face service unreachable".
- 15: a quit within the seconds `run_workers` needs to start was lost, because the new process deleted the stop file it found: the app waited 35 seconds and killed the workers.

Email settings are not modelled: each save is one `UPDATE` of the columns it was sent (`save(update_fields=...)` in `api/serializers/email_config.py`), and since 1.8.0 the card sends only the fields the admin changed (`changedSettings` in `apps/frontend/src/components/settings/EmailSettings.tsx`, rebased on the server's values when they change), so two admins saving different fields keep both. Every email reads the row when it is sent (`DynamicEmailBackend`). The other site settings are one row each, written by one `UPDATE` and read from the database on every use; only the feature switches have a copy per process (SwitchCache), and only a setting's first read writes (SettingDefault).

The SQLite backend's query compiler (`apps/backend/librephotos/sqlite_backend/compiler.py`) is not modelled: since 1.8.0 it writes an `IN` list longer than a quarter of SQLite's bound-variable limit as one JSON array read through `json_each`, instead of one variable per value. That changes how the statement is written, not which rows it reads or writes, nor when or in which transaction (`api/tests/infra/test_sqlite_long_in_lists.py` compares a long list with a short one).

How the backend serves its static files is not modelled: since 1.8.0 `production.py` puts WhiteNoise right after `SecurityMiddleware` and serves `STATIC_URL` (`/api/static/`) from `STATIC_ROOT`, which the entrypoint's `collectstatic` fills before uvicorn starts. WhiteNoise only reads those files, and no request writes or orders anything there.

The commands `clear_cache`, `createadmin` and `createuser` are one statement each on data nobody else writes at that moment. The record of a moved standalone install is written once, whole, and read at the next start.

**Show in Finder** / **Show in File Explorer** (`apps/backend/api/photos/show_in_folder.py`, `librephotos/file_manager.py`, `ShowInFolderView`): nothing is saved, the files are only read, and no request depends on another one. The only shared state is the semaphore that counts the threads waiting for a drive, which each thread gives back in `finally`. The tests cover it (`test_show_in_folder`).
