# organize

TLA+ models of organizing a library: Event covers and titles, the change forms of the Django admin, place membership, comment threads on album photos, tag edits and tag photo counts, the keyword write-back of tag edits, moving and renaming a photo's files, and manual stacks.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 002f132c5, with the fix of this folder's albums PR applied; StackChanges and StackLocks at 05d4bca5f (#3281); AdminForm at 4a5aa07, with the read-only admin of #3283 applied.

## AutoAlbumCover

Promise: once nothing runs, an Event's cover is the owner's last pick, and its title is the one the last title run made.

| Action | Backend |
|---|---|
| `Load` | `apps/backend/api/albums/auto_albums.py` `regenerate_event_titles`: every Event, read once at the start of the job (`generate_event_albums` has the same shape through `_event_album` and `_update_event_album`) |
| `Save1` | `apps/backend/api/models/album_auto.py` `_generate_title`: now `save(update_fields=["title_parts", "title"])`; up to a1779aa48 a full save |
| `Save2` | up to a1779aa48 the job's second full `au.save()`; now gone (the Event run saves only `timestamp`, `gps_lat` and `gps_lon`, when they changed) |
| `ULoad`, `USave` | `PATCH /api/albums/auto/{id}/`: `get_object()`, then `AlbumAutoEditSerializer.update`, now `save(update_fields=["cover_photo"])`; up to a1779aa48 a full save |

Constants: `Picks`; switches `Fixed`, `HalfFixed` (mutation: only the second save narrowed).

| Config | Fixed | HalfFixed | Picks | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|
| AutoAlbumCover | TRUE | FALSE | 1 | PickKept | current code | ok |
| AutoAlbumCoverTitle | TRUE | FALSE | 1 | TitleKept | current code | ok |
| AutoAlbumCoverFixed | TRUE | FALSE | 2 | PickKept, TitleKept | current code, two picks | ok |
| AutoAlbumCoverFullSaves | FALSE | FALSE | 1 | PickKept, TitleKept | mutation: the code up to a1779aa48 | PickKept |
| AutoAlbumCoverFixedBrokenHalf | TRUE | TRUE | 1 | PickKept, TitleKept | mutation | PickKept |

Not modelled: an Event deleted while a job holds it. Its narrowed save then fails instead of inserting the row again; the title job skips that Event (`_unless_deleted`) and the Event job runs that group once more (`_with_one_retry`), so the job goes on (`EventDeletedDuringGenerationTest`).

Also not modelled: `with_event_photos` in `apps/backend/api/serializers/album_auto.py`. It only reads: the photos an Event's page shows, with their thumbnails and files (for the RAW badge), and writes nothing these models cover.

## PlaceMembership

Promise: once nothing runs, the photo is linked to the place exactly when its position is inside the circle, and no refresh failed.

| Action | Backend |
|---|---|
| position change | `apps/backend/api/metadata/edits.py` `_move_photos` / `_clear_location`, the scan's `_read_metadata`: commit the position, then `refresh_photo_places` |
| place change | `apps/backend/api/views/user_places.py`: commit the circle, then `refresh_user_places(owner)` |
| `Lock` | `apps/backend/api/places/membership.py` `refresh_user_places`: one `transaction.atomic()` block, `_lock_owner` (`select_for_update(no_key=True)` on the owner's `User` row; SQLite's IMMEDIATE transaction serializes the same) |
| `Places`, `Pos`, `Links`, `Write` | inside it: `_smallest_first`, the positions, `_sync_links` (the through rows, then delete the stale and `bulk_create` the missing links) |

Constants: `MaxMoves`, `MaxResizes`; switches `Locked`, `PlacesOutside` (mutation: places read before the lock).

| Config | Locked | PlacesOutside | Moves | Resizes | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|---|
| PlaceMembership | TRUE | FALSE | 1 | 1 | MembershipMatches | current code | ok |
| PlaceMembershipDuplicateLink | TRUE | FALSE | 1 | 1 | NoFailedRefresh | current code | ok |
| PlaceMembershipFixed | TRUE | FALSE | 2 | 2 | both | current code | ok |
| PlaceMembershipUnlocked | FALSE | FALSE | 1 | 1 | MembershipMatches | mutation: the code up to a1779aa48 | MembershipMatches |
| PlaceMembershipUnlockedDuplicateLink | FALSE | FALSE | 1 | 1 | NoFailedRefresh | mutation: the code up to a1779aa48 | NoFailedRefresh |
| PlaceMembershipFixedBrokenPlacesOutside | TRUE | TRUE | 1 | 1 | both | mutation | MembershipMatches |

## CommentThread

Promise: once nothing runs, no comment exists for a photo the album does not hold.

| Action | Backend |
|---|---|
| `CCheck` | `apps/backend/api/albums/comments.py` `thread_of` (before the lock, can only refuse) and `_hold_thread` (after it): the vouched `AlbumUserPhoto` link, 404 without it |
| `CLock` | `_hold_thread` -> `apps/backend/api/albums/members.py` `lock_album`: `select_for_update` on the album row, inside `add_comment`'s and `set_liked`'s `transaction.atomic()` |
| `CCreate` | `AlbumComment.objects.create` (or the `AlbumLike`) |
| `RLock`, `RUnlink`, `RDrop` | `members.take_out` (from `remove_photos`, `take_out_contributions` and the edit serializer's `removedPhotos`): one `atomic()` block, `lock_album`, `album.photos.remove`, `drop_threads` |

Switches `Locked`, `CheckOutside` (mutation: the link checked only before the lock).

| Config | Locked | CheckOutside | Kind | Expected |
|---|---|---|---|---|
| CommentThread | TRUE | FALSE | current code | ok |
| CommentThreadFixed | TRUE | FALSE | current code | ok |
| CommentThreadUnlocked | FALSE | FALSE | mutation: the code up to a1779aa48 | NoOrphanThread |
| CommentThreadFixedBrokenCheckOutside | TRUE | TRUE | mutation | NoOrphanThread |

The album lock also makes a double-tapped like one like: the second `set_liked` waits for the first and finds its like (`api/tests/albums/test_album_like_postgres.py`, two connections on PostgreSQL).

## KeywordWriteBack

Confirmed against the code at d681256e1. Promise: once the user stops editing and every keyword job and rescan is done, the file's keywords are the photo's tags (`FileFollowsTags`), and the tags are what the user left (`TagsAsUserLeft`): a rescan never brings back a removed tag. A keyword another app wrote is a tag already or still new to the next rescan (`ExternalNotHidden`).

| Action | Backend |
|---|---|
| `UserEdit` | a tag edit commits, then `apps/backend/api/metadata/jobs.py` `queue_keyword_write` queues `write_photo_keywords` |
| `Mark` | `apps/backend/api/metadata/photo_writer.py` `write_keywords` -> `apps/backend/api/metadata/keyword_pending.py` `mark_keywords_unwritten`: in one locked transaction the names join `Photo.unwritten_keywords` and `keyword_edits` goes up by one |
| `Lock` | `write_unwritten_keywords` -> `apps/backend/api/metadata/file_claim.py` `claim_file`: the photo's one file claim (`Photo.file_writer`/`file_writer_until`, one conditional UPDATE), which every write to the photo's file takes (`metadata/FileClaim`); a write that finds it taken queues `retry_keyword_writes` for the claim's end under the key `keywords:<photo id>:<claim end>`, which is waiting here |
| `Pend`, `ReadDb` | `unwritten_keywords_of` (the pending names and `keyword_edits`), then `_split_by_tags` |
| `ReadFile`, `WriteFile` | `_keyword_tags` and `_write_edit`: ExifTool reads and writes the target anew |
| `Remember` | `_remember_file_keywords` -> `_record_written_keywords`: the file is read back and, in one transaction fenced by the claim token, `PhotoMetadata.keywords` changes only for the names written (`WrittenOnly`) |
| `Record` | `record_keyword_write`: `UPDATE ... SET unwritten_keywords = NULL WHERE keyword_edits = <read> AND file_writer = <token>`; when an edit came meanwhile the holder writes again (at most `KEYWORD_WRITE_TRIES`, then a retry is queued) |
| `ScanClaim`, `ScanRead`, `LeaseEnd`, `ScanApply` | `apps/backend/api/metadata/photo_reader.py` `extract_exif_data`: for an owner who writes to files, the same claim with the short `FILE_READ_LEASE`, renewed before the apply (`RenewBeforeApply`); without it the rescan imports no keyword and leaves `PhotoMetadata.keywords` alone. An owner who does not write to files takes no claim: no writer writes their files |

Constants: `Scenario` (`add_remove`, `add_add`, `mixed`), `MaxRescans`; switches `PhotoLock` (the claim), `LockAfterDb` (mutation: the claim after `Pend` and `ReadDb`), `ShortLease` (the rescan's lease may end between its read and its apply), `RenewBeforeApply`, `WrittenOnly`, `External` (the file starts with a keyword another app wrote).

| Config | Scenario | PhotoLock | LockAfterDb | MaxRescans | Other | Kind | Expected |
|---|---|---|---|---|---|---|---|
| KeywordWriteBack | add_remove | TRUE | FALSE | 1 | | current code | ok |
| KeywordWriteBackLostWrite | add_add | TRUE | FALSE | 0 | | current code | ok |
| KeywordWriteBackRescan | add_remove | TRUE | FALSE | 1 | `TagsAsUserLeft` only | current code | ok |
| KeywordWriteBackFixed | mixed | TRUE | FALSE | 2 | | current code, three edits | ok |
| KeywordWriteBackRescanLease | add_remove | TRUE | FALSE | 2 | | current code, two rescans with short leases | ok |
| KeywordWriteBackExternal | add_remove | TRUE | FALSE | 2 | `External`, `ExternalNotHidden` | current code | ok |
| KeywordWriteBackUnclaimed | add_remove | FALSE | FALSE | 1 | | mutation: the code up to a1779aa48 | FileFollowsTags |
| KeywordWriteBackUnclaimedLostWrite | add_add | FALSE | FALSE | 0 | | mutation: the code up to a1779aa48 | FileFollowsTags |
| KeywordWriteBackFixedBrokenLockAfterDb | add_remove | TRUE | TRUE | 1 | | mutation | FileFollowsTags |
| KeywordWriteBackRescanUnrenewed | add_remove | TRUE | FALSE | 2 | `RenewBeforeApply = FALSE`, `TagsAsUserLeft` only | mutation | TagsAsUserLeft |
| KeywordWriteBackExternalFullReadBack | add_remove | TRUE | FALSE | 2 | `External`, `WrittenOnly = FALSE`, `ExternalNotHidden` only | mutation: the read-back up to this PR | ExternalNotHidden |

Every config sets `ShortLease = TRUE`; `RenewBeforeApply` and `WrittenOnly` are TRUE and `External` FALSE unless the table says otherwise.

Not modelled: a writer's own lease end (its lease is ExifTool's write timeout for the target plus two minutes and is renewed before each write; `metadata/RatingWriteBack` models a stalled holder), the failure counter and the hourly sweep (`metadata/FileClaim`).

## TagMerge

Confirmed against the code of the tag locks PR. Promise: a merge loses no photo's tag. Once nothing runs, every photo a request linked to a tag (answered 200) is still linked to a tag that exists (`NoTagLost`); a tag's stored `photo_count` is its number of photos (`CountMatches`); a tag a merge or a delete removed stays removed (`DeletedStaysGone`); and every photo a delete takes the tag from gets the keyword write-back (`DeleteWritesEveryPhoto`).

| Action | Backend |
|---|---|
| `MGet` | `apps/backend/api/views/tags.py` `TagViewSet.merge`: `get_object()` for the target, the source by pk |
| `MRead`, `MAdd`, `MDelete` | up to a1779aa48: `source.photos.all()`, `tag.photos.add(...)`, `source.delete()`, three autocommitted steps |
| `FMerge` | now: one `transaction.atomic()` block, `lock_account` (the owner's row, for `TagTree`), `_lock_tags` locks both tags and the source's children in pk order (404 if one is gone), then both names and the source's photos are read, the photos added to the target and the source is deleted; the keyword write-back gets the names read under the lock |
| `FRead` | the mutation: the source's photos read before the lock |
| `AGet`, `AAdd` | `TagViewSet.add_photos`: `get_object()`, then in `atomic()` `_lock_tags` (404 if the tag is gone) and the links; the `m2m_changed` receiver recounts `photo_count` under the tag's lock |
| `RGet`, `RSave` | up to this PR, `TagViewSet.perform_update`: `get_object()`, then the serializer's full save of every column, an INSERT when a merge deleted the row meanwhile |
| `RLocked` | now: one `atomic()` block, `_lock_tags` (404 if the tag is gone), `save(update_fields=[...])` of the fields the request changed |
| `DRead`, `DDelete` | up to this PR, `TagViewSet.perform_destroy`: the photo ids for the keyword write-back, then the delete |
| `DLocked` | now: one `atomic()` block, `lock_account`, `_lock_tags` (with the tag's children), the photo ids, the children moved up (`TagTree`), the delete |

Constants: switches `Crossing` (two merges of the same tags into each other), `Adding` (an add to the source), `Fixed`, `ReadOutside`, `Renaming` (a rename of the source), `Destroying` (a delete of the source), `EditLocked` (the rename and delete of the code).

| Config | Crossing | Adding | Fixed | ReadOutside | Renaming | Destroying | EditLocked | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|
| TagMerge | FALSE | TRUE | TRUE | FALSE | FALSE | FALSE | TRUE | current code | ok |
| TagMergeCrossing | TRUE | FALSE | TRUE | FALSE | FALSE | FALSE | TRUE | current code | ok |
| TagMergeFixed | TRUE | TRUE | TRUE | FALSE | FALSE | FALSE | TRUE | current code, both races | ok |
| TagMergeRename | TRUE | TRUE | TRUE | FALSE | TRUE | FALSE | TRUE | current code, a rename during merges and an add | ok |
| TagMergeDestroy | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | TRUE | current code, a delete during merges and an add (`NoTagLost` is not checked: a delete takes tags on purpose) | ok |
| TagMergeUnlocked | TRUE | TRUE | FALSE | FALSE | FALSE | FALSE | TRUE | mutation: the code up to a1779aa48 | NoTagLost |
| TagMergeFixedBrokenReadOutside | TRUE | TRUE | TRUE | TRUE | FALSE | FALSE | TRUE | mutation | NoTagLost |
| TagMergeRenameStaleCount | FALSE | TRUE | TRUE | FALSE | TRUE | FALSE | FALSE | mutation: the rename up to this PR | CountMatches |
| TagMergeRenameRecreates | FALSE | FALSE | TRUE | FALSE | TRUE | FALSE | FALSE | mutation: the rename up to this PR | DeletedStaysGone |
| TagMergeDestroyUnlocked | FALSE | TRUE | TRUE | FALSE | FALSE | TRUE | FALSE | mutation: the delete up to this PR | DeleteWritesEveryPhoto |

## TagTree

Confirmed against the code of the nested tags PR. Promise: no tag is inside itself however deep (`NoCycle`), a tag's parent exists (`NoOrphan`) and belongs to the tag's owner (`SameOwner`), and no delete fails on `RESTRICT` (`NoRestrictedDelete`), while moves, deletes, merges, scans and the deletion of the account run at once.

| Action | Backend |
|---|---|
| `MGet` | `apps/backend/api/views/tags.py` `PATCH /api/tags/{id}/ {parent}`: `get_object()` and `OwnedTagField` (the parent among the owner's tags), no lock |
| `MLocked` | `perform_update`: one `atomic()` block, `apps/backend/api/views/tag_edits.py` `check_parent` (`lock_account`: the owner's `User` row; then `TagTree.of`, the parent's existence and the cycle check), `_lock_tags`, `save(update_fields=["parent"])` |
| `MCheck`, `MWrite` | the mutation: the check and the write as two steps without the owner's lock |
| `DGet`, `DLocked` | `perform_destroy`: `get_object()`, then `lock_account`, the children read under it, `_lock_tags` of the tag and its children, `children.update(parent=<the tag's parent>)`, `delete()` |
| `XGet`, `XLocked` | `merge`: `get_object()` and the source, then `lock_account`, `TagTree.of`, `_lock_tags`, `apps/backend/api/models/tag_tree.py` `take_children` (a target inside the source first takes the source's parent, then every tag inside the source moves into the target), the source's photos, `delete()` |
| `IGet`, `ICommit` | `apps/backend/api/models/tag.py` `nest_tags_from_paths` from `PhotoMetadata.apply_file_values`: for a `HierarchicalSubject` path whose leaf the scan imports, `_create_missing_tail` reads the last name that already is a tag and `get_or_create`s only the names after it, chained under it; no owner lock; a created tag gets the parent in its INSERT, the foreign key is checked at commit, so a parent deleted meanwhile fails that path (`IntegrityError` is caught, the keyword is still linked flat); an existing tag is left where it is |
| `HLock`, `HMove`, `HDelete` | `apps/backend/api/accounts/deletion.py` `_hand_over_unique_rows` when the owner is deleted, one transaction holding the owner's `User` row (`FOR NO KEY UPDATE`; the owner's locked requests wait for it and fail after it): `HLock` reads the tags whose name the `deleted` account holds and locks both rows of each pair (`_lock_tags`, `FOR UPDATE`); `HMove` merges the photos and moves the tag's tags inside into the held tag (`source.children.update(parent=target)`); `HDelete` deletes it (Django's `RESTRICT` check reads its tags inside) and gives every tag of the owner to `deleted`. A scan's INSERT of a tag inside the locked tag checks its foreign key with `FOR KEY SHARE`, which waits for the lock, so it cannot land between the move and the delete; it fails after the handover, as for a deleted parent. Others see the handover's writes only when it ends, so `SameOwner` is checked outside it |

Every write of `Tag.parent` except the import's INSERT holds the owner's lock, so each locked request is one step. A create with a parent (`perform_create` -> `check_parent`) is an INSERT under the owner's lock: it cannot form a cycle and is not a separate action. `Tag.parent` is `on_delete=RESTRICT`: a delete that has not moved the tags inside fails instead of taking them with it (`restricted`, checked by `NoRestrictedDelete`).

Constants: switches `OwnerLock`, `Reparent`, `Lift`, `OwnerCheck`, `HandoverMoves`, `HandoverLock`, `ReparentExisting` (the `TagTree` row is the code). Tags `a`, `b`, `c` (inside `a`), `f` of another owner and `d` of the `deleted` account, with the name of `a`; the deletion of the account of `a`, `b` and `c`; moves `a` into `b`, `b` into `a` and `c` into `f`; a delete of `b`; a merge of `a` into `c`; imports of the paths `b|n` and `a|n` (a new tag) and `c|a` (an existing one).

| Config | OwnerLock | Reparent | Lift | OwnerCheck | HandoverMoves | HandoverLock | ReparentExisting | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|---|
| TagTree | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | all | current code | ok |
| TagTreeUnlocked | FALSE | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | NoCycle | mutation | NoCycle |
| TagTreeKeepChildren | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | FALSE | NoRestrictedDelete | mutation | NoRestrictedDelete |
| TagTreeMergeNoLift | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | FALSE | NoCycle | mutation | NoCycle |
| TagTreeAnyOwner | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | FALSE | SameOwner | mutation | SameOwner |
| TagTreeHandoverKeepsChildren | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | FALSE | NoRestrictedDelete | mutation: the handover up to this PR | NoRestrictedDelete |
| TagTreeImportReparents | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | NoCycle | mutation | NoCycle |
| TagTreeHandoverUnlocked | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | FALSE | NoRestrictedDelete | mutation: the handover before round 2 (no tag lock) | NoRestrictedDelete |

Not modelled: the photo links (`TagMerge`, `TagCount`) and `remove` with `include_descendants`, which reads the subtree under the owner's lock and changes no parent.

## TagCount

Promise: a tag's stored `photo_count` is the number of its photos once nothing runs.

| Action | Backend |
|---|---|
| `Insert` | `tag.photos.add(p)`: the through row, in Django's `atomic(savepoint=False)` |
| `TakeLock` | `apps/backend/api/models/tag.py` `update_tag_photo_count`: `Tag.objects.select_for_update()` on the tags, in pk order |
| `Count`, `Save` | the receiver counts the visible photos and saves `photo_count` |
| `Commit` | the add's transaction commits |

PostgreSQL runs READ COMMITTED: a count sees the committed links plus its own. On SQLite the IMMEDIATE transaction serializes two adds.

| Config | Adders | Db | Lock | Kind | Expected |
|---|---|---|---|---|---|
| TagCountPg | 2 | pg | before_count | current code | ok |
| TagCountSqlite | 2 | sqlite | before_count | current code | ok |
| TagCountFixedPg | 3 | pg | before_count | current code, three adds | ok |
| TagCountPgUnlocked | 2 | pg | none | mutation: the code up to a1779aa48 | CountMatches |
| TagCountFixedPgBrokenLockAfterCount | 2 | pg | after_count | mutation | CountMatches |

`refresh_tag_photo_counts` (a trash, hide or delete of photos) takes the same row locks: `select_for_update` on its tags in pk order, then its one set-based UPDATE counts under them, so it cannot lock two tags in the opposite order to a merge or an add and deadlock with it. Its count is the same `Count` step as the receiver's, so it is not a separate action here.

## MovePathRace

Confirmed against the code of the moves PR (#3180) after its third review round, as are `MoveKill` and `MoveClaim`.

Promise: a move, a rename or an upload never destroys another photo's bytes, and once all are done every row points at its own bytes ("a file in the target folder is never overwritten").

Three writers for one user: `mv` moves photo A's `a/X.jpg` to `b/X.jpg`, `rn` renames photo B's `b/Y.jpg` to `b/X.jpg`, `up` is an upload completing into `b` with the name `X.jpg`.

| Action | Backend |
|---|---|
| `Check` | `apps/backend/api/photos/files.py` `_move_one_file`: `_on_disk_or_recorded(dest)` (`lexists`, a `File` row, a `FileCopy` row); planning (`is_taken`) also counts the destinations of pending moves as taken |
| `Move` | `files.py` `_move_one_file` -> `apps/backend/api/photos/no_replace.py` `move_without_replacing`: `no_replace.place` (`os.link`, or `open(dest, "xb")` + `os.replace` without hard links; a cross-device target gets a fsynced copy at a staging name placed the same way), then the source is unlinked; fails when `dest` exists. `upload_copies.publish` places through the same `place`. Up to a1779aa48 `shutil.move`, which replaces it |
| `Record` | `files.py` `_carry_out`: one `atomic()` block, `File.path = dest` (unique: an `IntegrityError` when another row holds `dest`) |
| `MoveBack` | `files.py` `_move_back`, through the same no-replace move |
| `UpCheck`, `UpCopy`, `UpImport` | the upload's free-name check, its copy into the library and `get_or_create_file`: since #3175 `apps/backend/api/photos/upload_copies.py` publishes a staged copy without replacing (`_place`) |
| `Kill` | a writer dies between two steps |

`Exclusive` models `_refused_types` (`apps/backend/api/jobs/queue.py`): a move and a rename refuse each other (the "Move Photos" and "Rename Photos" jobs and the in-request runs, all through `reserve_job` or `enqueue_job`).

Constants: `Writers`; switches `MoveNoReplace` (the move and rename disk step), `UploadNoReplace` (the upload's copy, #3175), `Exclusive`, `Crash`.

| Config | Writers | MoveNoReplace | UploadNoReplace | Exclusive | Crash | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|
| MovePathRace | mv, rn | TRUE | FALSE | TRUE | TRUE | current code | ok | |
| MovePathRaceUpload | mv, up | TRUE | TRUE | TRUE | FALSE | current code (#3175 merged) | ok | |
| MovePathRaceFixed | mv, rn, up | TRUE | TRUE | FALSE | TRUE | current code, all three writers | ok | |
| MovePathRaceReplacingMove | mv, rn | FALSE | FALSE | FALSE | FALSE | mutation: the code up to a1779aa48 | NoBytesLost | |
| MovePathRaceFixedBrokenExclusiveOnly | mv, rn, up | FALSE | FALSE | TRUE | FALSE | mutation | NoBytesLost | |

Every config checks `TypeOK`, `NoBytesLost` and `RowsAtTheirBytes`.

## MoveKill

Promise: all or nothing. A photo's files (main file, RAW or JPEG variant, Live Photo video, XMP sidecars) end in one folder under one name each, and every row points at its file, once no mover or sweep works and no pending-move row is left: after a kill between two file moves or between a link and its unlink, a mover that outlives its lease, a target taken by another file, a failed record, a rescan before the sweep, and two sweeps that take the row from each other. No step moves a file over another app's file (`ForeignKept`).

Two files, cr2 then jpg, move from S to T.

| Action | Backend |
|---|---|
| `Plan` | `apps/backend/api/photos/files.py` `_carry_out` -> `apps/backend/api/photos/pending_moves.py` `begin`: one committed `PendingMove` row (holder token, host, `held_until` 10 minutes ahead) and one `PendingMoveFile` per file (source, destination, staging name; the destination is unique) before the first file moves |
| `Link`, `Note`, `Replace` | `_move_on_disk`: `journal.renew()` (a conditional UPDATE on the token; lost -> stop without moving back), then `apps/backend/api/photos/no_replace.py` `move_without_replacing` places the file: `os.link`, `open(dest, "xb")` + `os.replace`, or for a cross-device target a fsynced copy at the staging name placed without replacing; fails when a foreign file holds the name or the source is gone. With `NoLinks` (no hard links) `Link` creates the empty placeholder, `Note` records its identity on the `PendingMoveFile` row (`Journal.noting`: path, device, inode, mtime; a lost token removes it and stops), and `Replace` renames the file over it; the lease does not pass between `Note` and `Replace` |
| `Unlink` | `move_without_replacing`: the `held` check again, then the source is unlinked; when the lease is lost the second name is removed and the mover stops. With `Split` a separate step, so a kill leaves the file under both names |
| `Record` | one `atomic()` block: `journal.end()` by token, then `record_new_paths` |
| `Back` | on a failure, `_move_back` moves the files back one by one, each after a renew; a lost lease stops it |
| `Kill` | the mover dies between two steps |
| `Expire` | the lease passes (a dead mover's always; a live mover's with `Expiry`) |
| `ForeignAppears`, `ForeignLeaves` | another app or an upload writes a file at a target name that is still free; with `ForeignGoes` it is deleted again |
| `EmptyForeignAppears` | with `EmptyForeign`, another app creates an empty file at a free target name (a user's empty file, `cp` before its first write) |
| `Scan` | a rescan follows each file to where it is; a file under both names keeps its row |
| `TakeOver` | one of `Sweeps`, `apps/backend/api/photos/move_sweep.py` `finish_pending_moves`: at every start for the rows of this host (`start_upgrade_tasks`, `at_start=True`) and hourly for rows whose lease passed; a conditional UPDATE to a new token. It registers as a "Move Photos" job of the owner (`reserve_job`), so no scan runs meanwhile, and waits while a scan runs |
| `Settle` | `file_state`: removes stray staging files while the file is at one of its names (a staging file is kept when it is the only copy); an empty file at either name is removed only when it is the placeholder whose identity the row recorded (`is_our_placeholder`); any other empty file blocks the name like a foreign file; a file under both names that is the same file (`samefile`, or the same bytes for a copy) loses its source name and counts as landed |
| `Decide`, `Forward`, `SweepBack` | roll forward only when no target is blocked; otherwise move the landed files back without replacing; each file after a renew, and a lost token stops the sweep |
| `SweepRecord` | one `atomic()` block: `journal.end()` by token and the rows follow (back to the sources after a rollback), as the sweep found them before the record (`snap`). When it fails, or a file can move neither way, the row stays, the job fails and the next run tries again |

A renew and the file step after it are one action: the 10-minute lease is assumed to outlast any pause between the two. With `SweepExpiry` a sweep's lease may pass between two of its steps, so a second sweep takes the row over while the first one still works. A sweep killed between steps is not modelled; the next sweep starts from `Settle`. With `UseHorizon` (only the two-sweep configs) the model stops after three take-overs while a row is left (`Horizon`); the hourly sweep would go on. Every one-sweep config keeps the deadlock check whole, so there a row that three sweeps cannot settle is a deadlock: that is how `MoveKillSweepGivesUp` fails.

Constants: `Version` (`"fixed"` the current code, `"v1"` the first version of this PR, `"none"` the code up to a1779aa48), switches `Split`, `Expiry`, `Foreign`, `ForeignGoes`, `SweepExpiry`, `NoLinks`, `EmptyForeign`, `UseHorizon`, the mutation switches `MoverRenews`, `ForwardRenews`, `RecordChecksToken` (FALSE is a mutation), `SweepReplaces`, `RemoveAnyEmpty` and `SweepGivesUp` (TRUE is a mutation), `RecordFails` (how many records fail) and `Sweeps` (one sweep, or two). Every config checks `TypeOK`, `FilesTogether`, `RowsAtFiles` and `ForeignKept`, with deadlock checking on: a state where nothing can happen is a settled one. Unless the table says otherwise a config has one sweep, `SweepExpiry`, `ForeignGoes`, `NoLinks`, `EmptyForeign` and `UseHorizon` FALSE and every mutation switch off; the two-sweep configs set `UseHorizon`.

| Config | Version | Split | Expiry | Foreign | RecordFails | MoverRenews | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| MoveKill | fixed | TRUE | TRUE | TRUE | 1 | TRUE | current code, one sweep, `ForeignGoes` | ok |
| MoveKillLeaseExpiry | fixed | FALSE | TRUE | FALSE | 0 | TRUE | current code | ok |
| MoveKillBlocked | fixed | FALSE | FALSE | TRUE | 0 | TRUE | current code | ok |
| MoveKillRecordFails | fixed | FALSE | FALSE | FALSE | 1 | TRUE | current code | ok |
| MoveKillSplit | fixed | TRUE | FALSE | FALSE | 0 | TRUE | current code | ok |
| MoveKillNoJournal | none | FALSE | FALSE | FALSE | 0 | TRUE | mutation: the code up to a1779aa48 | FilesTogether |
| MoveKillV1LeaseExpiry | v1 | FALSE | TRUE | FALSE | 0 | TRUE | mutation: the first version of this PR | FilesTogether |
| MoveKillV1Blocked | v1 | FALSE | FALSE | TRUE | 0 | TRUE | mutation: the first version of this PR | FilesTogether |
| MoveKillV1RecordFails | v1 | FALSE | FALSE | FALSE | 1 | TRUE | mutation: the first version of this PR | RowsAtFiles |
| MoveKillV1Split | v1 | TRUE | FALSE | FALSE | 0 | TRUE | mutation: the first version of this PR | FilesTogether |
| MoveKillFixedBrokenNoRenew | fixed | FALSE | TRUE | FALSE | 0 | FALSE | mutation | FilesTogether |
| MoveKillTwoSweeps | fixed | TRUE | TRUE | TRUE | 1 | TRUE | current code, two sweeps, `SweepExpiry`, `ForeignGoes` | ok |
| MoveKillSweepReplaces | fixed | FALSE | TRUE | TRUE | 0 | TRUE | mutation: `SweepReplaces` | ForeignKept |
| MoveKillForwardNoRenew | fixed | FALSE | TRUE | TRUE | 0 | TRUE | mutation: two sweeps, `SweepExpiry`, `ForeignGoes`, `ForwardRenews = FALSE` | FilesTogether |
| MoveKillRecordNoToken | fixed | FALSE | TRUE | TRUE | 0 | TRUE | mutation: two sweeps, `SweepExpiry`, `ForeignGoes`, `RecordChecksToken = FALSE` | FilesTogether |
| MoveKillPlaceholder | fixed | FALSE | TRUE | TRUE | 1 | TRUE | current code, `NoLinks`, `EmptyForeign` | ok |
| MoveKillRemoveAnyEmpty | fixed | FALSE | TRUE | FALSE | 0 | TRUE | mutation: `NoLinks`, `EmptyForeign`, `RemoveAnyEmpty` (this PR in round 4) | ForeignKept |
| MoveKillSweepGivesUp | fixed | FALSE | TRUE | FALSE | 0 | TRUE | mutation: `SweepGivesUp` | deadlock |

`Scan` is in every config, so a rescan before the sweep is covered by each.

The sweep's take-over also moves the photo's file claim from the old holder to the new one in the same transaction (`take_over_file`); a claim another writer holds makes the row wait for the next run. `MoveKill` does not model the claim; `MoveClaim` does.

## MoveClaim

Promise: a move or rename never loses a write to the photo's file, never pulls the file away from under a rescan read, and leaves no empty placeholder in the target folder (`EditKept`, `ReadFindsFile`, `NoPlaceholder`).

One photo, its file at S, moved to T, with an ExifTool writer and a scan's rescan read of the same photo.

| Action | Backend |
|---|---|
| `WLoad`, `RLoad` | the photo row is loaded with its main file's path (the request, the job's argument, the scan) |
| `WClaim` | `apps/backend/api/metadata/file_claim.py` `claim_file`: one conditional UPDATE on `Photo.file_writer`; a busy claim queues a retry for its end. With `FreshPath` it reloads `main_file` once it holds the claim |
| `WWrite` | ExifTool writes a new file and renames it over the path, then the claim is released; on a missing file the write fails and the edit is not written |
| `RClaim`, `RRead` | `apps/backend/api/metadata/photo_reader.py` `extract_exif_data`: the claim with `FILE_READ_LEASE` when it is free; when it is busy the read goes on without it and imports no keyword |
| `MClaim` | `apps/backend/api/photos/files.py` `_holding_file`: `claim_file` with the move's 10-minute lease and the `PendingMove` holder as token, before `files_to_move` lists the files; busy is `FileBusyError`, and the photo is queued again for the claim's end (`moves.requeue_busy_moves`, `renames.requeue_busy_renames`) or the request is a 409 `file_busy` |
| `MLink`, `MUnlink` | `apps/backend/api/photos/no_replace.py` `place` and `move_without_replacing`: `os.link` falls back to the placeholder only for errors that say the file system cannot link (`cannot_link`), never for a missing source |
| `MRecord` | the transaction that records the paths, deletes the pending move and releases the claim (`Journal.end`) |
| `VanishSource` | another app deletes the source before the mover links it |

Constants: switches `MoverClaims`, `FreshPath`, `Writer`, `Reader`, `Vanish`, `LinkOnlyOnRefusal`, `ScanExclusive` (a scan and a move or rename of the same owner refuse each other, `_refused_types`).

| Config | MoverClaims | FreshPath | Writer | Reader | Vanish | LinkOnlyOnRefusal | ScanExclusive | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|---|---|---|---|
| MoveClaim | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | all three | current code | ok |
| MoveClaimVanish | TRUE | TRUE | FALSE | FALSE | TRUE | TRUE | TRUE | all three | current code | ok |
| MoveClaimUnclaimed | FALSE | TRUE | TRUE | FALSE | FALSE | TRUE | TRUE | EditKept | mutation: this PR before round 3 | EditKept |
| MoveClaimStalePath | TRUE | FALSE | TRUE | FALSE | FALSE | TRUE | TRUE | EditKept | mutation: the path loaded before the claim | EditKept |
| MoveClaimVanishAnyError | TRUE | TRUE | FALSE | FALSE | TRUE | FALSE | TRUE | NoPlaceholder | mutation: this PR before round 3 | NoPlaceholder |
| MoveClaimScanNotExclusive | TRUE | TRUE | FALSE | TRUE | FALSE | TRUE | FALSE | ReadFindsFile | mutation: the claim without the scan exclusion | ReadFindsFile |

`MoveClaimScanNotExclusive` shows that the claim alone does not keep a rescan read off a move, because the read goes on without a busy claim: the scan and move exclusion does. A read outside a scan job (the import of a fresh upload) is not covered by that exclusion.

Not modelled: the pending-move journal and its sweep (`MoveKill`), the lease end of the claim, which the mover renews together with the journal, also every 16 MiB of a cross-device copy and of the sweep's byte comparison.

## UserAlbumCover

Promise: a user album's card shows as its cover only a photo the album shows (in the album, not hidden, trashed or
removed), to its owner, its members and the visitors of its public link.

| Action | Backend |
|---|---|
| `PickCover` | `AlbumUserEditSerializer.update` (`apps/backend/api/serializers/album_user.py`) stores `cover_photo`; with `Fixed` it refuses a photo the album does not show |
| `Hide`, `Trash`, `Restore`, `TakeOut`, `PutBack` | the owner changes the photo or the album; none of them clears `cover_photo` |
| `CardCover` | `AlbumUserListSerializer.get_cover_photo`; with `Fixed` the cover comes through the album's vouched links to its owner's photos (`cover_links` in `with_album_user_list_relations`), so a cover the album no longer shows falls back to its first shown photo |

| Config | Fixed | MembershipOnly | Kind | Expected |
|---|---|---|---|---|
| UserAlbumCover | TRUE | FALSE | current code | ok |
| UserAlbumCoverBrokenStoredCover | FALSE | FALSE | mutation (the code before this fix) | CardShowsOnlyWhatTheAlbumShows |
| UserAlbumCoverBrokenMembershipOnly | TRUE | TRUE | mutation | CardShowsOnlyWhatTheAlbumShows |

## ShareTombstone

Promise: once nothing runs, a photo is shared with a recipient exactly when no tombstone of it is logged for them, so
their synced device drops every un-shared photo and keeps every shared one.

| Action | Backend (`SetPhotosShared.post`, `apps/backend/api/views/photos.py`) |
|---|---|
| `SLock`, `ULock` | with `Locked`: `transaction.atomic()` and `select_for_update(no_key=True)` of the selected photos in pk order (SQLite: the IMMEDIATE transaction) |
| `SRead`, `SCreate`, `SClear` | `_share_photos_with`: the rows that exist, `bulk_create` of the missing ones, the recipient's tombstones of the newly shared photos deleted |
| `UDelete`, `UTomb` | `_unshare_photos_from`: the rows deleted, one tombstone per photo |

| Config | StartShared | Locked | ShareOnly | Kind | Expected |
|---|---|---|---|---|---|
| ShareTombstone | FALSE | TRUE | FALSE | current code | ok |
| ShareTombstoneShared | TRUE | TRUE | FALSE | current code | ok |
| ShareTombstoneBrokenUnlocked | FALSE | FALSE | FALSE | mutation (the code before this fix) | UnshareReachesDevice |
| ShareTombstoneBrokenUnlockedStale | FALSE | FALSE | FALSE | mutation (the code before this fix) | ShareReachesDevice |
| ShareTombstoneBrokenShareOnly | FALSE | TRUE | TRUE | mutation | UnshareReachesDevice |

## StackChanges

Promises: a photo that a request put into a manual stack, or that was in one, is only out of a stack when the user took it out, deleted the stack, or the stack had fewer than two photos (`NoPhotoDropped`); and when nothing is running, making and merging stacks have left each photo in one stack (`OneStackEach`).

| Action | Backend |
|---|---|
| `AddGet`, `AddPut` | `AddToStackView` in `apps/backend/api/views/stacks.py` |
| `RemGet`, `RemCount`, `RemDelete` | `RemoveFromStackView` |
| `MergeGet`, `MergeMove`, `MergeDelete` | `MergeStacksView` -> `PhotoStack.merge_with` in `apps/backend/api/models/photo_stack.py` |
| `DelGet`, `DelUnlink`, `DelDelete` | the DELETE of `PhotoStackDetailView` and of `PhotoStackDeleteView` -> `_delete_stack` |
| `NewGet`, `NewPut` | `CreateManualStackView` -> `PhotoStack.create_or_merge`: photos that are in several stacks bring their stacks together |

Every request is one transaction, and with `Lock = "members"` it first takes the rows of the photos it names and of all photos of its stacks, then those of the stacks, each in the order of their ids (`lock_stacks` in `apps/backend/api/models/stack_locks.py`). It then looks again: if a photo joined one of the stacks meanwhile, it frees everything (a savepoint) and starts over.

| Config | Lock | Invariants | Kind | Expected |
|---|---|---|---|---|
| StackChanges | "members" | both | current code | ok |
| StackChangesUnlocked | "none" | NoPhotoDropped | mutation (the code before 1.8.0) | NoPhotoDropped |
| StackChangesStacksOnly | "stacks" | NoPhotoDropped | mutation | NoPhotoDropped |
| StackChangesTwoStacks | "stacks" | OneStackEach | mutation | OneStackEach |

- Fixed in 1.8.0: a photo added to a stack while another tab took the second to last photo out, merged the stack into another or deleted it, was answered with "updated" and was in no stack afterwards (`api/tests/stacks/test_stack_races_postgres.py`).
- Adding a photo to a stack leaves it in the other stacks it is in. That is the request's meaning, not a race.
- A burst stack is made by detection only. **Detect photo stacks** makes it again, the automatic run does not: BurstAuto.

## BurstAuto

Promises: a burst with a new photo ends in one stack, whatever order its photos arrive in and after a worker that dies (`BurstIsStacked`); a photo the user took out of a burst stack is not stacked again by the automatic run, even when that happens while the run reads (`ApartStaysApart`); photos from before the update are stacked only together with a new one of their burst (`OldAlone`); a stack the run touched has a cover that is shown (`CoverShown`).

| Action | Backend |
|---|---|
| `Arrive` | a scan or an upload: `Photo.burst_state` is `NEW`; the migration leaves existing rows null, "looked" |
| `Read` | `stack_new_bursts` in `apps/backend/api/stacks/new_bursts.py`: the new photos and `_with_neighbours` |
| `Join` | `_join`: one transaction that locks the photos and their stacks (`lock_stacks`) and leaves out photos that are kept apart or no longer shown (`Recheck`) |
| `Mark` | the update of `burst_state` at the end of a batch, only for photos that are still `NEW` |
| `Unstack` | `_delete_stack` and `RemoveFromStackView` in `apps/backend/api/views/stacks.py` -> `keep_apart`, under the same locks |
| `Hide` | a photo that is hidden, archived or put in the trash |
| `Crash` | a worker that dies between the steps; the next scan or upload starts over |

| Config | Differs in | Kind | Expected |
|---|---|---|---|
| BurstAuto | - | current code | ok |
| BurstAutoCover | Older = {1}, KeepCover = always | mutation: A cover stays although the user put it in the trash: the burst is gone from the timeline | CoverShown |
| BurstAutoJoins | Older = {1} | current code | ok |
| BurstAutoMarkFirst | MarkFirst = TRUE | mutation: The run marks the new photos as looked at before it stacks them: a worker that dies in between leaves the burst loose | BurstIsStacked |
| BurstAutoNoRecheck | Recheck = FALSE | mutation: The run does not look again at who was taken apart while it read | ApartStaysApart |
| BurstAutoOlder | Older = {1, 2, 3, 4} | current code | ok |
| BurstAutoOlderToo | Older = {1, 2, 3, 4}, NeedsNew = FALSE | mutation: A burst of older photos is stacked because a new photo was taken right after it | OldAlone |

- Which photos are a burst is `BurstFrames`, shared with **Detect photo stacks**. The time rule is not modelled: it never takes a photo of a burst the camera marked, not even one whose stack reaches beyond the run's window, and it merges two stacks only when neither holds such a photo (`api/tests/stacks/test_new_bursts.py`).
- Not modelled: two automatic runs of one user at a time (a scan's and an upload's). Each `_join` locks the photos and merges into the stack it finds.

## StackLocks

Promise: no two changes of stacks, of the trash or of the library wait for each other for ever. It is the model of row locks of `sharing/AccountLocks`: photos, stacks and the rows between them. PostgreSQL; on SQLite the transactions run one after the other.

| Transaction | Backend |
|---|---|
| `create`, `add`, `remove`, `merge`, `delete` | the views above; the choice of a cover locks like `add` |
| `trash`, `restore` | `trash_photos` and `restore_photos` in `apps/backend/api/models/photo.py`: a trash locks its photos in the order of their ids, a restore uses `lock_stacks`, because it may choose the cover of their stacks again |
| `resolve` | `Duplicate.resolve`, `dismiss` and `revert` in `apps/backend/api/models/duplicate.py`: `_lock` uses `lock_stacks`, which takes the row of the group last and starts over when a photo joined the group meanwhile |
| `purge` | `remove_photo` in `apps/backend/api/photos/files.py` |
| `missing` | `delete_missing_photos` in `apps/backend/api/albums/auto_albums.py`; the repair that merges a RAW photo takes its locks like `purge`, and deletes the row |

| Config | Old | Kind | Expected |
|---|---|---|---|
| StackLocks | none; any three of the ten at once | current code | ok |
| StackLocksDelete, StackLocksRemove, StackLocksMerge, StackLocksCreate, StackLocksTrash, StackLocksRestore, StackLocksResolve | the named one, against one other | mutation | deadlock |

The delete of an account takes the accounts first and then its photos (`sharing/AccountLocks`), so it fits this order: a stack only holds photos of its owner. A run of every pair of these requests and of account deletions with four threads on PostgreSQL (91 pairs, 3 seconds each, 10,186 requests) found no deadlock with the order above. The code before had 19 in the 66 pairs without duplicate groups, and 18 were left while a resolve still asked for the stacks after it had the group.

## AdminForm

Promise: a change form of the Django admin that was opened before the app wrote the row cannot put the older values back (`NewerKept`). It stands for the admins of `Photo`, `Person`, `AlbumUser` and `AlbumAuto` in `apps/backend/api/admin.py`.

| Action | Backend |
|---|---|
| `Open` | the change form (`ModelAdmin.changeform_view`, GET); on the read-only admin it still opens and shows the values as text |
| `Write` | the app writes the row: a rename through the app, a scan or a worker |
| `Save` | the form is posted unchanged (`changeform_view`, POST). With `ReadOnly` it is refused (`ReadOnlyAdmin.has_change_permission` is `False`, a 403); without it `save_model` saves the whole row as the form had it |

Constants: `MaxWrites`, `MaxOpens`; switch `ReadOnly`.

| Config | ReadOnly | MaxWrites | MaxOpens | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|
| AdminForm | TRUE | 2 | 2 | TypeOK, NewerKept | current code | ok |
| AdminFormEditable | FALSE | 2 | 2 | TypeOK, NewerKept | mutation: the code before 1.8.0 | NewerKept |

Not modelled: the add page, refused like a change (`has_add_permission`); deleting, which stays and runs the model's delete with its receivers; the admins of the other models, which still have change forms (see "Needs no model").

## Needs no model

- **Albums in a collection, people in a group**: `set()` of the whole list in one transaction, the last save counts.
- **The other forms of the Django admin** (`apps/backend/api/admin.py`): photos, people, user albums and auto albums are read-only since 1.8.0 (AdminForm). The forms of faces, thumbnails, thing and place albums, clusters and files still write the whole row as it was when the form was opened, so a change made meanwhile is undone. Most of them cannot be saved at all, because they ask for fields a row may leave empty.

## SmartTag

Promises: a photo the user rejected is never in the smart tag (`NoRejectedTagged`); a photo the user put in stays in it and is never taken for one the tag added on its own (`ManualKept`); every photo marked as added automatically is in the tag (`AutoTagged`); while the scorer counts as current, it was trained on the tag's current examples (`NoHiddenChange`); every photo the tag learns from is one the user put in (`ChosenExamples`).

| Action | Backend |
|---|---|
| `Confirm`, `Reject` | `apps/backend/api/smart_tags/suggestions.py` `review`, one `transaction.atomic()` behind `lock_smart_tag` (`select_for_update` on the Tag row) |
| `Reject`, `AddHand` | `apps/backend/api/views/tags.py` `remove_photos` / `add_photos`, under `_lock_tags`, with `suggestions.reject` / `suggestions.forget_verdicts` |
| `Rank` | `apps/backend/api/smart_tags/apply.py` `_matching_ids`: the similarity index's photos above the threshold, outside any lock |
| `Lock`, `Write` | `apply_smart_tag`: `lock_smart_tag`, then the AUTO and REJECTED verdicts and the tag's photos read again, the links and verdicts written inside `automatic_changes`, so `smart_tag.mark_stale` leaves the revision alone |
| `ReadRev`, `ReadEx`, `Store` | `apps/backend/api/smart_tags/training.py` `train`: the revision, then the examples (`examples.positives`), then an update filtered on `trained_revision < revision` |
| `WriteFiles` | `apps/backend/api/metadata/library_write.py` "Write metadata to files": `keyword_names`, the photo's tags without the ones its smart tag added on its own, added to the file's keywords |
| `Rescan` | `apps/backend/api/models/tag.py` `link_tags_from_keywords`: every keyword of the file linked to its tag, an ordinary add that bumps the revision |

Constants: `Photos`, `MaxUser`, `MaxApply`, `MaxTrain`, `MaxFiles`; switches `RankUnderNoLock` (mutation: verdicts and photos read with the ranking), `RevAfterExamples` (mutation: the revision read after the examples), `WriteAutoKeywords` (mutation: the automatic tags written as keywords too).

| Config | Mutation switch | User / apply / train / file steps | Invariants | Kind | Expected |
|---|---|---|---|---|---|
| SmartTag | none | 3 / 2 / 2 / 2 | all five | current code | ok |
| SmartTagRankUnderNoLock | RankUnderNoLock | 2 / 1 / 0 / 0 | NoRejectedTagged, ManualKept, AutoTagged | mutation | ManualKept |
| SmartTagRankUnderNoLockRejected | RankUnderNoLock | 2 / 1 / 0 / 0 | NoRejectedTagged | mutation | NoRejectedTagged |
| SmartTagRevAfterExamples | RevAfterExamples | 1 / 0 / 1 / 0 | NoHiddenChange | mutation | NoHiddenChange |
| SmartTagWriteAutoKeywords | WriteAutoKeywords | 0 / 2 / 0 / 2 | ChosenExamples | mutation | ChosenExamples |

Last confirmed against the code of the smart tags PR (branch `feat/smart-tags`, from b72c46fec).

Not modelled: the keyword write that `remove_photos` and `add_photos` queue runs as part of the user's step here, though it is a job that runs after the edit commits (a rescan in between is the same race for every tag, smart or not); two apply jobs at once (both lock the Tag row, so they run one after the other); a threshold changed while the job ranks (`apply_smart_tag` gives up when the threshold under the lock differs, and the change queues a new job).

## NaturePack

Promises: once an admin removed the nature pack and has not turned it on again, no smart tag uses the nature model (`NoNatureAfterRemove`); a removal lets at most one batch of the running embedding job write after it (`AtMostOneStrayBatch`).

| Action | Backend |
|---|---|
| `Enable`, `Disable` | `apps/backend/api/views/site_settings.py` `SiteSettingsView.post`: `NATURE_PACK_ENABLED`; turning it on with the model on disk queues `embed_nature_photos_for_everyone` |
| `Download` | `apps/backend/api/runtime/ml_models.py` `download_models`, which then calls `_start_nature_embedding` |
| `Start`, `Fetch`, `Write`, `Finish` | `apps/backend/api/nature/embed.py` `embed_nature_photos`: `pack_ready` only at the start, then per batch the sidecar's vectors, `bulk_create`, and `stop_if_cancelled` after the write |
| `RemoveDb`, `RemoveFiles` | `remove_nature_pack`: in one `transaction.atomic()` the switch off, the running nature jobs cancelled and every `PhotoNatureEmbedding` deleted; then the model folders removed |
| `TagUsesNature` | `apps/backend/api/smart_tags/model_choice.py` `model_for`: the nature model only while `nature_model_exists()` and 8 of 10 positives have a nature embedding |

Constants: `MaxToggles`, `MaxRemoves`, `MaxStarts`, `MaxWrites`; switches `GuardOnDisk` (off is the mutation: `model_for` looks at the rows only), `CancelOnRemove` (off is the mutation: Remove leaves the running job alone).

| Config | Mutation switch | Toggles / removes / starts / writes | Invariants | Kind | Expected |
|---|---|---|---|---|---|
| NaturePack | none | 3 / 2 / 2 / 4 | all | current code | ok |
| NaturePackNoGuard | GuardOnDisk off | 1 / 1 / 1 / 2 | NoNatureAfterRemove | mutation | NoNatureAfterRemove |
| NaturePackNoCancel | CancelOnRemove off | 1 / 1 / 1 / 3 | AtMostOneStrayBatch | mutation | AtMostOneStrayBatch |

Last confirmed against the code of the nature pack PR (branch `feat/nature-pack`).

Not modelled: one job stands for every user's job, as they share the switch and the model; the sidecar answering from memory after the files are gone is allowed in every state (`Fetch` does not need `onDisk`); a row a stray batch writes stays until the next Remove, unused while the model is gone.
