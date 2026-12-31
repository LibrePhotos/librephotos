# faces

TLA+ models of shared-album membership changes, duplicate resolving, person creation by name, a person merge racing a face label or a "Not the same person" answer, the lock order of people and faces, and face detection on a photo that changes meanwhile.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at a1779aa48; DuplicateResolve at 94bd69a5e plus the fix of 1.8.0 (`fix/race-dup-resolve`); PersonGetOrCreate at 1682ef01e plus the name key of 1.10.0 (#3576); PersonLocks at a03479725 plus the lock order of 1.8.0 (`fix/race-people-locks`) and the planned-face lock of #3426; PersonMerge, FaceScan, FaceRegions, FaceLabels and FaceLockOrder at d01d7ec55 plus the fixes of 1.8.0 they describe; PersonDismiss at 2d1b4e9c4 plus the merge suggestions of 1.9.0 (`feat/suggest-people-to-merge`); FaceCrops at b72c46fec plus the face measures of 1.9.0 (`feat/face-quality-signals`).

FaceScan was compared again when a face scan whose thumbnail cannot be decoded started to log a warning instead of an error (`_record_photo_error` in `api/directory_watcher/processing_jobs.py`, 1.8.0): the photo is counted failed and marked as before, so no step of the model changed.

FaceScan was compared again when a face started to keep the detector's confidence, the sharpness of its crop and the relative size of its box (`det_score`, `sharpness`, `relative_size`, 1.9.0): `save_detected_face` takes them from the detection, the crop and the box it already has and writes them in the same INSERT inside `_save_scan`'s transaction, and a drawn face (`AddFaceView`) and a face of a later video frame pass theirs the same way. A detection that overlaps a face already there gives that face its confidence, over one an earlier face model gave it unless the same scan saved that face, in the same transaction and the same lookup that gives a face region its encoding (`_give_detection_to_overlapping_face`). `Publish` (`turn_face_boxes`) and `Edit` (`place_face_boxes`) take the relative size of a box they place again in the UPDATE that writes it, and a thumbnail made again in another shape without an edit empties it in one UPDATE of the faces it locks in pk order, as it locks them to rescale. So no step of the model changed. The backfill of the measures is in FaceCrops.

FaceScan was compared again when a face service without its model pack started to answer 424 and Scan Faces and Generate Face Embeddings to stop at the first such answer with one warning (`api/directory_watcher/processing_jobs.py`, `api/jobs/upload_import.py`, `api/views/faces.py`, 1.9.0): the photo or face it was asked about is left unscanned or unencoded, as a failed request left it before, and the job fails as one that met too many errors did; an upload counts its faces step failed as before, with a warning in place of an error report, so no step of the model changed.

## AlbumMembers

Promise (`apps/backend/api/albums/members.py` module doc): once someone stops being a contributor, no photo they added stays linked; becoming a contributor again starts from none. A contributor adds photos to a shared album while the owner demotes or removes them.

| Action | Backend |
|---|---|
| `ABegin` | `apps/backend/api/albums/members.py` `add_photos`, one transaction (SQLite: BEGIN IMMEDIATE) |
| `ARole` | `add_photos` -> `role_of(album, user, lock=True)` -> `_membership` (`select_for_update` on Postgres) |
| `AAdd` | `add_photos`: `album.photos.add(*new_ids, through_defaults={"added_by": user})` |
| `ACommit`, `ACrash` | the add's commit, or a kill that rolls it back |
| `OBegin` | `set_member_role` (also `leave`), one transaction |
| `ORole` | `set_member_role` -> `_membership(album, user, lock=True)` |
| `OTakeOut` | `take_out_contributions` when the contributor stops being one, then the role change or `album.shared_to.remove(user)` |
| `OCommit`, `OCrash` | the owner's commit, or a kill that rolls it back |

Constants: `DB` (`"pg"` or `"sqlite"`), `NewRole` (`"viewer"`: demoted, `"none"`: removed or left), `Lock` (FALSE is the mutation: `add_photos` reads the role without the lock).

| Config | DB | Lock | NewRole | Kind | Expected | Finding |
|---|---|---|---|---|---|---|
| AlbumMembersPg | "pg" | TRUE | "viewer" | current code | ok | |
| AlbumMembersPgRemove | "pg" | TRUE | "none" | current code | ok | |
| AlbumMembersSqlite | "sqlite" | TRUE | "viewer" | current code | ok | |
| AlbumMembersSqliteRemove | "sqlite" | TRUE | "none" | current code | ok | |
| AlbumMembersBrokenPg | "pg" | FALSE | "viewer" | mutation | NoLinksOfNonContributor | |

## DuplicateResolve

Promise: every resolve keeps a photo, so the photos two groups share keep at least one copy out of the trash. `p` and `q` are exact copies and `r` is a near copy; detection (`apps/backend/api/duplicates/detection.py` `detect_exact_copies`, `detect_visual_duplicates`) files them as an EXACT group `{p, q}` and a VISUAL group `{p, q, r}`. Two resolve requests each pick a group and a photo of it to keep; the trash is emptied for good after its retention (`apps/backend/api/photos/retention.py` `empty_expired_trash`).

| Action | Backend |
|---|---|
| `View` | `POST /api/duplicates/<id>/resolve` -> `apps/backend/api/views/duplicates.py` `DuplicateResolveView` -> `_photo_to_keep`: by `keep_photo_id` that photo, in the trash or not; by `keep_photo_hash` the lowest-pk member with that hash out of the trash, else one in the trash (`p` and `q` share a hash) |
| `Begin` | `transaction.atomic()` (SQLite: BEGIN IMMEDIATE takes the write lock) |
| `Lock` | `apps/backend/api/models/duplicate.py` `Duplicate.resolve` -> `_lock`: with `Fix`, `select_for_update(no_key=True)` (FOR NO KEY UPDATE) of the group's photos and the other photos of their stacks in pk order, then of those stacks (`lock_stacks`, see `organize/StackLocks`), then of the group row; without it, the group row only |
| `Trash` | `Duplicate.resolve`: with `Fix`, `_is_live` refuses a kept photo in the trash (`KeptPhotoInTrashError`, 409 `kept_photo_in_trash`); then `_trash`: the group's other photos not in the trash yet -> `apps/backend/api/models/photo.py` `trash_photos` |
| `Commit`, `Crash` | the commit, or a kill that rolls back |

Constants: `DB` (`"pg"` or `"sqlite"`), `Requests`, `ViewChecksKeep` (the request refuses a kept photo already in the trash before the transaction; it stands for `DuplicateDetailView`, which since 1.8.0 hides the photos another group's resolve trashed, and for `auto_select_best_photo`, which never suggests a trashed photo), `Fix` (the code since 1.8.0: `resolve` also locks the group's photo rows and refuses a kept photo that is in the trash; FALSE is the code before it). The model takes the photo and group locks in one step; the code takes the photos in pk order and then the group, and `dismiss` and `revert` lock in the same order, so two reviews never wait on each other in a circle. The photo lock is FOR NO KEY UPDATE: it conflicts with itself, with the trash UPDATE and with a DELETE, but not with the FOR KEY SHARE that an insert referencing the photo takes (a Face, an album membership, a `Duplicate.photos` row), so those inserts never wait on a resolve. The model's photo lock is that conflict between resolves.

Every config uses `Requests = {"r1", "r2"}` and checks `SomeCopyKept`.

| Config | DB | Fix | ViewChecksKeep | Kind | Expected | Finding |
|---|---|---|---|---|---|---|
| DuplicateResolveFixedPg | "pg" | TRUE | FALSE | current code | ok | |
| DuplicateResolveFixedSqlite | "sqlite" | TRUE | FALSE | current code | ok | |
| DuplicateResolveViewCheckPg | "pg" | TRUE | TRUE | current code, trashed photos not offered | ok | |
| DuplicateResolveViewCheckSqlite | "sqlite" | TRUE | TRUE | current code, trashed photos not offered | ok | |
| DuplicateResolvePgUnlocked | "pg" | FALSE | FALSE | mutation: the code before 1.8.0 | SomeCopyKept | #7 |
| DuplicateResolveSqliteUnlocked | "sqlite" | FALSE | FALSE | mutation: the code before 1.8.0 | SomeCopyKept | #7 |
| DuplicateResolveViewCheckPgUnlocked | "pg" | FALSE | TRUE | mutation: hiding trashed photos without the lock | SomeCopyKept | #7 |
| DuplicateResolveViewCheckSqliteUnlocked | "sqlite" | FALSE | TRUE | mutation: hiding trashed photos without the lock | SomeCopyKept | #7 |

- #7 (fixed in 1.8.0): resolving the exact group and then the visual group while keeping a photo the first resolve trashed trashed every copy. The ViewCheck mutations show that hiding trashed photos in the UI is not enough: two resolves that both see their kept photo out of the trash still trash every copy when each locks only its own group row.
- Not modelled: `batch_detect_duplicates` with **Clear pending duplicates** (`apps/backend/api/duplicates/detection.py` `_clear_pending`) locks the pending groups and deletes only the locked ones, in one transaction, so a resolve committed meanwhile keeps its group and its revert record; it is tested in `api/tests/duplicates/test_resolve_keeps_a_copy.py`.

## PersonGetOrCreate

Promise: at most one Person per owner, kind and name, compared by its name key (NFC, trimmed, casefolded), and a caller that asks for a name gets a person of that name. Concurrent callers of `get_or_create_person`: scan-face chunks on several workers saving XMP face regions named "Anna" or "anna", upload imports, and face-label requests from browser tabs. It is a lookup, then a `create()` in its own `atomic()`, then on `IntegrityError` a lookup again; on SQLite, BEGIN IMMEDIATE serializes the creates, not the lookup and the create. Since 1.10.0 the unique constraint `unique_person_name_per_owner_and_kind` is on `(cluster_owner, kind, name_key)` (migration 0297, for people with an owner and a key; since 1.8.0 it was on the exact name, migration 0265). During a rolling upgrade the release before writes names without their key.

| Action | Backend |
|---|---|
| `Get` | `apps/backend/api/models/person.py` `get_or_create_person` -> `_find_person` -> `people_named`: people with the key, without a key or with exactly the name, compared by name; one that has the key but another name loses the key (`_drop_outdated_key`) |
| `Create` | the `create()` in its own `atomic()`; with `Unique`, an `IntegrityError` sends the caller back to `Get`, up to `CREATE_ATTEMPTS` creates |
| `Crash` | a worker killed between the lookup and the create |
| `Later` | a later request (the next photo, the next label) by a caller that got a person |
| `Rename` | `PATCH /api/persons/<id>/` -> `apps/backend/api/serializers/person.py` `PersonSerializer.update`: `save(update_fields=["name"])`, which writes the key too; with `Unique`, the `IntegrityError` is a 400 (`unique`) and nothing changes (the serializer's `FreePersonName` refuses a taken name first; the constraint covers a rename racing a create) |
| `OldInsert`, `OldRename` | the release before, still running on the migrated database: an exact lookup and an insert without a key, and a rename that leaves the key of the old name |

Callers: `apps/backend/api/faces/photo_faces.py` `_get_or_create_named_person` (chunks fanned out by `apps/backend/api/jobs/queue.py` `enqueue_group`), `apps/backend/api/views/faces.py` `SetFacePersonLabel` and `AddFaceView`, `apps/backend/api/faces/cluster_manager.py` `_create_cluster_person`.

Constants: `Callers`, `Unique` (FALSE is the code before 1.8.0), `Normalize` (FALSE compares exact names, the code before 1.10.0), `CheckName` (FALSE trusts the stored key), `Attempts` (1 raises the first `IntegrityError`), `OldSteps` (writes of the release before) and `Renames`.

`PersonGetOrCreateRolling` and `PersonGetOrCreateTrustsKey` have two callers, the others three. Every config checks `AtMostOnePerson` (two people of one name only when the release before wrote one of them), `EveryCallerGotAPerson` (no caller gets the `IntegrityError`) and `NobodyGotAnotherPerson`. Left out: a person the release before renamed is found by its exact new name only, so asking for another spelling makes a second person.

| Config | Unique | Normalize | CheckName | Attempts | OldSteps | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|
| PersonGetOrCreate | TRUE | TRUE | TRUE | 3 | 0 | current code | ok | |
| PersonGetOrCreateRolling | TRUE | TRUE | TRUE | 3 | 2 | current code, during a rolling upgrade | ok | |
| PersonGetOrCreateUnconstrained | FALSE | TRUE | TRUE | 3 | 0 | mutation: the code before 1.8.0 | AtMostOnePerson | #11 |
| PersonGetOrCreateNoRetry | TRUE | TRUE | TRUE | 1 | 0 | mutation: the constraint without the lookup after it | EveryCallerGotAPerson | |
| PersonGetOrCreateExactOnly | TRUE | FALSE | TRUE | 3 | 0 | mutation: exact names, the code before 1.10.0 | AtMostOnePerson | #3228 |
| PersonGetOrCreateTrustsKey | TRUE | TRUE | FALSE | 3 | 1 | mutation: a lookup that trusts the key of a person the release before renamed | NobodyGotAnotherPerson | |

- #11 (fixed in 1.8.0): two concurrent callers both missed in `get()` and both created, so two people shared a name; every later `get()` raised `MultipleObjectsReturned` in the scan and the label views. Migration 0265 merges the people a race already made before the constraint goes on (`apps/docs/docs/development/contribution/backend/people.md`).

## PersonMerge

Promise: every person's `face_count` matches its faces once nobody is writing (also when only the label request's 200 is counted), a label the request reported as saved holds (a merge moves it along to the target), and a committed merge leaves every face of the source that nobody relabelled on the target. A merge of S into T (one transaction) races a face label from another tab. Faces f1 and f2 start on S, f3 is unknown; the label request labels any face as any person.

| Action | Backend |
|---|---|
| `MBegin` | `apps/backend/api/faces/merge.py` `merge_people`, `transaction.atomic()`; with `Fix`, `lock_for_update()` of S and T (FOR NO KEY UPDATE in pk order), held to the commit |
| `MLoad`, `MUpdate` | `apps/backend/api/faces/labels.py` `relabel_faces`: the faces of S; with `Fix`, `select_for_update(no_key=True)` in pk order, so Postgres re-checks `person = S` on the latest committed row and only those move; without it a `list()` and a `bulk_update` by pk |
| `MCountS`, `MSaveS`, `MCountT`, `MSaveT` | without `Fix`: `labels.py` `_refresh_people`, COUNT, then `save()` per person |
| `MDelete` | the end of `merge_people`: with `Fix`, `lock_for_delete()` of S (FOR UPDATE, waits for every statement still referencing it), a second `relabel_faces` of the faces that got S meanwhile, then `source.delete()`; without it the collector's SET_NULL UPDATE on the faces still on S, then the DELETE |
| `MRecountT` | `Fix` only: `apps/backend/api/models/person.py` `recount_people` counts and saves T once, inside the transaction and under its lock |
| `MCommit` | the merge's commit |
| `MCrash` | the request is killed or errors inside the transaction: everything rolls back |
| `LLoad`, `LUpdate` | `apps/backend/api/views/faces.py` `SetFacePersonLabel` -> `relabel_faces`; with `Fix`, one transaction: `lock_for_update()` of P (waits for a merge holding it; a P gone meanwhile is a `PersonGoneError`, after which the view names a new person of that name), then X (`select_for_update`), then the update; without it the load and the `bulk_update` are separate autocommit statements; the FK check fails once P is deleted (an `IntegrityError`, a 500) |
| `LCount`, `LSave` | without `Fix`: `_refresh_people`, COUNT and then `save(update_fields=["face_count", ...])`; a person deleted meanwhile makes the save fail |
| `LRecount` | `Fix` only: `_refresh_people` -> `recount_people` after the commit; one transaction with `lock_for_update()`, then count and save per person |
| `LCrash` | the label request is killed between two transactions |

Constants: `DB` (`"pg"`: READ COMMITTED with row locks, `"sqlite"`: BEGIN IMMEDIATE, the merge holds the write lock from begin to commit), `Fix` (the code since 1.8.0; FALSE is the code before it).

Every config checks `CountsRight`, `CountsRightWhenOk`, `LabelKept` and `NoFaceLost`.

| Config | DB | Fix | Kind | Expected | Finding |
|---|---|---|---|---|---|
| PersonMergePg | "pg" | TRUE | current code | ok | |
| PersonMergeSqlite | "sqlite" | TRUE | current code | ok | |
| PersonMergeUnlockedPg | "pg" | FALSE | mutation: the code before 1.8.0 | LabelKept | #17 |
| PersonMergeUnlockedSqlite | "sqlite" | FALSE | mutation: the code before 1.8.0 | CountsRight | #17 |

- #17 (fixed in 1.8.0): a merge racing a label lost a `face_count` update, silently dropped the label on Postgres, or answered 500. The checker reports the first property it finds broken: `LabelKept` on Postgres, `CountsRight` on SQLite.

## PersonDismiss

Promise: a "Not the same person" answer to a merge suggestion holds for the people it names, also after one of them is merged into someone else (the answer then names the person it was merged into), no answer names a deleted person or the same person twice, and neither the answer nor the merge fails on a person deleted under it. A merge of A into B races the answer for one pair of A, B and C and a delete of C; some pairs are already answered before (`D0`, any set of pairs). A pair is a set of two people, so the pair of A and B carried over to B is `{B}`, a self pair. Django's foreign keys on PostgreSQL are deferred: a row the merge inserts is checked at its commit.

| Action | Backend |
|---|---|
| `MRead` | `apps/backend/api/faces/merge.py` `_lock_merged_people`: `different_partners(source)`, before any lock |
| `MLock` | one `lock_for_update()` of the source, the target and, with `PartnerLocks`, the partners read (FOR NO KEY UPDATE in pk order); a partner gone is skipped, a source or target gone is a `PersonGoneError` (`404`) |
| `MCheck` | `Recheck` only: `different_partners(source)` again; a partner not locked raises `_PartnersChangedError`, the attempt rolls back and `merge_people` tries again, up to `MERGE_ATTEMPTS` (3), then `MergeRaceError` (`409`, `merge_race`) |
| `MLockDelete` | `lock_for_delete()` of the source (FOR UPDATE), which waits for every transaction holding or referencing it |
| `MMove` | `apps/backend/api/models/different_people.py` `move_different_people`: every partner paired with the target, lower id first, `ignore_conflicts`; with `DropSelf`, not the target itself |
| `MDelete` | `source.delete()`: the collector deletes the source's `DifferentPeople` rows (`on_delete=CASCADE`) |
| `MCommit` | the commit and its deferred foreign key checks of the inserted rows: they wait for a FOR UPDATE on a person they name and fail once it is gone (a 500) |
| `MDeadlock` | PostgreSQL's deadlock detector aborting the merge when its commit waits for the delete of C, which waits for a row the merge deleted |
| `MCrash` | a killed request rolls the attempt back |
| `DStart` | `POST /api/persons/merge-suggestions/dismiss/`: with `DismissLocks`, `transaction.atomic()` and `lock_for_update()` of both people, scoped to the user's named and cluster people (fewer than two is a `404`); without it a lookup of both people outside a transaction |
| `DInsert` | `remember_different`: `get_or_create` of the pair, lower id first, and the commit; without `DismissLocks` an autocommit insert whose foreign key check waits for a FOR UPDATE and fails on a person deleted since the lookup |
| `XLock`, `XCommit` | `apps/backend/api/faces/people.py` `delete_people` of C: `lock_for_delete()`, then the collector deletes C's rows (waiting for a row a merge deleted) and C |

Constants: `DB` (`"pg"`: READ COMMITTED with row locks, `"sqlite"`: BEGIN IMMEDIATE, one writing transaction at a time), `Carry` (the merge moves the answers), `DropSelf` (it leaves out the merged pair), `DismissLocks` (the answer locks both people first), `PartnerLocks` (the merge locks the source's partners with the source and the target), `Recheck` (it reads the partners again after the lock and retries).

Every config checks `TypeOK`, `NoDanglingDismissal`, `NoSelfPair`, `DismissKept`, `NoForeignKeyError` and `NoMergeError`.

| Config | DB | Carry | DropSelf | DismissLocks | PartnerLocks | Recheck | Kind | Expected |
|---|---|---|---|---|---|---|---|---|
| PersonDismissPg | "pg" | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| PersonDismissSqlite | "sqlite" | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| PersonDismissNoCarry | "pg" | FALSE | TRUE | TRUE | TRUE | TRUE | mutation: the answers go with the merged person | DismissKept |
| PersonDismissSelfPair | "pg" | TRUE | FALSE | TRUE | TRUE | TRUE | mutation: the merged pair is carried too | NoSelfPair |
| PersonDismissUnlocked | "pg" | TRUE | TRUE | FALSE | TRUE | TRUE | mutation: a lookup, then an unlocked insert | NoForeignKeyError |
| PersonDismissNoPartnerLock | "pg" | TRUE | TRUE | TRUE | FALSE | FALSE | mutation: the merge locks only the source and the target | NoMergeError |
| PersonDismissNoRecheck | "pg" | TRUE | TRUE | TRUE | TRUE | FALSE | mutation: the partners are not read again after the lock | NoMergeError |

- The move runs after the source's FOR UPDATE, so an answer naming the source either committed before it (and is moved) or waits for the merge and then finds the source gone (a `404`).
- Without the partner lock, a delete of C between the move and the commit makes the carried row (B, C) fail its foreign key at the commit, or, when the delete waits for the row (A, C) the merge deleted, the two deadlock; the checker finds the deadlock first. An answer for (A, C) committed between `MRead` and `MLock` adds a partner the lock missed, which is why the partners are read again.
- Not modelled: a second merge of C into D. It needs the same partner locks (each merge's carried row names the other's source), which the pk-ordered statement takes without a cycle. Which pairs are suggested (`GET /api/persons/merge-suggestions/` only reads) is not modelled either; a bulk merge is one `merge_people` per pair, one after the other.

## PersonLocks

Promise: no transaction fails on a person deleted under it, nothing committed references a deleted person, and the writers of people and faces never wait on each other in a circle (`CHECK_DEADLOCK TRUE`). It checks the lock order of `apps/docs/docs/development/contribution/backend/people.md` on Postgres: Person rows first, in pk order, then Face rows in pk order. One person A and two faces: the suggested face (`SuggestedFace`) is suggested as A and is a cluster person U's suggestion; the other is labelled A (`person`) and in one of the user's clusters. A third face is only in the rebuild's plan: HDBSCAN clustered it, but it stopped being recognised before the rebuild's transaction (its photo hidden since), so it is in none of the user's clusters and references no one. Up to three of these transactions:

| Transaction | Backend |
|---|---|
| `T` (`TRead`, `TLockP`, `TLockF1`, `TLockF2`, `TWrite`, `TCommit`) | `apps/backend/api/faces/classify.py` `classify_face_page`: `predicted_persons()` before the page, then `store_predictions`: with `TrainLocks`, `lock_for_update()` of the predicted people (a person gone is left out), the faces in pk order, `bulk_update`. The page has `TrainPage` faces and predicts `TrainTarget` (A or another person) |
| `D` (`DLockP`, `DNullA`, `DNullB`, `DDelete`, `DCommit`) | `apps/backend/api/faces/people.py` `delete_people` (`PersonViewSet.perform_destroy`, `classify.delete_clustered_people`): with `DeleteLocksFirst`, `lock_for_delete()`, then `lock_faces_of` (every face referencing A, in pk order); then Django's collector: the SET_NULL UPDATEs (the `person` column first, so face 2 before face 1), the fast delete of the rejection rows, the DELETE |
| `L` (`LLockP`, `LLockF`, `LReject`, `LCommit`) | `apps/backend/api/faces/labels.py` `relabel_faces` sending face 1 to unknown: with `LabelLocksPeople`, `lock_for_update()` of the faces' people, then the faces, then `record_rejections(among=locked)`; without it the face first and the rejection insert with only its FK check |
| `M` (`MLockP`, `MLockF1`, `MLockF2`, `MRelabel`, `MSuggest`, `MUpgrade`, `MCommit`) | `apps/backend/api/faces/merge.py` `merge_people` of A: `lock_for_update()` of source and target; with `MergeLocksFaces`, `lock_faces_of([source])`; `relabel_faces` moves the labelled face, the suggestion UPDATE moves the suggested face, then `lock_for_delete()` and `source.delete()` |
| `C` (`CStart`, `CLockF2`, `CLockF3`, `CDeletePeople`, `CDeleteClusters`, `CReadPlanned`, `CFilePlanned`, `CCommit`) | `apps/backend/api/faces/classify.py` `create_all_clusters` under the clustering lock: with `ClusterLocksFaces`, `lock_rebuilt_rows` (the cluster people FOR UPDATE, then every face in the user's clusters, recognised, or referencing them, in pk order), with `ClusterLocksPlanned` also every face ID of the plan; then `delete_clustered_people` (the collector sets the suggested face's `cluster_person` to NULL), `delete_clusters` (the labelled face's `cluster`), `write_clusters` (`faces_to_file` reads the planned face's person, `_file_faces` gives it the cluster person when it has none) |
| `P` (`PLockF`, `PCommit`) | `apps/backend/api/faces/labels.py` `relabel_faces` labelling the planned face as another person Z, which clears its `cluster_person` |

Lock modes: `KS` (FOR KEY SHARE: an FK check or an insert referencing A), `NK` (FOR NO KEY UPDATE), `FU` (FOR UPDATE). `FU` conflicts with every mode, `NK` with `NK` and `FU`, `KS` only with `FU`. A face row lock is exclusive.

Every config checks `TypeOK`, `NoForeignKeyError`, `NoDanglingReference` and `NoSuggestionOnLabelled` (a face labelled Z has no cluster suggestion), and deadlocks.

| Config | Txs | TrainLocks | DeleteLocksFirst | LabelLocksPeople | MergeLocksFaces | ClusterLocksFaces | ClusterLocksPlanned | TrainTarget | TrainPage | SuggestedFace | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| PersonLocks | {T, D, L} | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | A | 2 | 1 | current code | ok | |
| PersonLocksMerge | {T, M, L} | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | Z | 2 | 1 | current code | ok | |
| PersonLocksMergePredicted | {T, M, L} | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | A | 2 | 1 | current code | ok | |
| PersonLocksCluster | {T, M, C} | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | Z | 2 | 2 | current code | ok | |
| PersonLocksClusterLabelledFirst | {L, M, C} | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | Z | 2 | 1 | current code | ok | |
| PersonLocksTrainUnlocked | {T, D} | FALSE | FALSE | TRUE | TRUE | TRUE | TRUE | A | 1 | 1 | mutation: the code before 1.8.0 | NoForeignKeyError | #23 |
| PersonLocksDeleteUnlocked | {T, D} | TRUE | FALSE | TRUE | TRUE | TRUE | TRUE | A | 2 | 1 | mutation: a plain `delete()` | deadlock | |
| PersonLocksLabelUnlocked | {L, D} | TRUE | TRUE | FALSE | TRUE | TRUE | TRUE | A | 2 | 1 | mutation: the face before its people | deadlock | |
| PersonLocksMergeUnordered | {T, M} | TRUE | TRUE | TRUE | FALSE | TRUE | TRUE | Z | 2 | 1 | mutation: the merge locking only the labelled faces | deadlock | |
| PersonLocksClusterTwoBatches | {M, C} | TRUE | TRUE | TRUE | TRUE | FALSE | TRUE | Z | 2 | 2 | mutation: the rebuild locking faces in its two deletes | deadlock | |
| PersonLocksClusterPlanned | {M, C, P} | TRUE | TRUE | TRUE | TRUE | TRUE | TRUE | Z | 2 | 2 | current code | ok | |
| PersonLocksClusterPlannedUnlocked | {M, C, P} | TRUE | TRUE | TRUE | TRUE | TRUE | FALSE | Z | 2 | 2 | mutation: the rebuild locking only the faces it recognises | NoSuggestionOnLabelled | #3426 |

- #23 (fixed in 1.8.0): a training page wrote a prediction of a person deleted after it read the people, and the job failed on the foreign key. With a page of two faces the code before 1.8.0 can also deadlock with the collector, which takes face 2 first; the one-face page shows the foreign-key failure.
- The deadlock mutations show why every transaction that writes a person reference locks the people first and then every face it will write, in pk order: a training page against a plain delete, a label that takes the face first against a delete, a merge that took the labelled faces in `relabel_faces` and the suggested face only in its later UPDATE against a training page of both, and a cluster rebuild that took the suggested face in `delete_clustered_people` and the clustered face only in `delete_clusters` against a merge (both found on Postgres 17 in review). The rebuild's deadlock needs the labelled face to have the lower id (`SuggestedFace = 2`).
- #3426: the plan is made before the rebuild's transaction, so a face it clustered can stop being recognised (its photo hidden or trashed) before `lock_rebuilt_rows` runs. Without its ID in the lock, `faces_to_file` read the face's person unlocked, a label of the face committed, and `_file_faces` then gave the labelled face a cluster person (`PersonLocksClusterPlannedUnlocked`). The paged UPDATEs of `_file_faces` also took such faces outside pk order, which the model does not show.
- The transactions that also hold a photo (a re-key, a clean-up, a scan, a finished thumbnail, a cover) are in FaceLockOrder.

## FaceScan

Promise: a photo's faces are eventually those of its current picture (`EventuallyItsFaces`), and at every moment each face belongs to the picture the photo has (`FacesOfThePicture`), lies where the shown thumbnail has it (`BoxesOnThePicture`), is there once (`OneFacePerPerson`) and was encoded by the face model in use when it was saved (`CurrentModel`); a label the user gave stays while the picture is the same and is never on another picture (`LabelKept`). One photo with one person; up to two scans of it read its thumbnail for seconds while the file is replaced, the photo is turned, cropped or reverted, the user labels a face or draws one, a worker is killed, or the admin picks another face model. Making a thumbnail may fail for good, may be killed after the files are in place, and the thumbnail before it may be gone from the disk. A photo that cannot be rendered has the faces of the thumbnail it still shows.

| Action | Backend |
|---|---|
| `Load` | `apps/backend/api/faces/photo_faces.py` `extract_faces` -> `apps/backend/api/faces/picture.py` `load_photo`, `picture_of`: the image hash, the main file, the thumbnail's versions and the face model; `None` while a newer thumbnail is being made (`render.py` `is_being_rendered`: its repair task is still in the queue) |
| `Detect` | `_detect_and_save_faces`: the face service and the file's regions, outside any transaction, on the thumbnail that is on disk then |
| `Store` | `_save_scan`, one `transaction.atomic()`: `lock_picture` (the Photo row, then the checks), the photo's boxes read under the lock, the new faces, `faces_scanned_at`. A stale answer is dropped; after `MAX_READS` the photo is left unscanned for the next Scan Faces |
| `Kill` | the worker dies between `Load` and `Store`; the queue runs the chunk again |
| `Draw` | the browser shows the thumbnail with the `thumbnail_revision` of the photo's details, in its address too from the moment a face is drawn (`useZoomOriginal.ts` and `useFaceDrawing.ts` in `apps/frontend/src/components/lightbox/`) |
| `Post`, `DrawSave` | `apps/backend/api/views/faces.py` `AddFaceView`: the revision the box was drawn on against `picture_of`, then one transaction with `lock_picture` (409 `picture_changed` when either is stale) |
| `Label` | `apps/backend/api/faces/labels.py` `relabel_faces` |
| `Rekey` | `apps/backend/api/directory_watcher/file_handlers.py` `rekey_replaced_file` with another picture: the faces and the thumbnails deleted, `faces_scanned_at` emptied, new ones asked for |
| `Turn` | `apps/backend/api/metadata/photo_writer.py` `_turn`: `render_version + 1` and, with `TurnsBoxes`, `Thumbnail.unrendered_turn` (`apps/backend/api/thumbnails/face_turns.py` `record_turn`) |
| `Publish` | the thumbnails are put in place in one transaction under the Photo row lock (`apps/backend/api/thumbnails/render.py`), which turns the boxes by what was recorded (`turn_face_boxes`, through `apps/backend/api/editing/faces.py` `place_on_new_thumbnail`); a box on a lost thumbnail whose size was not recorded only moves when it is known where to (`SizeKnown`, `Moved`) |
| `CutOff`, `GiveUp` | a kill between `_replace_all` and the commit of `publish_thumbnails`; the last try of `repair_thumbnails` failing, or a video no frame can be read of |
| `Again` | Regenerate thumbnails (`regenerate_thumbnails`) |
| `Lose`, `Build`, `Fill` | a file missing on the disk, and `generate_thumbnail`, which makes the missing ones during a scan: the big one, or only the small one |
| `Edit` | `apps/backend/api/editing/renditions.py`: a crop saved or reverted with its thumbnails and boxes |
| `Switch` | the face model in the site settings |
| `Scan` | the next Scan Faces, which takes photos without `faces_scanned_at` |

Constants: `Tasks` (scans of the photo), `Changes` (which of the above may happen, once each), `MaxTurns`; `Guard` (the picture is checked again), `WaitsForRender`, `StopsWaiting` (only while a repair is queued), `FreshBoxes` (the boxes to compare with are read under the lock), `AsksAgain`, `TurnsBoxes`, `ConsumesTurn` (new thumbnails turn the boxes also when the old one is gone), `OnlyNewBig` (and only a new big one does), `CountsFirstBuild` (a lost thumbnail made again after a turn gets a new revision), `ModelGuard`, `DrawGuard`, `SendsRevision` (the browser says which picture the box was drawn on), `LeavesUnknown` (the size of a lost thumbnail is not guessed): all TRUE since 1.8.0.

| Config | Runs | Changed constant | Kind | Expected |
|---|---|---|---|---|
| FaceScanReplaced | two scans, a replaced file, a turn, a label, a drawn face, a kill | | current code | ok |
| FaceScanTurned | two scans, two turns, a crop and its revert, a label, a kill | | current code | ok |
| FaceScanModel | two scans, a replaced file, a model switch, a label, a kill | | current code | ok |
| FaceScanRenderFails | a scan, two turns, a replaced file, a render that fails for good and one asked for later, a drawn face, a kill | | current code | ok |
| FaceScanThumbnailLost | a scan, a turn, a lost thumbnail, only the small one made, a crop and its revert, a render asked for, a drawn face | | current code | ok |
| FaceScanCutOff | a scan, two turns, a render killed before its commit, one that fails for good, one asked for later, a lost thumbnail, a crop, a drawn face | | current code | ok |
| FaceScanReplacedUnchecked | a scan, a replaced file | Guard | mutation: the code before 1.8.0 | FacesOfThePicture |
| FaceScanCutOffRead | a scan, a turn, a render killed before its commit | WaitsForRender | mutation | BoxesOnThePicture |
| FaceScanWaitsForever | a scan, a turn, a render that fails for good | StopsWaiting | mutation | EventuallyItsFaces |
| FaceScanNotAskedAgain | a scan, a replaced file | AsksAgain | mutation | EventuallyItsFaces |
| FaceScanDrawnUnchecked | a drawn face, a replaced file | DrawGuard | mutation: the code before 1.8.0 | FacesOfThePicture |
| FaceScanDrawnEarlier | a drawn face, a turn | SendsRevision | mutation: the code before 1.8.0 | BoxesOnThePicture |
| FaceScanDrawnBeforeFirstBuild | a drawn face, a turn, a lost thumbnail | CountsFirstBuild | mutation | BoxesOnThePicture |
| FaceScanTurnedUnchecked | a scan, a turn | Guard | mutation: the code before 1.8.0 | BoxesOnThePicture |
| FaceScanCroppedUnchecked | a scan, a crop | Guard | mutation: the code before 1.8.0 | BoxesOnThePicture |
| FaceScanBoxesNotTurned | a scan, a turn after it | TurnsBoxes | mutation: the code before 1.8.0 | BoxesOnThePicture |
| FaceScanTurnKept | a scan, a turn, a lost thumbnail | ConsumesTurn | mutation | BoxesOnThePicture |
| FaceScanTurnedBySquare | a scan, a turn, only the small thumbnail made | OnlyNewBig | mutation | BoxesOnThePicture |
| FaceScanSizeGuessed | a scan, a lost thumbnail | LeavesUnknown | mutation | BoxesOnThePicture |
| FaceScanModelUnchecked | a scan, a model switch | ModelGuard | mutation: the code before 1.8.0 | CurrentModel |
| FaceScanBoxesReadBefore | two scans | FreshBoxes | mutation: the code before 1.8.0 | OneFacePerPerson |

- Each mutation marked "the code before 1.8.0" was reproduced against that code (`api/tests/faces/test_face_scan_races.py`, `test_face_label_races.py`), by changing the photo from inside the face service's answer. The other mutations are what a check alone would let through, or what a first version of these fixes did; `StopsWaiting`, `ConsumesTurn`, `OnlyNewBig` and `CountsFirstBuild` have a test there too, and `LeavesUnknown` has `test_face_boxes_lost_thumbnail.py`.
- Sizes: `odd` is a photo whose thumbnail is not as high as `BIG_THUMBNAIL_HEIGHT` says (chosen in the first state), `off` a box scaled by a wrong size, which `BoxesOnThePicture` never allows. `adrift` is a box left as it was because an edit was saved or reverted while the old thumbnail was missing and nothing says how big it was. The promises leave such a box out; `LeftAloneOnlyByAnEdit` says nothing else causes one. The box is then where it was before 1.8.0 too, and Rescan Faces finds the face again.
- Assumed: the thumbnail made again is as big as the lost one. It is not when `BIG_THUMBNAIL_HEIGHT` was changed in between, or when a rotation asked for while the thumbnail was missing is written into the file of a picture higher than that: the boxes are then off, as they were before 1.8.0.
- `BoxesOnThePicture` does not look at the moment between a render killed before its commit and its repair: the files are new and the boxes still old until the queue has made the thumbnails again.
- `generate_face_encoding` and `cut_crop` store through the same check as `Store`, on the box they read. Their results are lost, not asked for again at once: Generate Face Embeddings and Scan Faces take every face that has none on their next run.
- Assumed: the repair after such a kill gets through in the end (`GiveUp` needs `~ahead`). If every try of it fails, the photo keeps the new files with the old boxes until its thumbnails are made again.
- Not modelled: a model switched to another and back while one picture is read (the answer of the middle one is kept as the first one's), and `min_face_size`, which applies to the next scan.

## FaceRegions

Promise: a face region read from the file lies on the face when it is saved (`RegionOnTheFace`), also while a rotation is being written into the file, and it is saved in the end (`EventuallyStored`). The file's orientation and `Photo.local_orientation` together are what the user sees; folding the rotation moves it from one to the other in two steps.

| Action | Backend |
|---|---|
| `Rotate` | `apps/backend/api/metadata/photo_writer.py` `_turn` |
| `Claim`, `WriteFile`, `Adopt` | `_fold_rotation_into_file` under the file claim (`apps/backend/api/metadata/file_claim.py`): the file, then `_adopt_written_orientation` (`local_orientation`, a render request) |
| `Load`, `Read`, `Store` | `apps/backend/api/faces/photo_faces.py` `extract_faces`, `read_face_regions`, `_save_scan`: `lock_picture` and, with `ChecksClaim`, `_file_is_free` |

| Config | MaxRotations | MaxFolds | ChecksClaim | Kind | Expected |
|---|---|---|---|---|---|
| FaceRegions | 2 | 2 | TRUE | current code | ok |
| FaceRegionsClaimUnchecked | 2 | 2 | FALSE | mutation | RegionOnTheFace |

- The mutation was reproduced with a real ExifTool (`api/tests/faces/test_face_regions_and_turns.py`): the region read between the two steps was saved a quarter turn off.

## FaceLabels

Promise: a job that looks at faces first and changes them later never deletes the face the user labelled meanwhile (`LabelledFaceStays`), never leaves a suggestion on a labelled face (`LabelledNotSuggested`) and never suggests a person the user said the face is not (`RejectedNotSuggested`). One face was saved twice; a clean-up and a training page run while the user labels and rejects.

| Action | Backend |
|---|---|
| `CleanRead`, `CleanDelete` | `apps/backend/api/faces/deduplicate.py` `deduplicate_faces_of_photos`, `apps/backend/api/faces/turned_faces.py` `_repair_photo`: candidates without a lock, then `apps/backend/api/faces/people.py` `change_faces_of`, which with `CleanAgain` chooses again from the locked rows |
| `TrainRead`, `TrainStore` | `apps/backend/api/faces/classify.py` `classify_face_page`, `store_predictions`: with `TrainAgain` the faces' labels and rejections are read again under the rows' locks |
| `Label`, `Reject` | `apps/backend/api/faces/labels.py` `relabel_faces` with a person, or with `None` |

| Config | CleanAgain | TrainAgain | Checks | Kind | Expected |
|---|---|---|---|---|---|
| FaceLabels | TRUE | TRUE | all three | current code | ok |
| FaceLabelsCleanFirstChoice | FALSE | TRUE | LabelledFaceStays | mutation: the code before 1.8.0 | LabelledFaceStays |
| FaceLabelsTrainFirstRead | TRUE | FALSE | LabelledNotSuggested | mutation: the code before 1.8.0 | LabelledNotSuggested |
| FaceLabelsTrainRejected | TRUE | FALSE | RejectedNotSuggested | mutation: the code before 1.8.0 | RejectedNotSuggested |

## ClusterWrite

Promise: the write step of a face cluster rebuild files every face of a group that is still there (`EveryFaceFiled`) by the label it has when the rebuild commits (`FiledByItsLabel`), and the cluster's mean covers exactly the faces filed under it (`MeanOfItsFaces`), although it reads the group in pages. HDBSCAN put three faces into one group; the user labels and deletes faces while the rebuild runs.

| Action | Backend |
|---|---|
| `Plan` | `apps/backend/api/faces/classify.py` `plan_clusters`: HDBSCAN outside any transaction |
| `Lock` | `create_all_clusters`: the transaction under the clustering lock; with `Locked`, `lock_rebuilt_rows` locks every face the rebuild reads that is still in the library (on SQLite the write transaction holds the database) |
| `Read` | `write_clusters` -> `apps/backend/api/faces/cluster_manager.py` `faces_to_file`: ids and people of the group's faces still there, `PageSize` faces a query (`FACE_PAGE`) |
| `File` | `ClusterManager.try_add_cluster`: `_split_by_person` and `_join_main_person` for a group with a labelled face, `_create_cluster_person` otherwise; the UPDATEs in pages (`_file_faces`) |
| `Sum` | `encoding_sum`: the encodings of the faces filed under the cluster's person, `PageSize` faces a query |
| `Label`, `Delete` | `apps/backend/api/faces/labels.py` `relabel_faces`, a face deleted with its photo |

| Config | Locked | PageSize | Kind | Expected |
|---|---|---|---|---|
| ClusterWrite | TRUE | 1 | current code | ok |
| ClusterWriteOneQuery | TRUE | 3 | current code, a group that fits one page | ok |
| ClusterWriteUnlocked | FALSE | 1 | mutation: pages read without the faces locked | FiledByItsLabel |
| ClusterWriteUnlockedDelete | FALSE | 1 | mutation: pages read without the faces locked | MeanOfItsFaces |

- Since 1.8.0 the write step reads a group's ids and people, and then its encodings, in pages of 2,000 faces instead of loading every face row of the group at once (#3257): the unknown group of a large library held most of its faces, and loading it whole took more memory than a worker may use. The pages are safe because the rebuild holds the locks `lock_rebuilt_rows` takes on every face it reads that is still in the library until it commits; the mutations show what reading in pages would do without them.
- Training reads its faces in pages too since 1.8.0 (`known_encodings`, `unlabelled_pages`); each page of predictions is written under the rows' locks and checked again, which FaceLabels models (`TrainRead`, `TrainStore`).
- Not modelled: a face whose encoding is replaced while the rebuild runs; the face scan holds the photo, not the rebuild's locks.

## FaceCrops

Promise: every crop a face names is on disk (`NamedCropIsThere`), no crop stays without a face (`NoCropWithoutFace`), a face that has none gets one (`FaceGetsItsCrop`), and one face deleted meanwhile does not end the job for the others (`JobGoesOn`). Since 1.9.0 also: what the backfill of the measures stores for a face is the relative size of the box the face has, on the thumbnail it is on, and the sharpness of the crop it names, when its transaction commits (`MeasuredOnItsFace`); what a face keeps is always of its box, its thumbnail and its crop (`MeasuresOfItsFace`), and a turn, an edit and the turned-face repair keep a measured face measured (`MeasuresKept`). The backfill runs as the `measure_faces` upgrade task, once after the update, and as the `measure_faces` command. A face there at the start was found before 1.9.0, with or without a crop; meanwhile a turn, the turned-face repair, an edit and thumbnails made again in another shape each change it once.

| Action | Backend |
|---|---|
| `Write`, `Insert`, `Commit`, `Fail` | `apps/backend/api/faces/photo_faces.py` `save_detected_face` inside `_save_scan`: the crop file, the row with its measures, the commit, or an error that rolls the transaction back and, with `CleansUp`, removes the files it wrote |
| `Cut`, `CutSave` | `cut_crop`: the file, then the row's `image` in one transaction, with `CutChecks` only while the face is there with the same box on the same thumbnail (`lock_picture`, `_faces_at`), else the file is removed and the next Scan Faces cuts it again |
| `Delete` | the face goes; the `post_delete` receiver removes its crop on commit |
| `Turn` | `apps/backend/api/thumbnails/face_turns.py` `turn_face_boxes`: a turn put in place with its thumbnail moves the box and, with `KeepsMeasures`, takes its relative size on the turned thumbnail in the same UPDATE, else empties it; the crop is not cut again |
| `Repair` | `apps/backend/api/faces/turned_faces.py` `_merge`: the box moves on the same thumbnail and, when a crop can be cut, `_replace_crop` gives the face a new crop and removes the old one; with `KeepsMeasures` the face gets the relative size of the new box and the sharpness of the new crop (`_cut`), else they are emptied |
| `Reframe` | `apps/backend/api/editing/faces.py` `place_face_boxes`: an edit saved or reverted that keeps the box where it was, on a thumbnail of another size; with `KeepsMeasures` it takes the box's relative size on that thumbnail, else it empties it |
| `Reshape` | `place_face_boxes` without a geometry edit on either side, the thumbnails made again in another shape (`face_boxes.reshaped`): the box stays where it was and its relative size is emptied |
| `Measure`, `MeasureSize`, `MeasureFace` | `apps/backend/api/faces/measures.py` `measure_faces` (from `measure_faces_job`, the `measure_faces` upgrade task, and the `measure_faces` command) -> `_measure_faces_of`, without a lock: `picture_of`, then `_big_thumbnail_size`, then the row if it is still `unmeasured()`, its box and the crop it names, and that file (`_measures_of`, `_crop_sharpness`: a crop not on disk gives no sharpness) |
| `MeasureSave` | one transaction: with `LocksPicture`, `lock_picture`; then the UPDATE by pk, with `ChecksFace` only while the face has the box and names the crop that were read (`_unchanged`). A face it cannot store keeps its empty measures for the next run |

Constants: `CleansUp`, `CutChecks` (TRUE since 1.8.0), `LocksPicture`, `ChecksFace`, `KeepsMeasures` (TRUE since 1.9.0).

| Config | CleansUp | CutChecks | LocksPicture | ChecksFace | KeepsMeasures | Kind | Expected |
|---|---|---|---|---|---|---|---|
| FaceCrops | TRUE | TRUE | TRUE | TRUE | TRUE | current code | ok |
| FaceCropsKeptAfterRollback | FALSE | TRUE | TRUE | TRUE | TRUE | mutation: the code before 1.8.0 | NoCropWithoutFace |
| FaceCropsCutUnchecked | TRUE | FALSE | TRUE | TRUE | TRUE | mutation: the code before 1.8.0 | JobGoesOn |
| FaceCropsMeasureByPk | TRUE | TRUE | FALSE | FALSE | TRUE | mutation: the backfill updates by pk only | MeasuredOnItsFace |
| FaceCropsMeasurePictureUnchecked | TRUE | TRUE | FALSE | TRUE | TRUE | mutation: the backfill without `lock_picture` | MeasuredOnItsFace |
| FaceCropsMeasureFaceUnchecked | TRUE | TRUE | TRUE | FALSE | TRUE | mutation: the backfill without the box and crop filter | MeasuredOnItsFace |
| FaceCropsMeasuresEmptied | TRUE | TRUE | TRUE | TRUE | FALSE | mutation: a turn, an edit and the repair empty the measures they could take (the first version of the 1.9.0 change) | MeasuresKept |

- The backfill needs both checks. By pk only, and without `lock_picture`: the size of the thumbnail is read, the thumbnails are made again in another shape, which empties the face's relative size and leaves its box, and the row is then read with that box, which the box filter accepts; only `lock_picture` sees that the size is of the thumbnail before. A turn or an edit no longer shows this, since each stores the relative size itself and the backfill then skips the face. Without the box and crop filter: the row and its crop are read, and the turned-face repair moves the box and replaces the crop on the same thumbnail, which `lock_picture` does not see; the old box's size and the old crop's sharpness would be stored over the new ones.
- The crop filter keeps nothing the box filter does not already keep: in the model a crop changes only from none (`CutSave`, and a face without a crop gets no sharpness) or together with its box (`Repair`).
- `MeasuresOfItsFace` checks every state: a turn, an edit and the repair store the relative size of the box they write on the thumbnail it is on, in the same UPDATE, and a new crop's sharpness with the crop. `MeasuresKept` leaves out thumbnails made again in another shape: their boxes stay where they were, no longer on the faces, and their relative size stays empty.
- Not modelled: a box a turn or an edit places wholly outside the thumbnail gets no relative size (`box_in_picture`), and a crop the repair cuts that cannot be decoded gets no sharpness.
- Not modelled: a worker killed between writing the crop and the commit leaves a crop no face names.
- Not modelled: a face the backfill leaves keeps its empty measures until the command is run (the job's result and the command count the faces left), a missing crop file is skipped without a warning, the faces of later video frames get no relative size (their frame is gone), and two runs at once store the same values.

## FaceLockOrder

Promise: the transactions that change a photo's faces never wait on each other in a circle (`CHECK_DEADLOCK TRUE`) and all finish (`EventuallyFinished`), and one that deletes faces holds everyone it has to count again (`RecountsEveryone`). It is the lock order of PersonLocks with the Photo row in front: Photo, then people, then faces, each in pk order. One photo with two faces, one of them of A; the cover of A is another photo. PostgreSQL checks the foreign keys of a row again when a transaction updates it a second time, so a person written twice also takes a share lock on the cover photo.

| Transaction | Backend |
|---|---|
| `R` | `apps/backend/api/directory_watcher/file_handlers.py` `rekey_replaced_file` -> `_discard_faces`: the Photo FOR UPDATE, then `apps/backend/api/faces/people.py` `lock_people_and_faces` |
| `D` | `people.py` `change_faces_of` (Deduplicate Faces, the turned-face repair): the same with the Photo FOR NO KEY UPDATE |
| `L1`, `L2` | `apps/backend/api/faces/labels.py` `relabel_faces` |
| `T` | `apps/backend/api/faces/classify.py` `store_predictions` |
| `S` | `apps/backend/api/faces/photo_faces.py` `_save_scan` of a file that names A twice, then `apps/backend/api/models/person.py` `recount_people` |
| `M` | `apps/backend/api/faces/merge.py` `merge_people`, which keeps A |
| `K` | `rekey_replaced_file` of the cover photo of A |
| `P` | a finished thumbnail, `apps/backend/api/thumbnails/render.py` |
| `C` | `person.py` `recount_people` -> `_choose_cover` in a transaction that holds the person, and `_choose_cover_later` after its commit |
| `U` | `apps/backend/api/serializers/person.py` `PersonSerializer.update` with a cover |

Constants (TRUE since 1.8.0): `RekeyPeopleFirst`, `GivesBack` (`lock_people_and_faces` rolls a savepoint back and starts again when a label was committed while it waited), `CoverSkips` (a default cover is picked among the photos nobody has locked), `ChosenPhotoFirst`, `WritesOnce` (one UPDATE per person, the count and the cover together, and one per face of a merge), `IndexesLater` (a merge adds missing search rows after its commit), `CoverLater` (a person all of whose photos are locked gets the cover after the commit, photo first; `HasACover`).

| Config | Txs | Changed constant | Kind | Expected |
|---|---|---|---|---|
| FaceLockOrderLabels | {R, D, L1, L2} | | current code | ok |
| FaceLockOrderTraining | {R, S, T, L1} | | current code | ok |
| FaceLockOrderCovers | {R, C, U, P} | | current code | ok |
| FaceLockOrderCoverPhotos | {K, S, M, C} | | current code | ok |
| FaceLockOrderMerge | {R, K, M, L1} | | current code | ok |
| FaceLockOrderRekeyFacesFirst | {R, T} | RekeyPeopleFirst | mutation: the code before 1.8.0 | deadlock |
| FaceLockOrderKeepsLocks | {D, L1, L2} | GivesBack | mutation | deadlock |
| FaceLockOrderCoverWaits | {R, C} | CoverSkips | mutation: the code before 1.8.0 | deadlock |
| FaceLockOrderChosenPersonFirst | {R, U} | ChosenPhotoFirst | mutation: the code before 1.8.0 | deadlock |
| FaceLockOrderNamedTwice | {K, S} | WritesOnce | mutation | deadlock |
| FaceLockOrderMergeCountsTwice | {K, M} | WritesOnce | mutation: the code before 1.8.0 | deadlock |
| FaceLockOrderMergeIndexes | {R, M} | IndexesLater | mutation: the code before 1.8.0 | deadlock |
| FaceLockOrderMergeSuggestedTwice | {R, M} | WritesOnce | mutation: the code before 1.8.0 | deadlock |
| FaceLockOrderNoCover | {P, C} | CoverLater | mutation | HasACover |

- The mutations that are the code before 1.8.0 deadlocked on PostgreSQL 17 as well (`api/tests/faces/test_face_races_postgres.py`).
- `index_missing_photos`, which runs after the commit of `M`, locks the photos still there and then writes their search rows; it holds no person, so it is not a transaction of this model. A photo deleted meanwhile is left out.
- Setting the recipients of a person and deleting an account also lock accounts. They are the transactions `people` and `owner` of sharing/AccountLocks, with a replaced file, a person delete and a clustering.
- Not modelled: a re-key of one file that two photos of the same owner hold, which takes the second photo's people after the first one's faces.
- Not modelled: the face list's **Newest first** order (`order_by=newest`, #3000) only changes the `ORDER BY` of a read in `FaceListView.get_queryset`; it writes nothing and takes no lock, so no step or interleaving of the models changes. `test_face_list_order_by_newest` pins the order, undated photos last.
