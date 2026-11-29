---
title: "Rating write-back"
description: "How a rating reaches the file, and why a rescan never brings back an older one"
sidebar_position: 6
---

<Since version="1.8.0" /> With **Write edits to files** on, a rating set in LibrePhotos is written to the photo's XMP sidecar or media file by a background job (`write_photo_ratings` in `api/metadata/jobs.py`). A rescan reads the file's rating back. This page explains how the two stay apart, so that a rescan never takes a rating LibrePhotos itself wrote earlier for one another app set. The model is `verification/metadata/RatingWriteBack.tla`.

## The counters

`Photo` has two counters:

- `rating_edits` goes up with every rating edit (`edits.set_rating`), every "Restore from file", every write that starts while none is pending (**Write metadata to files**, `library_write`), and every write that may have landed after a newer one (see below).
- `rating_edits_written` is the `rating_edits` the file has received.

A write is pending while they differ. The scan reads both right before it reads the file and leaves the rating alone while a write is pending. When it does take the file's rating, it writes it with `UPDATE ... WHERE rating_edits = rating_edits_written = <read>`, so a rating set or written while the file was read wins.

## One writer per photo

Only one job writes a photo's rating at a time. The job claims the photo through `rating_writer` (a token) and `rating_writer_until` (the end of the claim), in `api/metadata/rating_claim.py`. Every time in these statements is the database's clock (`Now()`), so the workers' clocks do not matter:

1. **Claim.** `UPDATE ... SET rating_writer = <token>, rating_writer_until = Now() + lease WHERE rating_writer IS NULL OR rating_writer_until < Now()`. A job that finds the photo claimed queues `retry_rating_writes` for `rating_writer_until` (`enqueue_task_at`) with the key `rating:<photo id>`, so however many jobs find it claimed, one task waits; the write of a worker that was killed while it held the claim still happens once the claim ends.
2. **Mark.** A write that starts while none is pending (**Write metadata to files** writes every rated photo, and an edit's job whose rating an earlier job already wrote) first bumps `rating_edits` (`UPDATE ... WHERE rating_edits = rating_edits_written`), so a rescan reading the file meanwhile leaves the rating alone.
3. **Renew, read, write.** Before every write the job renews its claim (`WHERE rating_writer = <token>`), then reads the rating and `rating_edits` and runs ExifTool with no database transaction open. A job whose renewal matches no row has lost the claim and stops.
4. **Record.** `UPDATE ... SET rating_edits_written = <read>, rating_write_failures = 0 WHERE rating_edits = <read> AND rating_writer = <token>`, and `PhotoMetadata.file_rating` when the file was really written (a write `keeps_edits` skips, such as a Nextcloud local copy, leaves it). When a rating edit came during the write, the job reads and writes again, at most `RATING_WRITE_TRIES` (3) times. When the claim is gone, its write may have landed after the new holder's, so the job bumps `rating_edits` (`mark_rating_unwritten`): the photo counts as not written until a new job writes it.
5. **Release.** `UPDATE ... SET rating_writer = NULL WHERE rating_writer = <token>`. When a write is still pending then, the job queues `retry_rating_writes` for the photo right away.

The lease is ExifTool's write timeout for the target (`writer.write_timeout`: 60 seconds plus a second per 10 MiB, after which the ExifTool process is killed) plus `RATING_WRITE_MARGIN` (2 minutes). A live job therefore keeps its claim while its write may still land, also for a long video, and another job can take the claim only once that write has ended. The writer's ExifTool is started with `die_with_parent`, so on Linux it stops when its worker is killed instead of finishing the write later.

`retry_rating_writes` (the delayed task, the re-queue after a release, the sweep) writes nothing for a photo whose write is no longer pending. It reads the owner's **Write edits to files** when it runs, not when it was queued: it writes to the sidecar or the media file as the setting says then, and ends the pending write when it is `Off`.

## Restore from file

"Restore from file" (`edits.revert_all`) claims the photo like a job, reads `rating_edits`, then the file. It sets the rating, `rating_edits` + 1 and, while it holds the claim, `rating_edits_written` with it, in one `UPDATE ... WHERE rating_edits = <read>` (`save_restored_rating`), and `PhotoMetadata.file_rating` in the same transaction. When a job holds the claim, the write stays pending and a write is queued: the holder's record no longer matches, and the restored rating is written to the file. When the rating was edited while the restore read the file, the `UPDATE` matches no row: the edit wins, and its write is queued.

## The hourly sweep

`write_pending_ratings` (scheduled hourly by `start_job_cleanup_service`) queues `retry_rating_writes` for photos whose write is pending and that no job holds: a write ExifTool refused, a job lost from the queue, a worker killed after its release. It skips a run while a `write_photo_ratings` or `retry_rating_writes` task without a key is open (the work queued earlier is not done yet), skips photos that have a `rating:<photo id>` task waiting, and takes at most `PENDING_RATINGS_PER_RUN` (5000) photos per run, in tasks of 500.

A photo whose write failed `RATING_WRITE_MAX_FAILURES` (5) times in a row (`rating_write_failures`; a read-only mount, say) is logged once and left out of the sweep. A later rating edit or **Write metadata to files** still writes it, and a write that lands sets the count back to 0.

## What is not covered

A claim can still end while its write may land when the host sleeps during the ExifTool write, or when the database's clock jumps. A later job may then write first and the older write land after it. The job that lost its claim marks the photo unwritten when it records, but a rescan that reads the file between that write and the mark can take the older rating. `RatingWriteBackCodeStall.cfg` shows this trace. On Windows and macOS `die_with_parent` does nothing, so there a killed worker's ExifTool can also finish its write after the claim ended.
