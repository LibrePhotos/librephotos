# sharing

TLA+ models of what users share and the folders their libraries claim: library folders and scan directories of
different users, the copies without metadata a library share serves, and the Nextcloud scan.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code of the PR that added this folder (on top of a2368f10b).

## LibraryFolderOverlap

Promise: no two users' library folders overlap, whichever way they are added: a further library folder or a scan
directory, by two admins at once.

| Action | Backend |
|---|---|
| `Begin(r)` | with `Fixed`, `hold_library_folders` (`apps/backend/api/accounts/library_lock.py`): `pg_advisory_xact_lock` on PostgreSQL, the IMMEDIATE transaction on SQLite |
| `Check(r)` | `normalize_library_folder` (folder adds, `api/photos/library_folders.py`) or `claim_directories` (scan directories, `api/accounts/directories.py`) under the lock: every other user's committed folders and directories |
| `Insert(r)` | `LibraryFolder.objects.create` or `save_user_fields`, and the commit |
| `Kill(r)` | the request dies; its transaction and lock go with it |

Constants: `Db` (`"pg"`: READ COMMITTED, `"sqlite"`: BEGIN IMMEDIATE), `RbKind` (the second request adds a
folder or sets a scan directory), `Fixed` (every write takes the lock), `LockScanDir` (scan directory writes take it too).

| Config | Db | RbKind | Fixed | LockScanDir | Kind | Expected |
|---|---|---|---|---|---|---|
| LibraryFolderOverlapPg | pg | folder | TRUE | TRUE | current code | ok |
| LibraryFolderOverlapSqlite | sqlite | folder | TRUE | TRUE | current code | ok |
| LibraryFolderOverlapPgScanDir | pg | scandir | TRUE | TRUE | current code | ok |
| LibraryFolderOverlapSqliteScanDir | sqlite | scandir | TRUE | TRUE | current code | ok |
| LibraryFolderOverlapBrokenNoLockPg | pg | folder | FALSE | FALSE | mutation (the code before this fix) | NoTwoOwners |
| LibraryFolderOverlapBrokenNoLockSqliteScanDir | sqlite | scandir | FALSE | FALSE | mutation (the code before this fix) | NoTwoOwners |
| LibraryFolderOverlapBrokenFoldersOnly | pg | scandir | TRUE | FALSE | mutation | NoTwoOwners |

The checks before the lock only answer early and are left out. The upload folder and a new user's folder go
through the same lock and check; `auth/DirOverlap.tla` models two scan directory changes.

## NextcloudChange

Promise: a file changed on the Nextcloud server reaches the user's photo with the first scan that runs to its end,
also after a scan that downloaded it stopped before processing it; a partly downloaded file is never indexed.

| Action | Backend (`apps/backend/nextcloud/directory_watcher.py`) |
|---|---|
| `Snap` | `scan_photos` -> `indexed_paths` and `recorded_reads`, before any download; `rec` is the File row's recorded read (`Null`: none, a row indexed before #2296) |
| `Compare` | `_sync_local_copies` -> `compare_local_copy`; a `CURRENT` copy is skipped only when it is indexed and `_read_as_it_is`: the File row's recorded `indexed_mtime_ns` is the copy's `st_mtime_ns` now |
| `DownloadWrite`, `DownloadMove` | `download`: a `.part` file; with `Reset` the File row's record becomes `UNREAD_DOWNLOAD` (0), then `os.replace` |
| `Process` | `handle_new_image`, which records the mtime it read (`indexed_mtimes.record`) |
| `Stop` | a cancel (`stop_if_cancelled`), a kill or a lost lease after the downloads |
| `Change`, `StartScan`, `Finish`, `Other` | the server's change, a scan's start and end, and another scan reading the file |

| Config | Skip | Download | Reset | Legacy | Kind | Expected |
|---|---|---|---|---|---|---|
| NextcloudChange | record | atomic | TRUE | FALSE | current code | ok |
| NextcloudChangeLegacy | record | atomic | TRUE | TRUE | current code, a photo imported before reads were recorded | ok |
| NextcloudChangeBrokenNoReset | record | atomic | FALSE | TRUE | mutation (the first version of this fix) | CompleteScanImportsTheChange |
| NextcloudChangeBrokenPathOnly | path | atomic | FALSE | FALSE | mutation (the code before this fix) | CompleteScanImportsTheChange |
| NextcloudChangeBrokenDirect | record | direct | TRUE | FALSE | mutation | NeverIndexesAPartialFile |

