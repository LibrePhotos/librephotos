# faces

TLA+ models of shared-album membership changes, duplicate resolving, person creation by name, a person merge racing a face label, and the lock order of people and faces.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at a1779aa48; DuplicateResolve at 94bd69a5e plus the fix of 1.8.0 (`fix/race-dup-resolve`); PersonGetOrCreate at a03479725 plus the unique constraint of 1.8.0 (`fix/race-people`); PersonMerge and PersonLocks at a03479725 plus the lock order of 1.8.0 (`fix/race-people-locks`).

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
| `Lock` | `apps/backend/api/models/duplicate.py` `Duplicate.resolve` -> `_lock`: with `Fix`, `select_for_update(no_key=True)` (FOR NO KEY UPDATE) of the group's photo rows in pk order, then of the group row; without it, the group row only |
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

Promise: at most one Person per owner, kind and name, so no later lookup raises `MultipleObjectsReturned`. Concurrent callers of `get_or_create_person`: scan-face chunks on several workers saving XMP face regions with the same name, upload imports, and face-label requests from browser tabs, none in an outer transaction. Django's `get_or_create` is a `get()`, then a `create()` in its own `atomic()`, then on `IntegrityError` a `get()` again; on SQLite, BEGIN IMMEDIATE serializes the creates, not the get-then-create. Since 1.8.0 the unique constraint `unique_person_name_per_owner_and_kind` on `(cluster_owner, kind, name)` (migration 0265, for people with an owner) makes the second create fail, and a rename to a taken name answers 400.

