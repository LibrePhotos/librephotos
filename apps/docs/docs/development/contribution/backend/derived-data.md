---
title: "Thumbnails, ML results, the similarity index and archives under concurrent work"
description: "How a rotation, the OCR and search embedding jobs, the similarity index rebuild and the download archives stay consistent when work interleaves"
sidebar_position: 11
---

<Since version="1.8.0" />

## Rotation and its thumbnails

The web lightbox sends one `POST /api/photosedit/rotate/` per click without waiting, so two turns of one photo can run at once. `rotate_photo` (`api/metadata/photo_writer.py`) turns an unedited photo in three steps:

1. **Turn.** `_turn` runs one short `transaction.atomic()`: it locks the PhotoEdit row (a photo whose edit is shown is turned inside its recipe by `rotate_edit` instead), locks the Photo row, composes the turn on the `local_orientation` it reads under the lock, saves it, swaps the shown size from the stored width and height, and requests a render (`render.request_thumbnails`).
2. **Write-back.** With media-file write-back on, `write_orientation_to_disk` folds the rotation into the file's own EXIF Orientation under the per-photo file claim. `write_rotation` reads `local_orientation` again under the claim, and `_adopt_written_orientation` then sets it, under the Photo and Thumbnail row locks, to what is left on top of the fold (`render.local_orientation_after`): 1 when nothing was turned meanwhile, the newer turn otherwise. The shown picture does not change. A fold that moved `local_orientation` requests a render and renders the thumbnails itself; a Write Metadata job or a queued retry folds the same way.
3. **Thumbnails.** `render.rotate_thumbnails` renders the thumbnails to `thumbnails_staged/` outside any transaction (`stage_static_thumbnails`), then `publish_static_thumbnails` locks the Photo and Thumbnail rows and moves them into place only while `render_version` is still the one they were rendered for; otherwise it drops them. `rotate_photo` renders in a `finally`, after the write-back, unless its fold already did.

### Render requests, publishing and the repair task

Every change that needs new thumbnails of a photo goes through the same steps: a turn, a fold, a rescan rebuild, a probe repair and an editor save (`regenerate_thumbnails`), and the first render of a photo the scan finds (`generate_thumbnail`, which requests nothing and only fills in missing files).

- A **render request** (`request_thumbnails`, in the transaction of the change) moves `Thumbnail.render_version` and queues `repair_thumbnails(photo_id, version)` two minutes later, with a dedupe key per version.
- A **publish** replaces the big thumbnail and the square together: if the second `os.replace` fails (on Windows, while the file is being served), the first is put back from a hard link, the staged files go, and `rendered_version` stays behind. Only a publish sets `rendered_version` to the version it rendered and moves `Thumbnail.revision`, the public part of `thumbnail_version` that the grid puts in `?v=`. So `?v=` moves only with new bytes, never with the turn, and a browser never keeps an older picture under a newer `?v=`.
- A publish dropped because `render_version` moved needs no retry: whatever moved it renders after itself.
- The **repair task** does nothing when `rendered_version` has reached its version, and otherwise renders and publishes the photo as it is now. It covers a render that fails and a worker killed after the turn committed. The rotate view answers 200 once the turn is saved, even when its render failed.
- Staged files of a photo go with its thumbnails (`delete_thumbnail_files`); any older than an hour are swept before each render and by the daily `cleanup_deleted_photos`.

So no database lock is held while a thumbnail renders (on SQLite, no write lock for the whole render), the files change only after the change they show has committed, and nothing a failed or killed render leaves behind stays wrong. Videos, which no rotation, fold or edit changes, are still rebuilt in place.

### Row lock order

Every transaction that writes these rows takes them in one order: PhotoEdit, then Photo, then Thumbnail. That holds for `_turn`, the fold, `publish_static_thumbnails` and `want_thumbnails`, the editor's `_store` (it locks the Photo row right after the PhotoEdit row), the re-key of a changed file (`_lock_photos_for_rekey` locks the PhotoEdit and Photo rows of every affected photo first) and the purge of removed photos (`_delete_locked` locks the Photo row before the cascade deletes the Thumbnail). Taking them in another order deadlocks on PostgreSQL against one of these.

Up to 1.7.0 nothing was locked: two clicks that loaded the photo before either saved lost a turn, a second click that arrived while the first rendered left the grid square a turn behind the big thumbnail, a rebuild that rendered in place could overwrite a rotation that completed meanwhile, and with media-file write-back each fold added the request's own copy of `local_orientation` to the file and reset it to 1, so two quick clicks folded one turn twice. The editor's save and the re-key of a changed file took their rows in opposite orders.

## OCR text, search embeddings, captions, things and categories

