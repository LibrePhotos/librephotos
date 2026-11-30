---
title: "One photo per file"
description: "How the scan groups files into photos when two tasks or a killed task meet one file"
sidebar_position: 11
---

<Since version="1.8.0" />

A user has at most one photo per main file. The scan builds photos in two phases (`apps/backend/api/directory_watcher/file_handlers.py`): `create_file_record` makes the `File` row of each path, and `group_files_into_photo` finds or makes the photo of a file group. `File` rows are keyed by content hash, so two exact copies in one folder (`IMG_1.jpg` and `IMG_1 (1).jpg`) are two file groups with one `File` row, and two workers can group them at the same time.

## Finding or making the photo

`_photo_for_group` does it in one transaction:

1. It locks the `File` row of the group's main file (`_lock_file_row`, `select_for_update(no_key=True)`).
2. It looks for the photo (`_group_photo`): one whose main file is the group's, then one holding any of the group's media files as its main file or a variant, then one with the same image hash that is not removed. Sidecars are left out of the match, because byte-identical XMPs of two photos share one `File` row. A photo whose main file is the group's wins, so a RAW uploaded before its JPEG does not make a second photo of the JPEG; the repair job merges the rest. The image hash finds the user's own copy of bytes whose `File` row carries another user's salt (a path that user scanned first).
3. It adopts the files into that photo (`_adopt_files_into_photo`), or inserts a new photo with its main file set and adds its files (`_insert_photo`).

A second task for the same file waits on the lock and then finds the first task's photo. On PostgreSQL the lock is a row lock and the lookup is a statement after it, so under READ COMMITTED it sees what the first task committed. On SQLite `select_for_update` does nothing, and the transaction is `IMMEDIATE`, so it holds the write lock from its start and the two never interleave. A worker killed inside the transaction leaves nothing behind: the insert and the file links roll back together, and the retried task starts over. The edit of a photo whose main file changed follows it (`renditions.follow_main_file`) after the transaction, so no render runs under the lock.

`create_new_image` (uploads, Nextcloud) does the same for one file in `_photo_for_file`: under the lock, an existing photo of the file is returned instead of a second one.

The unique constraint `one_photo_per_main_file` on `Photo (owner, main_file)` backs the lock. Both functions catch an `IntegrityError` once and run again, which then finds the other writer's photo. The writers that move a main file without the lock skip a file that is the main file of another of the owner's photos (`free_for_main` in `apps/backend/api/photos/files.py`): the stand-in for a gone main file and the repair of RAW-only photos pass over it, and `POST /api/photos/{image_hash}/main-file/` answers `409` `main_file_of_another_photo`.

Up to 1.7.0 the lookups, the insert, `files.add` and the main-file save were separate statements in autocommit. Two tasks could both find nothing and each insert a photo, and a kill after the insert left a photo without a main file, which `missing()` lists and nothing showed. A retried task found that photo by its image hash and adopted the file without setting the main file. `_adopt_files_into_photo` now sets the main file of a photo that has none (and is not removed), so such a photo is repaired the next time its file is scanned.

Two `File` rows for the same bytes (a path another user scanned first, and the user's own copy) are two locks, so two tasks for them are not serialized; that case needs two users scanning overlapping folders and stays as before.

## The migration

`0263_one_photo_per_main_file` merges the photos that share a main file before it adds the constraint, as `0159` did for repeated Nextcloud scans. The kept photo is the one not in the trash, then the one with an edit, then the one with the most metadata edits, then the oldest, then the lowest id. It keeps its own values and takes the highest rating, public if any copy was public, every album, event, tag, Thing, share, like, stack and duplicate group link, the one-to-one rows it lacks (edit, caption, OCR text, public link) and the faces (a face at the box of one of its own is dropped, the labelled one winning). Counts are recomputed, a stack or duplicate group left with one photo is removed, and each dropped photo gets a tombstone for the sync clients.

## Tests and model

- `apps/backend/api/tests/scanning/test_one_photo_per_file.py`: a second task between the lookup and the insert, a photo inserted meanwhile, a kill after the insert, a photo left without a main file, the constraint, `create_new_image` for an exact copy, and the stand-in and repair skipping another photo's main file.
- `apps/backend/api/tests/scanning/test_group_files_lock_postgres.py`: on PostgreSQL, a second task blocks on the `File` row (`pg_blocking_pids`) and takes the first task's photo.
- `apps/backend/api/tests/migrations/test_migration_0263_one_photo_per_main_file.py`: the merge.
- `verification/scanning/GroupRace.tla`: the configurations of the current code pass; the code before the fix fails `OnePhotoPerFile` and `NoStuckPhoto`, and the lock and the adopt fix each fail without the other.