| Action | Backend |
|---|---|
| `Get` | `apps/backend/api/models/person.py` `get_or_create_person` -> `Person.objects.get_or_create`: the `get(name=..., cluster_owner=..., kind=...)` |
| `Create` | the `create()` in its own `atomic()`; with `Unique`, an `IntegrityError` sends the caller back to `Get` |
| `Crash` | a worker killed between the get and the create |
| `Later` | a later request with the same name (the next photo, the next label) by a caller that got a person |
| `Rename` | `PATCH /api/persons/<id>/` -> `apps/backend/api/serializers/person.py` `PersonSerializer.update` renaming another person to the name: `save(update_fields=["name"])` in one `atomic()`; with `Unique`, the `IntegrityError` is a 400 (`unique`) and nothing changes (the serializer's `validate` refuses a taken name first; the constraint covers a rename racing a create) |

Callers: `apps/backend/api/faces/photo_faces.py` `_save_new_faces` -> `_get_or_create_named_person` (chunks fanned out by `apps/backend/api/jobs/queue.py` `enqueue_group`), `apps/backend/api/views/faces.py` `SetFacePersonLabel` and `AddFaceView`, `apps/backend/api/faces/cluster_manager.py` `_create_cluster_person`.

Constants: `Callers`, `Unique` (the unique constraint since 1.8.0; FALSE is the code before it), `Retry` (`get_or_create`'s lookup after a create that failed on the constraint; FALSE is the mutation where the `IntegrityError` reaches the caller).

Every config uses `Callers = {"w1", "w2", "w3"}` and checks `AtMostOnePerson`, `NoMultipleObjectsReturned` and `EveryCallerGotAPerson` (a caller that finished found or created a person).

| Config | Unique | Retry | Kind | Expected | Finding |
|---|---|---|---|---|---|
| PersonGetOrCreate | TRUE | TRUE | current code | ok | |
| PersonGetOrCreateUnconstrained | FALSE | TRUE | mutation: the code before 1.8.0 | AtMostOnePerson | #11 |
| PersonGetOrCreateNoRetry | TRUE | FALSE | mutation: the constraint without the lookup after it | EveryCallerGotAPerson | |

- #11 (fixed in 1.8.0): two concurrent callers both missed in `get()` and both created, so two people shared a name; every later `get()` raised `MultipleObjectsReturned` in the scan and the label views. Migration 0265 merges the people a race already made before the constraint goes on (`apps/docs/docs/development/contribution/backend/people.md`).

## PersonMerge

Promise: every person's `face_count` matches its faces once nobody is writing (also when only the label request's 200 is counted), a label the request reported as saved holds (a merge moves it along to the target), and a committed merge leaves every face of the source that nobody relabelled on the target. A merge of S into T (one transaction) races a face label from another tab. Faces f1 and f2 start on S, f3 is unknown; the label request labels any face as any person.

| Action | Backend |
|---|---|
| `MBegin` | `apps/backend/api/faces/merge.py` `merge_people`, `transaction.atomic()`; with `Fix`, `lock_for_update()` of S and T (FOR NO KEY UPDATE in pk order), held to the commit |
| `MLoad`, `MUpdate` | `apps/backend/api/faces/labels.py` `relabel_faces`: the faces of S; with `Fix`, `select_for_update(no_key=True)` in pk order, so Postgres re-checks `person = S` on the latest committed row and only those move; without it a `list()` and a `bulk_update` by pk |
| `MCountS`, `MSaveS`, `MCountT`, `MSaveT` | `labels.py` `_refresh_people` -> `apps/backend/api/models/person.py` `Person._calculate_face_count`: COUNT, then `save()`; with `Fix` under the person locks the merge holds |
| `MDelete` | the end of `merge_people`: with `Fix`, `lock_for_delete()` of S (FOR UPDATE, waits for every statement still referencing it), a second `relabel_faces` of the faces that got S meanwhile, then `source.delete()`; without it the collector's SET_NULL UPDATE on the faces still on S, then the DELETE |
| `MRecountT` | `Fix` only: the second `relabel_faces` recounts T inside the transaction |
| `MCommit` | the merge's commit |
| `MCrash` | the request is killed or errors inside the transaction: everything rolls back |
| `LLoad`, `LUpdate` | `apps/backend/api/views/faces.py` `SetFacePersonLabel` -> `relabel_faces`; with `Fix`, one transaction: `lock_for_update()` of P (waits for a merge holding it; a P gone meanwhile is a `PersonGoneError`, after which the view names a new person of that name), then X (`select_for_update`), then the update; without it the load and the `bulk_update` are separate autocommit statements; the FK check fails once P is deleted (an `IntegrityError`, a 500) |
| `LCount`, `LSave` | without `Fix`: `_refresh_people` -> `_calculate_face_count` per person, `save(update_fields=["face_count", ...])`; a person deleted meanwhile makes the save fail |
| `LRecount` | `Fix` only: `_refresh_people` after the commit; per person `lock_for_update()`, then count and save in one transaction |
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

## PersonLocks

Promise: no transaction fails on a person deleted under it, nothing committed references a deleted person, and the writers of people and faces never wait on each other in a circle (`CHECK_DEADLOCK TRUE`). It checks the lock order of `apps/docs/docs/development/contribution/backend/people.md` on Postgres: Person rows first, in pk order, then Face rows in pk order. One person A and two faces: the suggested face (`SuggestedFace`) is suggested as A and is a cluster person U's suggestion; the other is labelled A (`person`) and in one of the user's clusters. Up to three of these transactions:

| Transaction | Backend |
|---|---|
| `T` (`TRead`, `TLockP`, `TLockF1`, `TLockF2`, `TWrite`, `TCommit`) | `apps/backend/api/faces/classify.py` `classify_face_page`: `predicted_persons()` before the page, then `store_predictions`: with `TrainLocks`, `lock_for_update()` of the predicted people (a person gone is left out), the faces in pk order, `bulk_update`. The page has `TrainPage` faces and predicts `TrainTarget` (A or another person) |
| `D` (`DLockP`, `DNullA`, `DNullB`, `DDelete`, `DCommit`) | `apps/backend/api/faces/people.py` `delete_people` (`PersonViewSet.perform_destroy`, `classify.delete_clustered_people`): with `DeleteLocksFirst`, `lock_for_delete()`, then `lock_faces_of` (every face referencing A, in pk order); then Django's collector: the SET_NULL UPDATEs (the `person` column first, so face 2 before face 1), the fast delete of the rejection rows, the DELETE |
| `L` (`LLockP`, `LLockF`, `LReject`, `LCommit`) | `apps/backend/api/faces/labels.py` `relabel_faces` sending face 1 to unknown: with `LabelLocksPeople`, `lock_for_update()` of the faces' people, then the faces, then `record_rejections(among=locked)`; without it the face first and the rejection insert with only its FK check |
| `M` (`MLockP`, `MLockF1`, `MLockF2`, `MRelabel`, `MSuggest`, `MUpgrade`, `MCommit`) | `apps/backend/api/faces/merge.py` `merge_people` of A: `lock_for_update()` of source and target; with `MergeLocksFaces`, `lock_faces_of([source])`; `relabel_faces` moves the labelled face, the suggestion UPDATE moves the suggested face, then `lock_for_delete()` and `source.delete()` |
| `C` (`CStart`, `CLockF2`, `CDeletePeople`, `CDeleteClusters`, `CCommit`) | `apps/backend/api/faces/classify.py` `create_all_clusters` under the clustering lock: with `ClusterLocksFaces`, `lock_rebuilt_rows` (the cluster people FOR UPDATE, then every face in the user's clusters, recognised, or referencing them, in pk order); then `delete_clustered_people` (the collector sets the suggested face's `cluster_person` to NULL), `delete_clusters` (the labelled face's `cluster`), `write_clusters` |

Lock modes: `KS` (FOR KEY SHARE: an FK check or an insert referencing A), `NK` (FOR NO KEY UPDATE), `FU` (FOR UPDATE). `FU` conflicts with every mode, `NK` with `NK` and `FU`, `KS` only with `FU`. A face row lock is exclusive.

Every config checks `TypeOK`, `NoForeignKeyError` and `NoDanglingReference`, and deadlocks.

| Config | Txs | TrainLocks | DeleteLocksFirst | LabelLocksPeople | MergeLocksFaces | ClusterLocksFaces | TrainTarget | TrainPage | SuggestedFace | Kind | Expected | Finding |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| PersonLocks | {T, D, L} | TRUE | TRUE | TRUE | TRUE | TRUE | A | 2 | 1 | current code | ok | |
| PersonLocksMerge | {T, M, L} | TRUE | TRUE | TRUE | TRUE | TRUE | Z | 2 | 1 | current code | ok | |
| PersonLocksMergePredicted | {T, M, L} | TRUE | TRUE | TRUE | TRUE | TRUE | A | 2 | 1 | current code | ok | |
| PersonLocksCluster | {T, M, C} | TRUE | TRUE | TRUE | TRUE | TRUE | Z | 2 | 2 | current code | ok | |
| PersonLocksClusterLabelledFirst | {L, M, C} | TRUE | TRUE | TRUE | TRUE | TRUE | Z | 2 | 1 | current code | ok | |
| PersonLocksTrainUnlocked | {T, D} | FALSE | FALSE | TRUE | TRUE | TRUE | A | 1 | 1 | mutation: the code before 1.8.0 | NoForeignKeyError | #23 |
| PersonLocksDeleteUnlocked | {T, D} | TRUE | FALSE | TRUE | TRUE | TRUE | A | 2 | 1 | mutation: a plain `delete()` | deadlock | |
| PersonLocksLabelUnlocked | {L, D} | TRUE | TRUE | FALSE | TRUE | TRUE | A | 2 | 1 | mutation: the face before its people | deadlock | |
| PersonLocksMergeUnordered | {T, M} | TRUE | TRUE | TRUE | FALSE | TRUE | Z | 2 | 1 | mutation: the merge locking only the labelled faces | deadlock | |
| PersonLocksClusterTwoBatches | {M, C} | TRUE | TRUE | TRUE | TRUE | FALSE | Z | 2 | 2 | mutation: the rebuild locking faces in its two deletes | deadlock | |

- #23 (fixed in 1.8.0): a training page wrote a prediction of a person deleted after it read the people, and the job failed on the foreign key. With a page of two faces the code before 1.8.0 can also deadlock with the collector, which takes face 2 first; the one-face page shows the foreign-key failure.
- The deadlock mutations show why every transaction that writes a person reference locks the people first and then every face it will write, in pk order: a training page against a plain delete, a label that takes the face first against a delete, a merge that took the labelled faces in `relabel_faces` and the suggested face only in its later UPDATE against a training page of both, and a cluster rebuild that took the suggested face in `delete_clustered_people` and the clustered face only in `delete_clusters` against a merge (both found on Postgres 17 in review). The rebuild's deadlock needs the labelled face to have the lower id (`SuggestedFace = 2`).
- Not modelled: `turned_faces._merge` and the scan's face inserts. The first takes the Person rows (cover, count) before it deletes a Face, which is the same order; the second inserts new Face rows, which nobody else can wait on, and takes only `KS` on the person.
