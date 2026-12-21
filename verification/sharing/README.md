# sharing

TLA+ models of what users share and the folders their libraries claim: library folders and scan directories of
different users, albums, people and libraries shared with other users, public links, the copies without metadata
that recipients get, and the Nextcloud scan.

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
| `Stop` | a cancel (`stop_if_cancelled`, before each download and each import), a kill or a lost lease |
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

## NextcloudFolder

Promise: a Nextcloud scan never reads what another account downloaded, an account keeps the folder it has, and the
upgrade from 1.7.0 leaves it the folder in use.

| Action | Backend |
|---|---|
| `OldScan(u, i)` | 1.7.0: the Nextcloud scan into the folder of the username; `i` is who indexed the new file first, `u` or a library scan of the data folder |
| `Download(u)` | 1.7.0: a first download that a library scan imported and its own account not yet |
| `LibraryScan(f)`, `StopScanning`, `Disconnect` | 1.7.0: a library scan of the data folder imports the downloads; its account gets another folder to scan, or removes its Nextcloud settings |
| `Rename(u)`, `Delete`, `Create` | an account is renamed or deleted, and another one gets the name, a new one or one renamed to it |
| `Upgrade` | `folders_in_use` in `apps/backend/api/migrations/0271_nextcloud_folder.py` |
| `Scan(u)` | `folder_of` (`apps/backend/nextcloud/folders.py`), one transaction under `hold_library_folders`, then the import |
| `RemoveFolder` | somebody removes a folder from the disk |

The folders at the upgrade are every mix these steps of 1.7.0 can make. The account that scans the data folder is
either one of its own or the first one of the name that changes hands. With `Ids` = reused the second account has the id
of the first one, which is deleted by then: on SQLite a migration that rebuilds the table of users sets the next id back
to the highest one left.

| Config | Migration | Second account | Kind | Expected |
|---|---|---|---|---|
| NextcloudFolder | rule | created | current code | ok |
| NextcloudFolderRenamed | rule | renamed | current code | ok |
| NextcloudFolderReusedId | rule | created, `Ids` = reused | current code | ok |
| NextcloudFolderBrokenByName | none | created | mutation (the code before this fix) | NobodyReadsAnothersDownloads |
| NextcloudFolderBrokenHolds | holds | created | mutation | NobodyReadsAnothersDownloads |
| NextcloudFolderBrokenScanned | scanned | renamed | mutation | NobodyReadsAnothersDownloads |
| NextcloudFolderBrokenUndated | undated | renamed | mutation | NobodyReadsAnothersDownloads |
| NextcloudFolderBrokenHolder | holder | created | mutation | NobodyReadsAnothersDownloads |
| NextcloudFolderBrokenRefuse | refuse | created | mutation | UpgradeKeepsTheFolderInUse |
| NextcloudFolderBrokenOwnName | own | created | mutation | UpgradeKeepsTheFolderInUse |
| NextcloudFolderBrokenReusedId | ageless | created, `Ids` = reused | mutation | NobodyReadsAnothersDownloads |
| NextcloudFolderBrokenScans | scans | created | mutation | UpgradeKeepsTheFolderInUse |
| NextcloudFolderBrokenPending | pending | created | mutation | NobodyReadsAnothersDownloads |
| NextcloudFolderBrokenDiskOnly | rule, `Memory` = disk | created | mutation | NobodyReadsAnothersDownloads |

Left out, because the database does not tell them apart:

- Downloads a scan left on the disk without importing them. No row says whose they are. An account that gets a new folder
  downloads them again; one that keeps its folder reads them. The same when only a library scan imported them.
  The model has one such state, a first download into an unused folder (`Download`), while its account exists and the
  account that imported it still scans the data folder.
- An account that indexed every download of another one before it and was then given its name.
- Photos of a former owner that were imported again after the first one of the new account, so that their date hides who
  had the folder before. This matters for an account that scans the data folder, has no Nextcloud settings any more and
  gave up its name: the next account of that name gets the folder. It also matters for the next case.
- A new account with the id and the name of a deleted one, when no photo of the files in that folder is as old as the
  deleted account.

One state ends with a new folder although nobody else downloaded there: a library scan of the data folder was first with
files of an account's first download, so nothing of the account is older than them (`NobodyElseUsed` does not ask for that
folder). Names that differ in case only are in the tests.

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

Copies made for an album or a shared person (`allow_new` given) are not checked for a share after the write: their
owner may have no library share at all. That the photo is still there is checked for every copy (CopyFollowsFile).

## CopyFollowsFile

Promise: the copy a recipient gets is of the photo's main file as the last scan read it when they asked, or newer, and
turned as the photo is, also after another of its files became the main file; each picture is copied once, also on a
mount with changing file times; a photo keeps one copy, and none once it is purged. A copy that could not be deleted is
never served once the photo is turned, and the daily cleanup removes it (`NoStaleCopy`).

