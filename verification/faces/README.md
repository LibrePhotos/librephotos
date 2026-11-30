# faces

TLA+ models of shared-album membership changes, duplicate resolving, person creation by name, and a person merge racing a face label.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at a1779aa48; DuplicateResolve at 94bd69a5e plus the fix of 1.8.0 (`fix/race-dup-resolve`); PersonGetOrCreate at a03479725 plus the unique constraint of 1.8.0 (`fix/race-people`).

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

Promise: every person's `face_count` matches its faces once nobody is writing (also when only the label request's 200 is counted), a label the request reported as saved holds (a merge moves it along to the target), and a committed merge leaves every face of the source that nobody relabelled on the target. A merge of S into T (one transaction) races a face label from another tab (autocommit; the project has no `ATOMIC_REQUESTS`). Faces f1 and f2 start on S, f3 is unknown; the label request labels any face as any person.

| Action | Backend |
|---|---|
| `MBegin` | `apps/backend/api/faces/merge.py` `merge_people`, `transaction.atomic()`; with `Fix`, `Person.objects.select_for_update().get(pk=source)` first |
| `MLoad` | `apps/backend/api/faces/labels.py` `relabel_faces`: `list(faces.owned_by(user).filter(person=source))` |
| `MUpdate` | `relabel_faces`: `Face.objects.bulk_update(loaded, ["person", ...])` by pk; with `Fix`, `filter(pk__in=loaded, person=source).update(...)` |
| `MCountS`, `MSaveS`, `MCountT`, `MSaveT` | `labels.py` `_refresh_people` -> `apps/backend/api/models/person.py` `Person._calculate_face_count`: COUNT, then `save()` |
| `MDelete` | `source.delete()`: the collector's SET_NULL UPDATE on the faces still on S, then the DELETE; with `Fix`, those faces are moved to T first |
| `MCommit` | the merge's commit |
| `MRecountT` | `Fix` only: one recount statement for T after the commit |
| `MCrash` | the request is killed or errors inside the transaction: everything rolls back |
| `LLoad` | `apps/backend/api/views/faces.py` `SetFacePersonLabel` -> `get_or_create_person` finds P, `relabel_faces` loads the face |
| `LUpdate` | `relabel_faces`: `Face.objects.bulk_update([X], ...)`; blocks on the merge's row lock (Postgres) or write lock (SQLite); the FK check fails once P is deleted (an `IntegrityError`, a 500) |
| `LCount`, `LSave` | `_refresh_people` -> `_calculate_face_count` per person, `save(update_fields=["face_count", ...])`; a person deleted meanwhile makes the save fail |
| `LRecount` | `Fix` only: one recount statement per person |
| `LCrash` | the label request is killed between two autocommit statements |

Constants: `DB` (`"pg"`: READ COMMITTED with row locks, `"sqlite"`: BEGIN IMMEDIATE, the merge holds the write lock from begin to commit), `Fix` (the proposed fix described in the actions above).

Every config checks `CountsRight`, `CountsRightWhenOk`, `LabelKept` and `NoFaceLost`.

| Config | DB | Fix | Kind | Expected | Finding |
|---|---|---|---|---|---|
| PersonMergePg | "pg" | FALSE | current code | LabelKept | #17 |
| PersonMergeSqlite | "sqlite" | FALSE | current code | CountsRight | #17 |
| PersonMergeFixedPg | "pg" | TRUE | fixed model | ok | |
| PersonMergeFixedSqlite | "sqlite" | TRUE | fixed model | ok | |

- #17: a merge racing a label loses a `face_count` update, silently drops the label on Postgres, or answers 500. The checker reports the first property it finds broken: `LabelKept` on Postgres, `CountsRight` on SQLite.
