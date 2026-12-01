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

## LibraryPageGrants

Promise: a recipient never gets a photo of a shared library with no redaction at all, and gets its location only
when the owner had that switch on at some moment of the request.

| Action | Backend |
|---|---|
| `Step1(r)`, `Step2(r)` | the read of the shares (`library_share`, `timeline_shares` in `apps/backend/api/sharing/library_photos.py`) and the read of the photos (`library_view`, `own_view` in `api/timeline/photos.py`), in the order `Mode` says |
| `Serialize(r)` | `PhotoSummarySerializer` with the grants read: `LibraryViewLookup` (`api/sharing/grants.py`), handed over as `TimelineView.grants` under the `LIBRARY_GRANTS` context key; a photo of an owner missing from them is shown as with every switch off |
| `Leave`, `Share`, `FlipOn`, `FlipOff` | the recipient leaves or the owner stops sharing, shares again, or turns `share_location` on or off |
| `Crash(r)` | the request dies; the client retries |

Constants: `Mode`, `LiveRows` (with `fixed`: the photos through the live share rows, as a view that reaches photos
another way would; a row whose owner is missing from the shares read is then redacted as `LibraryGrant()`).

| Config | Mode | LiveRows | Kind | Expected |
|---|---|---|---|---|
| LibraryPageGrants | fixed | FALSE | current code | ok |
| LibraryPageGrantsLiveRowsFailClosed | fixed | TRUE | current code, the fail-closed default | ok |
| LibraryPageGrantsBrokenLateGrants | code | FALSE | mutation (the code before this fix) | NoUnredactedRow |
| LibraryPageGrantsBrokenLiveRows | grantsFirst | FALSE | mutation | NoUnredactedRow |

Every other read of a shared library's photos takes the same one read: `received_library_shares`
(`api/models/library_share.py`) keeps the requester's shares for the rest of the request
(`OneReadOfLibrarySharesMiddleware`, `api/sharing/middleware.py`), and `shared_library_q`, `visible_to`,
`received_grants`, `library_grant`, `timeline_shares` and `library_share` all read it. The search
(`api/views/search.py`) and the "Shared with you" photo lists also hand their grants to the serializer
(`LIBRARY_GRANTS`, `GrantLookup.read_now`).

## PublicLinkRevoke

Promise: a slug a committed revoke dropped never opens the link again.

| Action | Backend |
|---|---|
| `Load(r)` | `SetPhotoShare.post` (`apps/backend/api/views/public_photos.py`) or `SetUserAlbumPublic.post` (`api/views/public_albums.py`): the link row, or a new one |
| `Save(r)` | `share.save()` with the columns as loaded: a revoke clears `enabled` and the slug, a save keeps the slug it loaded |
| `Kill(r)` | the request dies between the two |
| `Visit` | `active_photo_share(slug)` / `PublicAlbumBySlug` |

With `Mode = "locked"`, `Load` and `Save` are one step: one `transaction.atomic()` that first locks the photo or
album row (`select_for_update(no_key=True)`) on PostgreSQL and begins IMMEDIATE on SQLite.

| Config | Mode | Kind | Expected |
|---|---|---|---|
| PublicLinkRevoke | locked | current code | ok |
| PublicLinkRevokeBrokenUnlocked | code | mutation (the code before this fix) | RevokedStaysRevoked |
| PublicLinkRevokeBrokenKeepSlug | lockedKeepSlug | mutation | RevokedStaysRevoked |

## Nextcloud downloads

Not a model: the Nextcloud scan downloads below `DATA_ROOT/nextcloud_media/<user>`, which no library walk enters
(`_discover_scan_paths` leaves it out, or the other users' folders in it for a root stored there before; the walk
compares symbolic link targets too), and no scan directory, upload folder or library folder may lie in it
(`reject_overlap_with_another_user`). A path rule, not an order of steps.