| Action | Backend (`apps/backend/api/sharing/copies.py`) |
|---|---|
| `Ask(r)` | `ensure_copy` -> `content_tag`: the name has the content hash of the main File row and, with `TagTurn`, the photo's orientation (`copy_tag`); a copy of that name is served |
| `Enter(r)` | `_copy_lock` of the photo (held: a 503); a copy of that name made meanwhile is served, an offline original has no new one (404); `_make_counted`: `_source`, then the count |
| `Read(r)`, `Place(r)` | `_make`: reads the file as it is by then, `os.replace`; `_remove_copies` of the other names |
| `Check(r)` | `_source` again: the copy goes when the row went, or has another file or orientation |
| `Change`, `Scan` | the file is replaced, and `rekey_replaced_file` (`directory_watcher/file_handlers.py`) gives its row the new hash while the photo keeps its `image_hash` |
| `Switch` | another file of the photo becomes its main file: `SetMainFileView` (`views/photos.py`), `stand_in_for_main_file` (`photos/files.py`), an image that takes the place of its RAW |
| `Turn`, `Adopt`, `Drop` | a rotation written into the file, `_adopt_written_orientation` (`metadata/photo_writer.py`) and its `delete_copies` after the commit; the File row keeps its hash. `DropOnTurn` = FALSE: the delete fails (`_remove` ignores the `OSError`, a copy being streamed on Windows) |
| `Drift`, `Mount` | the mount gives another time for the same file; the drive goes offline and comes back |
| `Purge`, `DelCopies` | the photo's row goes or is re-keyed and commits, then `delete_copies` (`api/photos/file_cleanup.py`) |
| `Kill(r)`, `Sweep` | the process dies under the lock; `remove_orphaned_copies` in the daily cleanup (`api/photos/retention.py`). With `SweepStale` it removes every copy whose tag is not the photo's current one (`_current_tags`); without it, as up to 1.7.0, only the copies of photos that are gone and the plain names of 1.7.0 |

It starts with no copy, or with one 1.7.0 made of either file.

| Config | Name | Kind | Expected |
|---|---|---|---|
| CopyFollowsFile | hash | current code | ok |
| CopyFollowsFileTurned | hash | current code, with a rotation written into the file | ok |
| CopyFollowsFileDrift | hash | current code, with changing file times | ok |
| CopyFollowsFileKill | hash | current code, a process is killed | ok |
| CopyFollowsFileBrokenHashName | photo | mutation (the code up to 1.7.0) | ServesTheFile |
| CopyFollowsFileBrokenTakeOver | hash | mutation, `TakeOver` = TRUE: a copy of 1.7.0 newer than the main file is renamed | ServesTheFile |
| CopyFollowsFileBrokenTimeName | time | mutation, with changing file times | MadeOnceAPicture |
| CopyFollowsFileBrokenNoRecheck | hash | mutation, `Recheck` = FALSE (the code up to 1.7.0) | NothingLeftOfAPurgedPhoto |
| CopyFollowsFileBrokenUntidy | hash | mutation, `Tidy` = FALSE | OneCopyAPhoto |
| CopyFollowsFileStuckCopy | hash | current code, the copy cannot be deleted after a turn (`DropOnTurn` = FALSE); also `NoStaleCopy` | ok |
| CopyFollowsFileBrokenTurnKept | hash | mutation, `TagTurn` = FALSE and `SweepStale` = FALSE (the code up to 1.7.0), the copy cannot be deleted after a turn | ServesTheFile |
| CopyFollowsFileBrokenStaleKept | hash | mutation, `SweepStale` = FALSE, the copy cannot be deleted after a turn | NoStaleCopy |
| CopyFollowsFileBrokenNoCleanUp | hash | mutation, `CleanUp` = FALSE, a process is killed | LeftoversGo |

Left out: between `Place` and `Check`, and for good when a process is killed right there, a copy read before a turn can
be served although the turn is done; a rescan gives the file another hash and the copy another name. The copies of an edited photo are named by the
version of the edit; the order of an edit and its files is in metadata/EditorVersions and trash/EditFiles.

## CopyBudget

Promise: at most `COPIES_PER_HOUR` new copies of one recipient are counted in an hour, and nobody is refused while
fewer were made.

| Action | Backend (`apps/backend/api/sharing/copies.py`) |
|---|---|
| `Start(r)`, `Tick` | `_hour()` by the request's clock; the next hour begins |
| `Count(r)`, `Renew(r)`, `Again(r)` | the three conditional `UPDATE`s of `_count_copy`, on the `LibraryShare` row (`_allow_new_copy`) or the `CopyBudget` row (`allow_album_copy`) |

| Config | Mode | Kind | Expected |
|---|---|---|---|
| CopyBudget | code | current code | ok |
| CopyBudgetBrokenTwoSteps | two | mutation (the code before this fix) | NobodyIsTurnedAwayNeedlessly |
| CopyBudgetBrokenReadFirst | read | mutation | WithinTheBound |

A copy that is counted and then fails to be made stays counted: the bound is on the work.

## CopyLock

Promise: at most one live request makes a given copy at a time.

| Action | Backend (`apps/backend/api/sharing/copies.py`) |
|---|---|
| `Create(w)` | `_copy_lock`: open the copy's stripe, one of 1024 lock files under `MEDIA_ROOT/library_copy_locks/` (`copy_lock_path`: crc32 of `<owner>/<image_hash>`), and take an OS lock on it (`try_lock` from `librephotos/instance_lock.py`: `flock`, or `msvcrt.locking` on Windows); 503 at once when it is held |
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

## LibraryShareSend

Promise: once a phone has pulled the whole feed, it keeps nothing of a photo that a switch of a library share took
away.

| Action | Backend |
|---|---|
| `Write`, `Bump` | the create and the change in `LibraryShareViewSet` (`apps/backend/api/views/library_shares.py`) and the `post_save` receiver `_library_share_saved` (`api/sync_signals.py`), which bumps the photos the owner shared with the person one by one; one transaction with `Atomic` |
| `Kill` | the web process dies between the two |
| `Pull` | the phone's next pull (`api/views/sync.py`) |

