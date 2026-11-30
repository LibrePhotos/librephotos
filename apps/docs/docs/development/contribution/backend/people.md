---
title: "People: names and locks"
description: "Why a person's name is unique per owner and kind, how 0265 merged the duplicates, and the lock order of people and faces"
sidebar_position: 14
---

<Since version="1.8.0" /> A person is found by its name. `get_or_create_person` (`apps/backend/api/models/person.py`) looks one up by owner, kind and name and creates it when there is none; a face label (`SetFacePersonLabel`), a drawn face (`AddFaceView`), the face regions a scan reads (`api/faces/photo_faces.py`) and the clustering's "Unknown NNN" (`api/faces/cluster_manager.py`) all go through it. Django's `get_or_create` is a lookup, then an insert, then on `IntegrityError` a lookup again, so it is only safe with a unique constraint behind it. The model is `verification/faces/PersonGetOrCreate.tla`.

## The constraint

`unique_person_name_per_owner_and_kind` on `Person` (`cluster_owner`, `kind`, `name`), for people with an owner. It is per user: two users may each have an "Anna". It is per kind: a named person and a cluster person may share a name, as the clustering's "Unknown NNN" never collides with a person someone named so. A person without an owner (a legacy row) is not covered.

Two callers that miss the lookup at once both insert; the second insert fails on the constraint and its `get_or_create` finds the first one's person. On PostgreSQL the second insert waits for the first one's transaction and fails once it commits; on SQLite the inserts run one after the other under `BEGIN IMMEDIATE`. Either way there is one person, and no later lookup raises `MultipleObjectsReturned`.

`PATCH /api/persons/<id>/` with a `newPersonName` that another of the owner's people of the same kind has answers `400` with the code `unique` on `newPersonName`, as a taken group name does. The field validator (`FreePersonName`) checks first; a rename racing a create hits the constraint, which answers the same `400` and code, without the field. The rename saves only the changed columns (`save(update_fields=...)`).

## Migration 0265

`0265_unique_person_name` merges the people a race already made, per owner, kind and name, before the constraint goes on, as **Merge into** does. The kept person is the one shared with someone, then the one with the most faces labelled as it, then the lowest id. It keeps its own name, cover, birth date, shares, share decisions, first-share date and sharing switches, and takes a cover or a birth date from the others only when it has none. It takes:

- their faces, labelled and suggested (`person`, `cluster_person`, `classification_person`), and their clusters;
- their groups;
- the "not this person" of their faces; a face labelled as the kept person drops its "not this person" of it.

The others' shares and share decisions go with them, as in **Merge into**: moving them would show the users they were shared with the kept person's photos, places and people, which its owner never shared with them. A share set only on one of the others has to be made again on the kept person.

Its face count is recomputed, and each merged person gets a tombstone (`DeletionLog`) for the sync clients. The tests are in `apps/backend/api/tests/migrations/test_migration_0265_unique_person_name.py` and `apps/backend/api/tests/faces/test_person_unique_name.py`.

## Lock order

<Since version="1.8.0" /> A merge, a face label, a training page, a clustering and a person delete all write people and faces at once. On PostgreSQL (READ COMMITTED) they take their row locks in one order, so none of them waits on another in a circle. The model is `verification/faces/PersonLocks.tla`.