The OCR job (`_run_ocr_for_photo` in `api/directory_watcher/processing_jobs.py`) and the search embedding job (`store_clip_embeddings` in `api/search/embedding_jobs.py`) load a photo, send its picture to a sidecar and store the answer. A rescan that finds a different picture in the file meanwhile gives the photo a new `image_hash` and drops its text and embedding in one transaction. The answer is stored only when the photo still has the `image_hash` it was loaded with:

- OCR checks it in `transaction.atomic()` with the Photo row locked (`still_the_loaded_picture` in `api/photos/loaded_picture.py`), then writes the `PhotoOcr` row and the document category;
- the embedding is one conditional UPDATE on `pk` and the loaded `image_hash` (`_store_embedding`), and the Things of that run are filed in the same transaction (`_store_results`), so a re-key waits for both and then drops both.

- a generated caption (`caption_photo`) and the things of a Find things run or an upload (`generate_photo_tags`), with the embedding of that run, are stored the same way: one transaction that locks the Photo row, compares the `image_hash`, and writes `captions_json`, the things' albums and the embedding together. Two runs for one photo wait for each other, so the albums are always the things of `captions_json`. Photos of one user share albums, so `refresh_album_thing_photo_counts` locks the album rows in primary key order, and an album gets its covers after the commit: an insert into the covers needs the other photo's row, which a re-key of that photo holds.

An answer for the replaced picture is dropped, and the photo is picked again by the next run because it has no text or embedding.

A category the user set (`category_source="user"`) stays as they set it. `_derive_is_document` and Classify Media (`_write_category_flags`) write the flags with an UPDATE that skips such rows, so a correction made while the job ran is not overwritten by a value computed from the row it loaded before.

Up to 1.7.0 the text, embedding, generated caption and things of the old picture stuck to the new one for good, and OCR or Classify Media could overwrite a category the user set during the run.

### Switching the OCR model

A request to the `ocr` service names the model to read with (`model`), and the service loads that bundle, dropping the one it had. `PhotoOcr.engine` is the model that was asked, and `needs_ocr` picks the photos whose text is not filed under the selected one. Before an answer is stored, the setting is read again under the Photo row lock: text of a model that is no longer selected is dropped, so it neither replaces the new model's text nor is stored after OCR was turned off. A job whose model is not on disk fails at once (`ocr_model_exists`), as the caption job does; a model that goes missing while a job runs is answered 424, which does not count as one of a photo's three attempts.

The recogniser reads each batch of text lines as wide as its longest line (`line_width` in `service/ocr/ppocr/recognize.py`, at most 3200 px). Up to 1.7.0 every line was squeezed to 320 px: letters went missing in lines of more than about 20 characters, and the larger the model, the more.

Up to 1.7.0 the service always ran PP-OCRv6 Small, whatever the admin had picked, and its text was filed under the picked model. Migration 0268 renames those rows to `ppocrv6_small`, so the next run reads them with the selected model, and gives the photos that were given up on their attempts back.

## Similarity index rebuild

A rebuild of a user's similarity index is a session in the sidecar: the begin answers a `rebuild_token`, the pages carry it, and the last page commits. A newer begin supersedes the open rebuild, whose next page is answered 409 and which then stops. `_send_rebuild` (`api/search/similarity.py`) sends the begin with an empty page (`_begin_rebuild`) before it reads any photo. Every page a rebuild reads is read after its begin, so a rebuild that read before a new embedding was stored is superseded by the one that read after it.

Up to 1.7.0 the begin went with the first page, after that page was read: a rebuild that read page 1 before a new embedding could begin and commit after the rebuild that read it, and the new photo stayed out of the index until the next rebuild.

Deleting a user queues `forget_similarity_index`, which sends `DELETE /build/` to the sidecar so that the user's vectors leave the disk. Up to 1.7.0 they stayed there.

## Download archives

A download job (`zip_photos_task` in `api/photos/zip_downloads.py`) writes the archive to `<name>.zip.part`, renames it to `<name>.zip` and then schedules `delete_zip_file` a day later. Before each archive it removes the `.part` and `.zip` files in the zip folder that were not touched for a day (`_remove_abandoned_zips`). A worker killed between the rename and the schedule leaves an archive no delete is scheduled for, and the next archive build removes it. Up to 1.7.0 only `.part` files were removed and such an archive stayed for good.

The models are `verification/derived/RotateRegen.tla`, `RowLockOrder.tla`, `StaleEnrichment.tla`, `GeneratedCaptions.tla`, `ThingLocks.tla`, `OcrModelSwitch.tla`, `EmbeddingConversion.tla`, `SimilarityRebuild.tla` and `ZipArchive.tla`. The PostgreSQL tests `api/tests/photos/test_rotate_races_postgres.py` (a second click does not wait for a render; a rotation waits for an editor save, and for a re-key, instead of deadlocking) and `api/tests/scanning/test_stale_enrichment_postgres.py` run two connections in the PostgreSQL CI step.