| Config | Atomic | Kind | Expected |
|---|---|---|---|
| LibraryShareSend | TRUE | current code | ok |
| LibraryShareSendBrokenTwoCommits | FALSE | mutation (the code before this fix) | PhoneForgetsWhatIsOff |

The cursor of the feed and its overlap are in metadata/SyncFeed.

## AlbumSave

Promise: a switch of an album the owner turned off stays off while another request changes the same album, and a
deleted album stays deleted.

| Action | Backend |
|---|---|
| `Load(r)` | `get_object()` of `AlbumUserViewSet` and `AlbumUserEditViewSet`, or the read in `SetUserAlbumShared` (`apps/backend/api/views/{albums,sharing}.py`) |
| `Save(r)` | `save_album` (`api/albums/members.py`), after the album's photos or members were changed |
| `Off`, `Delete` | the PATCH of a **What members see** switch, and the delete, from another tab |

| Config | Mode | Kind | Expected |
|---|---|---|---|
| AlbumSave | columns | current code | ok |
| AlbumSaveBrokenFull | full | mutation (the code before this fix) | SwitchedOffStaysOff |
| AlbumSaveBrokenInsert | columnsForced | mutation (a full save did this too) | DeletedStaysDeleted |

## AlbumMember

Promise: an album shared with the same person twice at once, or shared and unshared, never fails, and is never taken
off the phone of someone it is shared with.

| Action | Backend (`set_member_role` in `apps/backend/api/albums/members.py`, one transaction) |
|---|---|
| `Read(r)` | `_membership(lock=True)` and, with a row, the change of role or the removal under its lock |
| `Insert(r)`, `Commit(r)` | `_joined`: `shared_to.add` in a savepoint; a conflict reads the row again |
| `DelNone(r)`, `Tomb(r)` | without `Fixed`: `shared_to.remove` of someone with no row, which deletes nothing and writes a tombstone (`api/sync_signals.py`) |

| Config | Fixed | R | Kind | Expected |
|---|---|---|---|---|
| AlbumMember | TRUE | viewer, contributor, unshare | current code | ok |
| AlbumMemberBrokenSharedTwice | FALSE | viewer, contributor | mutation (the code before this fix) | NobodyFails |
| AlbumMemberBrokenTombstone | FALSE | viewer, unshare | mutation (the code before this fix) | SharedAlbumStaysOnThePhone |

PostgreSQL only: on SQLite the transactions run one after the other. A contributor's photos against a change of role
are faces/AlbumMembers.

## AlbumMerge

Promises (`apps/backend/api/albums/merging.py` `merge_user_albums`, `delete_user_albums`; user guide `albums.md`): merging or deleting albums in bulk never deadlocks with another bulk action, a contributor adding photos or a change of role (`CHECK_DEADLOCK`); a photo link only vouches in the target when its contributor's role in the album it came from let it vouch, so a link left behind by a viewer never shows again (`NoRevivedLink`); a photo a contributor added stays in the album it was merged into unless it was taken out or deleted on purpose (`AddKept`).

