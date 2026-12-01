---
title: "Thumbnails, ML results, the similarity index and archives under concurrent work"
description: "How a rotation, the OCR and search embedding jobs, the similarity index rebuild and the download archives stay consistent when work interleaves"
sidebar_position: 11
---

<Since version="1.8.0" />

## Rotation and its thumbnails

The web lightbox sends one `POST /api/photosedit/rotate/` per click without waiting, so two turns of one photo can run at once. `rotate_photo` (`api/metadata/photo_writer.py`) turns an unedited photo in `_turn_and_render`: in one `transaction.atomic()` it locks the Photo row (`select_for_update`), composes the turn on the `local_orientation` it reads under the lock, saves it, swaps the shown size from the stored width and height, and makes the thumbnails again. The second click waits for the first one's commit, so it turns the photo further and renders after it. On SQLite the IMMEDIATE transaction serializes the two requests the same way.

Up to 1.7.0 nothing was locked: two clicks that loaded the photo before either saved lost a turn, and a second click that arrived while the first rendered left the grid square showing a different turn than the big thumbnail (`regenerate_thumbnails` makes only the files that are missing).

A photo with an edit is turned inside its recipe (`rotate_edit`, see [the editor](../../../user-guide/editing-photos.md)) and does not take this path.

## OCR text, search embeddings and categories

The OCR job (`_run_ocr_for_photo` in `api/directory_watcher/processing_jobs.py`) and the search embedding job (`store_clip_embeddings` in `api/search/embedding_jobs.py`) load a photo, send its picture to a sidecar and store the answer. A rescan that finds a different picture in the file meanwhile gives the photo a new `image_hash` and drops its text and embedding in one transaction. The answer is stored only when the photo still has the `image_hash` it was loaded with:

- OCR checks it in `transaction.atomic()` with the Photo row locked (`_still_the_loaded_picture`), then writes the `PhotoOcr` row and the document category;
- the embedding is one conditional UPDATE on `pk` and the loaded `image_hash` (`_store_embedding`), and the Things of that run are filed only when it stored.

An answer for the replaced picture is dropped, and the photo is picked again by the next run because it has no text or embedding.

A category the user set (`category_source="user"`) stays as they set it. `_derive_is_document` and Classify Media (`_write_category_flags`) write the flags with an UPDATE that skips such rows, so a correction made while the job ran is not overwritten by a value computed from the row it loaded before.

Up to 1.7.0 the text and embedding of the old picture stuck to the new one for good, and OCR or Classify Media could overwrite a category the user set during the run.

## Similarity index rebuild

A rebuild of a user's similarity index is a session in the sidecar: the begin answers a `rebuild_token`, the pages carry it, and the last page commits. A newer begin supersedes the open rebuild, whose next page is answered 409 and which then stops. `_send_rebuild` (`api/search/similarity.py`) sends the begin with an empty page (`_begin_rebuild`) before it reads any photo. Every page a rebuild reads is read after its begin, so a rebuild that read before a new embedding was stored is superseded by the one that read after it.

Up to 1.7.0 the begin went with the first page, after that page was read: a rebuild that read page 1 before a new embedding could begin and commit after the rebuild that read it, and the new photo stayed out of the index until the next rebuild.

Deleting a user queues `forget_similarity_index`, which sends `DELETE /build/` to the sidecar so that the user's vectors leave the disk. Up to 1.7.0 they stayed there.

## Download archives

A download job (`zip_photos_task` in `api/photos/zip_downloads.py`) writes the archive to `<name>.zip.part`, renames it to `<name>.zip` and then schedules `delete_zip_file` a day later. Before each archive it removes the `.part` and `.zip` files in the zip folder that were not touched for a day (`_remove_abandoned_zips`). A worker killed between the rename and the schedule leaves an archive no delete is scheduled for, and the next archive build removes it. Up to 1.7.0 only `.part` files were removed and such an archive stayed for good.

The models are `verification/derived/RotateRegen.tla`, `StaleEnrichment.tla`, `SimilarityRebuild.tla` and `ZipArchive.tla`. The PostgreSQL tests `api/tests/photos/test_rotate_races_postgres.py` and `api/tests/scanning/test_stale_enrichment_postgres.py` run two connections in the PostgreSQL CI step.