A sidecar (no record is kept for one) and an exact copy (it shares the row of the file it copies) keep the path
rule; the model leaves them out.

## CopiesForget

Promise: once an owner's last library share is gone and nothing is in flight, none of their copies without metadata
is left on disk.

| Action | Backend (`apps/backend/api/sharing/copies.py`) |
|---|---|
| `Del(d)`, `Check(d)`, `Commit(d)` | `share.delete()` -> post_delete `forget_copies_after_last_share`: with `Fixed`, the owner's User row is locked (`select_for_update(no_key=True)`) before the remaining shares are counted, and `forget_owner_copies` is queued in the same transaction (`enqueue_task_at`) |
| `Forget(d)` | `forget_owner_copies`: `shutil.rmtree` of the owner's copies, unless the owner shares their library again by then |
| `Kill(d)` | the process dies between the commit and `on_commit` (the code before) |
| `Access`, `Write`, `Recheck` | `ensure_copy` for a library share: the grant, `_make` with `os.replace`, then with `Fixed` a look for a share of the owner (`_shared`) that removes the copy when there is none |

Constants: `Db`, `WithCopy` (a copy request runs), `Fixed`, `WithKill`, `RecheckAfterWrite`.

| Config | Db | WithCopy | Fixed | WithKill | RecheckAfterWrite | Kind | Expected |
|---|---|---|---|---|---|---|---|
| CopiesForgetPg | pg | TRUE | TRUE | TRUE | TRUE | current code | ok |
| CopiesForgetSqlite | sqlite | TRUE | TRUE | TRUE | TRUE | current code | ok |
| CopiesForgetBrokenPg | pg | FALSE | FALSE | FALSE | TRUE | mutation (the code before this fix) | NoCopyWithoutShare |
| CopiesForgetBrokenSqliteCopy | sqlite | TRUE | FALSE | FALSE | TRUE | mutation (the code before this fix) | NoCopyWithoutShare |
| CopiesForgetBrokenSqliteKill | sqlite | FALSE | FALSE | TRUE | TRUE | mutation (the code before this fix) | NoCopyWithoutShare |
| CopiesForgetBrokenNoRecheck | pg | TRUE | TRUE | TRUE | FALSE | mutation | NoCopyWithoutShare |

Copies made for an album or a shared person (`allow_new` given) are not checked after the write: their owner may
have no library share at all.

## CopyLock

Promise: at most one live request makes a given copy at a time.

| Action | Backend (`apps/backend/api/sharing/copies.py`) |
|---|---|
| `Create(w)` | `_copy_lock`: open the copy's stripe, one of 1024 lock files under `MEDIA_ROOT/library_copy_locks/` (`copy_lock_path`: crc32 of `<owner>/<copy name>`), and take an OS lock on it (`try_lock` from `librephotos/instance_lock.py`: `flock`, or `msvcrt.locking` on Windows); 503 at once when it is held |
| `Make(w)`, `Release(w)` | `os.path.exists(final)` again, `_allow_new_copy`, `_make`; closing the file drops the lock. The lock file stays |
| `Kill(w)` | the holder dies; the OS drops its lock |
| `Stale(w)`, `Remove(w)`, `Retake(w)` | `Mode = "file"` only: the code before, which took over a lock file older than `STALE_LOCK_SECONDS` or missing, and removed it by path |

| Config | Mode | Kind | Expected |
|---|---|---|---|
| CopyLock | kernel | current code | ok |
| CopyLockBrokenFile | file | mutation (the code before this fix) | OneMaker |
| CopyLockBrokenRacy | kernelRacy | mutation | OneMaker |

Lock files live outside the copy folders and are never removed, so a holder's file is never unlinked under it. Two
different copies on one stripe exclude each other too (a 503 for the second), which the model leaves out: it only
makes fewer makers.
