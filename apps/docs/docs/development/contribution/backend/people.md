---
title: "People: one per name"
description: "Why a person's name is unique per owner and kind, and how 0265 merged the duplicates"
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