1. **Photo rows.** None of these transactions lock a photo. A photo removal (journal, then Photo, then stacks, groups and File), a scan (Photo, then File) and a duplicate resolve (Photo rows in pk order) touch people only through Django's collector, which clears a person's cover (a Person row) before it deletes the faces: Photo, then Person, then Face.
2. **The user's clustering lock** (`lock_clustering`, the user's `UploadFollowupState` row), before any Person row. `record_face_label` runs once the labelling commits (`transaction.on_commit`), so no transaction holding people or faces waits for that row.
3. **Person rows, in pk order.** A transaction that writes a reference to a person (a label, a prediction, a restored label, a "not this person"), or recounts one, takes `Person.objects.filter(...).lock_for_update()` (`FOR NO KEY UPDATE`) first, scoped to the requester's people where a request names them. A delete takes `lock_for_delete()` (`FOR UPDATE`) through `delete_people` (`apps/backend/api/faces/people.py`).
4. **Face rows, in pk order** (`select_for_update(no_key=True)`), every face the transaction will write, before its first UPDATE: `lock_faces_of` locks every face whose `person`, `cluster_person` or `classification_person` is one of the people, and a cluster rebuild's `lock_rebuilt_rows` also the faces in the user's clusters and the faces it clusters, so a merge's suggestion UPDATEs, a rebuild's writes and Django's collector (which sets the faces to `NULL` in field order, not pk order) only touch rows already locked.
5. **Counts and search captions.** A label recounts after its commit; each recount takes its own person lock (`_calculate_face_count`, `refresh_person_face_counts`). A merge recounts inside its transaction, under the source and target locks it already holds, and rebuilds the search captions (`PhotoSearch` rows) there too: a `PhotoSearch` row is the last lock in any of these transactions, and a caption write (`PhotoCaption.set_captions`: the `PhotoCaption` row, then the `PhotoSearch` row) never waits for a person or a face. The face tags are written to the files after the commit, through the per-photo file claim (queued on commit for a merge). Tag locks are not part of these transactions.

`FOR NO KEY UPDATE` does not conflict with the `FOR KEY SHARE` that an insert or an FK check takes on the person it references, so a scan saving a new face of a person never waits on a label. `FOR UPDATE` does, which is why a delete takes it first and holds nothing else while it waits.

On SQLite `select_for_update` does nothing, and each of these transactions runs under `BEGIN IMMEDIATE`, one after the other.

### What each writer does

- **Label** (`relabel_faces`, `apps/backend/api/faces/labels.py`). One transaction locks the new person, then the faces, so the person a face had is the one it loses. Sending faces to unknown locks the faces' people instead and records "not this person" only for the people it locked. When the new person was merged away or deleted meanwhile, `relabel_faces` raises `PersonGoneError`, and the label view names a new person of that name: a label names a person by name, so this is what labelling right after the merge gives too. The counts and covers are refreshed after the commit.
- **Merge** (`merge_people`, `apps/backend/api/faces/merge.py`). It locks the source and the target first, then every face referencing the source (`lock_faces_of`), and moves the faces it locked; a face labelled meanwhile keeps its new label. Before the delete, it takes the source `FOR UPDATE`, which waits for every statement still referencing it, locks the faces again, and moves the faces that got the source in the meantime, such as a scan's new face, to the target. A merge of a person deleted meanwhile is a `404`.
- **Scan.** A scan saving a face of a person that a merge or a delete removes meanwhile fails that face's insert on the foreign key; `extract_faces` runs the photo once more, and `save_detected_face` deletes the crop of the face that failed to save.
- **Training** (`store_predictions`, `apps/backend/api/faces/classify.py`). Each page locks the people it predicts and leaves out the ones that are gone, then locks the page's faces and writes. A person deleted while training runs leaves those predictions empty instead of failing the job.
- **Clustering** (`create_all_clusters`). Under the clustering lock, `lock_rebuilt_rows` takes the cluster people `FOR UPDATE`, then, in one pk-ordered statement, every face it will write: the faces in the user's clusters, the faces it clusters (`for_recognition`) and the faces referencing a cluster person. Only then do `delete_clustered_people`, `delete_clusters` and `write_clusters` run, so the collector's `NULL`s and the new clusters touch rows already locked. A rebuild that planned before a newer one committed (the recorded watermark is above its own, and a face between the two exists) changes nothing. `record_clustering` keeps the greater watermark, so neither the watermark nor the clusters go back to an older plan. Cluster people are deleted through `delete_people`.
- **Person delete** (`DELETE /api/persons/<id>/`): `delete_people` locks the people `FOR UPDATE`, then every face referencing them in pk order, then lets the collector run.

The tests are `apps/backend/api/tests/faces/test_person_races.py` (forced interleavings, on SQLite) and `apps/backend/api/tests/faces/test_person_locks_postgres.py` (two connections; each checks with `pg_blocking_pids` that the second writer waits for the first).