| Action | Backend |
|---|---|
| `MemStep(m)` | `_lock_owned_albums`: `select_for_update` of the member rows of every album of the request, in album order (`MembersFirst`) |
| `AlbStep(m)` | `_lock_owned_albums`: `select_for_update` of the albums in id order (`OneLock`; the first version locked the target, then the sources); an album gone meanwhile answers 404 |
| `Move(m)` | `_merge_members` (the target's member rows; `take_out_contributions` of a viewer who becomes a contributor, `FreshUpgrade`), `_merge_photos` (with `VouchedOnly` the owner's photos and those a current contributor of that source added), `source.delete()` (the source's member rows); `del` deletes B |
| `MergeCommit(m)` | the commit of the atomic block |
| `AddLockMember`, `AddCheck`, `AddInsert`, `AddCommit` | `_add_photos` into A: `role_of(lock=True)`, the role check, the link insert (FOR KEY SHARE on the album row), the commit |
| `RoleLockMember`, `RoleLockAlbum`, `RoleTakeOut` | `_set_role` from contributor to viewer in A: the member row lock, `take_out` (`lock_album`) of X's photos, the commit |

Constants: `TwoMerges` (m2 merges B into A while m1 merges A into B), `WithDelete` (del deletes B), `WithAdd`, `WithRole`, and the switches above. X starts as nobody, a viewer or a contributor of each album, with a photo link in each album it is a member of (a viewer's is a link left behind).

| Config | Kind | Expected |
|---|---|---|
| AlbumMerge | current code: two merges, a delete, an add and a change of role | ok |
| AlbumMergeBrokenAlbumFirst | the first version's lock order, against an add | deadlock |
| AlbumMergeBrokenAlbumFirstRole | the first version's lock order, against a change of role | deadlock |
| AlbumMergeBrokenLockOrder | mutation `OneLock = FALSE` (the first version): two merges in opposite directions | deadlock |
| AlbumMergeBrokenStale | mutation `VouchedOnly = FALSE` (the first version) | NoRevivedLink |
| AlbumMergeBrokenUpgrade | mutation `FreshUpgrade = FALSE` (the first version) | NoRevivedLink |

PostgreSQL only: on SQLite the transactions run one after the other. Comments and likes go with the album they were made in, so a merge drops those of the sources (user guide).

## PersonRecipients

Promise: a person is shared with exactly the list the owner saved last.

| Action | Backend |
|---|---|
| `Read(r)`, `Write(r)` | `set_recipients` (`apps/backend/api/faces/person_shares.py`); one step with `Locked`, under the row lock of the owner's account |

| Config | Locked | Kind | Expected |
|---|---|---|---|
| PersonRecipients | TRUE | current code | ok |
| PersonRecipientsBrokenUnlocked | FALSE | mutation (the code before this fix) | LastListWins |

## SharingShown

Promise: a tab that has its answer shows sharing exactly while it leads somewhere: the address is open, there is another account, or something is public (`RightOnceAnswered`). Every other tab gets there by itself (`Settles`).

| Action | Code |
|---|---|
| `Open(t)`, `Close(t)` | `POST /api/own-computer/devices/`; `useSaveOtherDevicesMutation` asks for everything again |
| `Join(t)`, `Leave(t)` | an account is made or deleted; with `AsksAgain`, `useSignUpMutation` and `useDeleteUserMutation` ask for the user's details again |
| `Publish(t)`, `Withdraw(t)` | the first public link, photo or profile, and the end of the last one; only where sharing shows |
| `ReadOpen(t)`, `ReadPeople(t)`, `ReadPublic(t)` | the three questions of `shows_sharing` (`apps/backend/api/sharing/audience.py`), each read on its own |
| `Refresh(t)` | the tab asks for the details again by itself |

Left out: a request from another address, which always shows sharing, and the time before the first answer, when a page opened at an address of this computer shows none.

| Config | Rule | AsksAgain | Kind | Expected |
|---|---|---|---|---|
| SharingShown | all | TRUE | current code | ok |
| SharingShownBrokenAddressOnly | address | TRUE | mutation: the address alone decides | RightOnceAnswered |
| SharingShownBrokenLostLink | people | TRUE | mutation: what is public does not count | RightOnceAnswered |
| SharingShownBrokenNoQuestion | all | FALSE | mutation (the hooks before this model) | RightOnceAnswered |

Last confirmed against the code at cc2429a63 plus the PR that added it.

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

## LinkWrites

Promise: once the user has revoked a public link in the web app, and everything the dialogs sent has reached the server,
the link is closed (`RevokedIsClosed`). To the server every save of a link is "open it, with this expiry", so one that
arrives after the revoke opens it again, with a new address.

| Action | Code |
|---|---|
| a pick of an expiry or an address | `linkWrites.change` in `apps/frontend/src/api_client/linkWrites.ts`: it waits for the saves before it, asks whether the link is still open (`Check`), and is then sent |
| the revoke here | `linkWrites.close`: sent at once; what waits is dropped; what was already on its way may arrive after it, so the revoke is sent once more when those have their answer (`After = "again"`) |
| the revoke elsewhere | another window or device |
| arrivals | `SetPhotoShare.post`, `SetUserAlbumPublic.post`. A request whose answer was lost can still arrive |

The photo's dialog is `PhotoShareLinkModal.tsx` with `usePhotoShareMutation.ts`, the album's `AlbumSlugSection.tsx` with
`useToggleUserAlbumPublicMutation.ts`.

| Config | After | Check | Race | Kind | Expected |
|---|---|---|---|---|---|
| LinkWrites | "again" | TRUE | FALSE | current code | ok |
| LinkWritesGoesOn | "goesOn" | TRUE | FALSE | mutation (the code before 1.8.0) | RevokedIsClosed |
| LinkWritesOnce | "once" | TRUE | FALSE | mutation | RevokedIsClosed |
| LinkWritesUnchecked | "again" | FALSE | FALSE | mutation (the code before 1.8.0) | RevokedIsClosed |
| LinkWritesRace | "again" | TRUE | TRUE | known residual | RevokedIsClosed |

`LinkWritesRace` is the residual: the link is revoked in another window in the moment between the question and the
change. Only the server can refuse that change, with a field that says "only if the link is still open".

## AccountLocks

Promise: deleting an account, a change of what it shares, a report of removed files and the start of a job for everyone
never deadlock with each other, and neither do the deletion of an account and a person shared with someone with a change
of people and faces. PostgreSQL; on SQLite the transactions run one after the other.

Every transaction that needs the row of an account and other rows takes the accounts first, all of them in the order of
their ids (`lock_users` in `apps/backend/api/accounts/user_locks.py`, `FOR NO KEY UPDATE`).

| Transaction | Backend |
|---|---|
| `owner`, `recipient` | the delete of an account: `_lock_accounts` in `prepare_user_deletion` (`api/accounts/deletion.py`) locks every account deleted with it, `deleted`, and the owners of the libraries shared with them; `_lock_library` the photos, the clustering lock and the people; then Django's collector and the receivers |
| `switch`, `end`, `create` | `LibraryShareViewSet` (`api/views/library_shares.py`) with `_resend_redacted_photos` (`api/sync_signals.py`) and `forget_copies_after_last_share` (`api/sharing/copies.py`) |
| `people` | `set_recipients` (`api/faces/person_shares.py`): on the first share the photos, then the person, then the rows of the share |
| `remove` | `delete_people` (`api/faces/people.py`) of both people, and the part of `merge_people` (`api/faces/merge.py`) that deletes one: the people `FOR UPDATE`, their faces, and the rows of the share with the cascade |
| `rekey` | `rekey_replaced_file` (`api/directory_watcher/file_handlers.py`): the photo `FOR UPDATE`, its people, its faces |
| `cluster` | `create_all_clusters` (`api/faces/classify.py`): the account (`lock_account`), the clustering lock, the people, the faces |
| `report` | `ScanFilesView` (`api/views/scan_triggers.py`): `detach_removed`, then the start of the scan of the other files (`_lock_starts`, `FOR UPDATE`) |
| `all` | `lock_all_starts` (`api/jobs/queue.py`) |

`GoingMode` is the lock the delete takes on the accounts it deletes (`n`), `StartMode` the lock of a job start (`_lock_starts`, `lock_all_starts`: `x`), `ClusterMode` the account lock of the clustering (`lock_account`: `n`). The two mutations with other modes show why a long clustering still holds up a job start of its account: an account lock the clustering shares with job starts deadlocks with a delete one way or the other. `Old` names the transactions that take the accounts as before, `Late` those that take the rows of the library as before:
the deletion writes the people as they lie in the table, and `set_recipients` writes the person last. The lock of a foreign
key is taken at the commit. The order of the transactions that change people and faces among themselves is
faces/PersonLocks and faces/FaceLockOrder.

| Config | Txns | Old | Kind | Expected |
|---|---|---|---|---|
| AccountLocks | owner, recipient, switch, end, create, people, report, all | none | current code | ok |
| AccountLocksLibrary | owner, people, remove, rekey, cluster | none | current code | ok |
| AccountLocksBrokenDeletionOrder | owner, remove | none (`Late`: owner) | mutation (the code before this fix) | deadlock |
| AccountLocksBrokenPersonLast | people, remove | none (`Late`: people) | mutation (the code before this fix) | deadlock |
| AccountLocksBrokenPhotoLast | people, rekey | none (`Late`: people) | mutation (the code before this fix) | deadlock |
| AccountLocksBrokenSwitch | owner, switch | switch | mutation | deadlock |
| AccountLocksBrokenEnd | owner, end | end | mutation | deadlock |
| AccountLocksBrokenDeletionSwitch | owner, switch | both | mutation (the code before this fix) | deadlock |
| AccountLocksBrokenDeletionPeople | owner, people | owner | mutation | deadlock |
| AccountLocksBrokenPeopleAll | people, all | people | mutation | deadlock |
| AccountLocksBrokenCreateAll | create, all | create | mutation (the code before this fix) | deadlock |
| AccountLocksBrokenDeletionAll | owner, all | owner | mutation (the code before this fix) | deadlock |
| AccountLocksBrokenReportSwitch | switch, report | report | mutation (the code before this fix) | deadlock |
| AccountLocksBrokenReportDeletion | owner, report | report | mutation (the code before this fix) | deadlock |
| AccountLocksBrokenDeleteForUpdate | owner, people, remove, rekey, cluster | none (`GoingMode` x, `ClusterMode` k, `StartMode` n) | mutation | deadlock |
| AccountLocksBrokenClusterKeyShare | owner, people, remove, rekey, cluster | none (`ClusterMode` k, `StartMode` n) | mutation | deadlock |

Left out: a library share committed between the read of the owners and their lock in the delete of its recipient. The
delete then fails on the foreign key, and `DeleteUserViewSet` runs it once more.

## NameShare

Promise: a face name of one user is suggested to another only while its owner shares it; a No and an undone Yes hold,
whatever the owner and the matching do meanwhile; and no name the recipient gave is lost.

One face of the recipient, two people of the owner that both look like it. A run of the matching is one task on one of
two workers, which can die at any step.

| Action | Backend |
|---|---|
| `EndShare`, `StartShare` | `NameShareViewSet` (`apps/backend/api/views/name_shares.py`); also the members of a shared group (`api/faces/groups.py`) and a person hidden or shown (`api/faces/hidden_people.py`) |
| `DeletePerson`, `Merge` | `perform_destroy` of the owner's people (`api/views/albums.py`), `merge_people` with `move_shared_name` (`api/faces/merge.py`) |
| `Ask` (inside the others) | `request_name_matching` (`api/faces/name_matching.py`): `NameMatching.requests` counts up, which stops the runs under way (`newest` = 0), and a task is queued, in the transaction of the change |
| `NewPerson` | the owner names somebody: `match_after_naming` queues a task for a minute later and stops no run; `match_after_new_faces` (an upload, a training) is the same. One task waits per recipient, so `waiting` is a flag: a second task that waits only runs again |
| `ReadPeople`, `Forget`, `ReadFace`, `Store` | `match_shared_names`: the people shared, `_forget_other_people`, a page of faces with its Nos, `_store`. A run counts `requests` up at its start and remembers the number, so the run that started last is the one that writes. `Forget` and `Store` hold the `NameMatching` row and stop when a newer request is there |
| `Kill` | the worker dies, the queue hands the task out again |
| `AcceptRead`, `AcceptLabel`, `RejectRead`, `RejectWrite`, `Restore` | `accept_name`, `reject_name`, `restore_name` (`api/faces/name_answers.py`) |
| `Undo`, `OtherLabel` | `POST /api/restore-face-labels/`, `POST /api/labelfaces` |
| `Shown` | `live_suggestions` (`api/faces/shared_names.py`), asked by every read and answer |

| Config | Changed | Kind | Expected |
|---|---|---|---|
| NameShare | | current code | ok |
| NameShareBrokenTrustsRows | `ReadsLive` | mutation | OnlySharedIsShown |
| NameShareBrokenLateRun | `ChecksRequest` | mutation | NothingIsLeftBehind |
| NameShareBrokenNotAsked | `AsksAtEnd` | mutation | NothingIsLeftBehind |
| NameShareBrokenMergeForgetsNo | `CarriesNo` | mutation | NoHolds |
| NameShareBrokenNoPersonLock | `LocksPerson` | mutation | NothingBreaks |
| NameShareBrokenOverwrites | `OnlyUnnamed` | mutation | NoOtherNameLost |
| NameShareBrokenTidiesNamed | `KeepsNamed` | mutation | UndoBringsItBack |
| NameShareBrokenQuietRestore | `RestoreAsks` | mutation (found by the model) | MatchesWhatIsShared |
| NameShareBrokenQuietDelete | `AsksAtDelete` | mutation (found by the model) | UndoBringsItBack |
| NameShareBrokenQuietNaming | `AsksAtNaming` | mutation (the code before the fix) | MatchesWhatIsShared |
| NameShareBrokenCountsRunning | `CountsRunning`: a running task counts as the waiting one | mutation | MatchesWhatIsShared |

Left out: when a waiting task runs. The answers in the web app are web-ui/SharedNameAnswers; what a No means after a Yes
is NameYesNo.

## NameYesNo

Promise: a No to a shared name survives a Yes on the same card, in either order, and the recipient's next training; a Yes
never names a face with a No; an undone Yes leaves no trace; a No taken back leaves the user's own "not this person".

Three faces on the card of one shared name, two of them the same face in a burst; two people of the recipient a Yes may
put faces on. `byYes` and `meant` are what the user did in truth, whatever the rows say.

| Action | Backend |
|---|---|
| `YesRead`, `YesWrite` | `accept_name` (`apps/backend/api/faces/name_answers.py`). The write holds the recipient's `NameMatching` row, the people and the faces, leaves out every face with a No and writes a `NameAcceptance` per face |
| `NoRead`, `NoWrite`, `Restore` | `reject_name`, `restore_name`: the `NameRejection` row and nothing else |
| `ByHand`, `Undo` | `relabel_faces`, `restore_labels` (`api/faces/labels.py`) |
| `NotThisPerson` | the user's own "not this person": `rejected_persons` |
| `MergeOwn`, `DeleteOwn` | the recipient merges or deletes own people: `move_shared_name` (`api/faces/accepted_names.py`), `move_rejections` (`api/faces/merge.py`), the cascade |
| `Accepted`, `Barred` | `still_named`, `refused_by_name` (`api/faces/accepted_names.py`), worked out when read |
| `CouldSuggest` | the next training (`rejected_people_of` in `api/faces/classify.py`) |

| Config | Changed | Kind | Expected |
|---|---|---|---|
| NameYesNo | | current code | ok |
| NameYesNoBrokenCountsUndone | `OnlyStillNamed`: an acceptance counts after its Undo | mutation (the code before the fix) | UndoLeavesNoTrace |
| NameYesNoBrokenRestoreTakesOwn | `RestoreKeepsOwn` | mutation (the code before the fix) | OwnRefusalStays |
| NameYesNoBrokenMergeForgetsYes | `MergeCarries` | mutation | NoSurvivesYes |
| NameYesNoBrokenNamesTwin | `TwinsAsked`: no look at the No of the same face in a burst | mutation (the code before the fix) | NobodyNamedAgainstNo |
| NameYesNoBrokenReadsNoEarly | `AsksUnderLock` | mutation | NobodyNamedAgainstNo |

Left out: a face of an undone Yes that is named by hand with that same person counts as a Yes again.

## NameCard

Promise: answering one face of a suggested name never removes the question for the others. A person the recipient named
by hand, without a Yes, still hides the name.

Three faces on one card, two of the recipient's own people. `OnlyByHand` is whoever looks like the name and has no
face from a Yes.

| Action | Backend |
|---|---|
| `RunPeople`, `RunStore` | `_names` and `_store` of `match_shared_names` (`apps/backend/api/faces/name_matching.py`): the pairs of `NameAcceptance`, then the recipient's people, then `_known` |
| `Yes`, `No` | `accept_name`, `reject_name` (`api/faces/name_answers.py`). The first Yes to a person asks for matching, which stops the run under way |
| `MergeOwn`, `DeleteOwn` | `merge_people` (`api/faces/merge.py`), which asks for matching of the user's own names too; the delete asks for nothing |
| `ByHand`, `Undo` | `relabel_faces`, `restore_labels` (`api/faces/labels.py`) |

| Config | Changed | Kind | Expected |
|---|---|---|---|
| NameCard | | current code | ok |
| NameCardBrokenYesHides | `SparesAccepted` | mutation (the code before the fix) | TheOthersStay |
| NameCardBrokenReadsYesLast | `ReadsYesFirst` | mutation (found by the model) | TheOthersStay |
| NameCardBrokenYesStopsNothing | `YesStops` | mutation (found by the model) | TheOthersStay |
| NameCardBrokenMergeStopsNothing | `MergeStops` | mutation (found by the model) | TheOthersStay |

Left out: the recipient's own suggestions. A face goes to them while training is confident enough (`own_name_q`), decided
when the page is read, so it is always in one of the two places; `test_name_card_stays.py` counts them. Also a face of an undone
Yes that is named by hand with that person during a run: the next Yes to that person is then not the first, does not stop
the run, and the name can be away until the next one.

## NameLocks

Promise: the transactions that change, match or answer shared names never wait for each other in a circle. PostgreSQL; on
SQLite they run one after the other.

Each writer is the list of row locks it takes, in order; any four run at once. The order is: accounts, the recipient's
`NameMatching` row, the recipient's photos, people, faces, suggestions and answers, then the rows that put a person in a group and a
group in a share. The writers and their code are in the header of `NameLocks.tla`.

| Config | Changed | Kind | Expected |
|---|---|---|---|
| NameLocks | | current code | ok |
| NameLocksBrokenAsksLast | `AsksFirst`: a share or a group changes before its recipient's row is taken | mutation (found by the model) | NobodyIsStuck |
| NameLocksBrokenDeletionAsksLast | `DeletionAsksFirst`: the cascade reaches the row last | mutation (found by the model) | NobodyIsStuck |
| NameLocksBrokenNoPhoto | `StoreLocksPhoto`: a page of suggestions is stored without its photos | mutation (found by the model) | NobodyIsStuck |
| NameLocksBrokenAnswersAskLast | `AnswersAskFirst`: a Yes takes the recipient's row last | mutation | NobodyIsStuck |

Left out: the rows of one kind count as one lock. Two transactions that both delete or move many suggestions (an owner's
merge and the removal of many photos of the recipient) go through them in the order of the table, and PostgreSQL may have
to end one of them; the same holds for the `rejected_persons` rows of a merge.

## PhoneNameAnswers

Promise: on the phone, a Yes to a shared name puts faces on the user's own person of that name only after the user
said it is the same person, and the phone never asks "You already have someone called Gerda" about the person a
Yes on this card made itself.

| Action | Phone (`apps/mobile/src/features/faces/`) |
|---|---|
| `ClickYes(F)`, `ClickNo(F)`, `ClickRename(F)` | `accept`, `reject`, `rename` of `useSharedNameAnswers.ts`, from the card, a face or the selection |
| `SamePerson`, `SomeoneElse` | the buttons of the `askWho` alert |
| `NameNew`, `PickOwn` | `named` from `AssignNameSheet`: a new name, or one of the user's people from its list |
| `Send(i)` | `send`: `acceptTarget` reads the person an earlier Yes of the card went to (`chosenPerson`, `leftoverPerson`) |
| `Serve(i)` | `POST /api/faces/name-suggestions/{id}/accept/` or `.../reject/`; `name_taken` when the name has a person with faces |
| `Answer(i)` | the reply: `remembered` and the Undo bar, or the alert again with the person from the 409 |
| `Fail(i)` | the request fails or its reply is lost |
| `Undo` | `undo`: `restoreFaceLabels` or `restoreNameSuggestion`, and `undoneIn` keeps the person a Yes made as left over |
| `Refresh` | the card list is read again (`useSharedNameCards`) and `existing_person` changes |

Constants: `Guard` (one answer at a time: `run` returns while `inFlight` is set), `KnowLeftover` (an undone Yes that
made a person keeps it), `ReadAtSend` (the person is read when the request starts). Bounds: three faces, two
requests, one name the user may type.

| Config | Guard | KnowLeftover | Kind | Expected |
|---|---|---|---|---|
| PhoneNameAnswers | TRUE | TRUE | current code | ok |
| PhoneNameAnswersBrokenNoGuard | FALSE | TRUE | mutation | AsksOnlyAboutOthers |
| PhoneNameAnswersBrokenNoLeftover | TRUE | FALSE | mutation | AsksOnlyAboutOthers |

Left out: the server's side of an answer (NameYesNo, NameCard), and the request of an Undo, which runs under the same
guard as the answers.

## DeletedOwnerLinks

Promise: no public link of a deleted account's photos and albums is left on.

| Action | Backend |
|---|---|
| `Prepare`, `HandOver`, `After`, `Commit` | the delete of the account, one transaction: `prepare_user_deletion` (`pre_delete`), Django's collector, `turn_off_public_links` (`post_delete`, `apps/backend/api/accounts/deletion.py`) |
| `Check`, `TurnOn` | `SetPhotoShare.post` (`api/views/public_photos.py`) and `SetUserAlbumPublic.post` (`api/views/public_albums.py`); one step with `Recheck` |
| `Kill` | the delete's process dies, and it rolls back |

| Config | Mode | Recheck | Kind | Expected |
|---|---|---|---|---|
| DeletedOwnerLinks | post | TRUE | current code | ok |
| DeletedOwnerLinksBrokenBefore | pre | TRUE | mutation (the code before this fix) | NoLinkWithoutAnOwner |
| DeletedOwnerLinksBrokenNoRecheck | post | FALSE | mutation | NoLinkWithoutAnOwner |

## DeletedAccountWrites

Promise: a request of an account that is being deleted gets a 4xx, never a 500, and the delete of the account works the
first time. PostgreSQL; on SQLite the transactions run one after the other.

| Process | Backend |
|---|---|
| `deleter` | `DeleteUserViewSet.perform_destroy` (`api/views/user.py`) -> `delete_account` (`api/accounts/deletion.py`): the accounts of `_lock_accounts` (`LockBeforeCollect`), Django's collector, `prepare_user_deletion`, the delete of the account row, the commit with the deferred foreign keys; the view runs a failed delete once more |
| `writer` | a request that adds a row the account owns: `CreateManualStackView` (`api/views/stacks.py`), `person_named` (`api/faces/people.py`) and `AddFaceView` (`api/views/faces.py`), `create_all_clusters` (`api/faces/classify.py`); with `WriterLocks` it takes `lock_account` (`api/accounts/user_locks.py`) first and answers 401 when the account is gone |

| Config | WriterLocks | LockBeforeCollect | Kind | Expected |
|---|---|---|---|---|
| DeletedAccountWrites | TRUE | TRUE | current code | ok |
| DeletedAccountWritesBefore | FALSE | FALSE | mutation (the code before this fix) | NoServerError |
| DeletedAccountWritesBrokenNoWriterLock | FALSE | TRUE | mutation | NoServerError |
| DeletedAccountWritesBrokenCollectFirst | TRUE | FALSE | mutation | DeletedTheFirstTime |

Left out: writers that do not lock the account (a scan, an upload). Their row can still make the delete fail on the
foreign key, and the view runs it once more. The lock order of the new account locks is AccountLocks (`cluster`).

## DeletedLibraries

Promise: an account can always be deleted, whatever accounts were deleted before it (`NoDeletionIsRefused`), its
faces stay (`EveryFaceHasItsCluster`), and its photos go on showing the file they were shared with
(`ThePhotosShowWhatWasShared`). Two accounts, each with a photo that shows the same file, holds another picture of the same
name as a variant and, when its faces were scanned, has an unknown cluster with a face; `deleted` may already have an
unknown cluster. A face scan reads the photo of one of them meanwhile.

| Action | Backend |
|---|---|
| `Lock` | the photos of the account are locked (`_lock_library` in `apps/backend/api/accounts/deletion.py`); two deletions run one after the other, both lock `deleted` |
| `Prepare(x)` | `_hand_over_unknown_cluster`, then `_share_main_files`, for each account deleted |
| `Commit` | Django's collector writes the owners; a broken unique constraint rolls everything back, and `DeleteUserViewSet` runs it once more |
| `Load`, `Find`, `Save` | `extract_faces` (`api/faces/photo_faces.py`): the photo, `get_unknown_cluster`, the face under the photo's row lock; from the start when the cluster or the owner is gone |

Constants: `Together` (both accounts in one transaction: "Delete selected" in the Django admin), `Steps` (what the
preparation does; a mutation leaves one out), `Second` (what happens to the second photo of a file: `mark` is
`Photo.shares_main_file`).

| Config | Together | Left out of `Steps` | Second | Kind | Expected |
|---|---|---|---|---|---|
| DeletedLibraries | FALSE | | mark | current code | ok |
| DeletedLibrariesTogether | TRUE | | mark | current code | ok |
| DeletedLibrariesBrokenCluster | FALSE | cluster: it is handed over as it is | mark | mutation (the code before this fix) | NoDeletionIsRefused |
| DeletedLibrariesBrokenFile | FALSE | | keep: both photos have it, neither is marked | mutation (the code before this fix) | NoDeletionIsRefused |
| DeletedLibrariesBrokenGivenUp | FALSE | | give up: the second photo has no main file, its first variant is served | mutation | ThePhotosShowWhatWasShared |
| DeletedLibrariesBrokenTogether | TRUE | together: only the photos of `deleted` are looked at | mark | mutation | NoDeletionIsRefused |
| DeletedLibrariesBrokenFaces | FALSE | faces: the cluster is deleted with its faces still in it | mark | mutation | EveryFaceHasItsCluster |

Left out: the albums, tags and the import of uploads, which have rules of their own for the second row.

## Covered by other areas

| What | Where |
|---|---|
| A photo shared, unshared, hidden, trashed or deleted: its tombstones on the recipient's phone | organize/ShareTombstone |
| Scan directories against each other, and a scan whose scan directory, library folders or left-out folders change while it runs | auth/DirOverlap, auth/ScanDirChange |
| The photos outside a library after its folders changed | trash/OutsideLibrary |
| The File row: two scans creating a photo of it, its claim, its removal with the last photo, a replaced file | scanning/GroupRace, scanning/GroupLockOrder, metadata/FileClaim, trash/RemoveGroups, derived/RekeyHolders |
| A contributor's photos against a change of role | faces/AlbumMembers |

## Needs no model

- **A shared photo that is hidden, trashed or removed, a share that ends**: every read asks for the photo and the
  share as they are (`Photo.visible`, `visible_to`, `received_library_shares`); nothing about it is stored on the
  share. `VisiblePhotoManager.get_queryset` builds its `PhotoQuerySet` directly and filters it with
  `visible_photo_q`, the same query as before.
- **A library share while the owner's library is scanned**: a scan writes photos and never a share, and the recipient
  sees what is there. `api/sharing/{gallery,grants,library_photos,library_search,indirect}.py` only read.
- **The expiry of a link**: each request compares it with the clock (`active_q`, `is_active`); no job ends a link.
  Links have no password.
- **Media of a public link in a browser's cache**: a link's media is `private, no-cache` and asks the server each
  time; a thumbnail with a version is kept by the browser that was allowed to see it. The versions themselves are
  derived's and caches' models.
- **Nextcloud settings changed during a scan**: one run takes the server, the account, the directory and the folder it
  flags missing files in from the user row its task loaded. A cancel is NextcloudChange's `Stop`.
- **The review of a shared person's photos** (`review` in `api/faces/person_shares.py`): each decision is one `update_or_create` on a
  unique row, the last one counts, and only photos labelled with the person are shown whatever was decided.

## Nextcloud downloads

Not a model: the Nextcloud scan downloads below `DATA_ROOT/nextcloud_media`, which no library walk enters
(`_discover_scan_paths` leaves it out, or the other users' folders in it for a root stored there before; the walk
compares symbolic link targets too), and no scan directory, upload folder or library folder may lie in it
(`reject_overlap_with_another_user`). A path rule, not an order of steps.
