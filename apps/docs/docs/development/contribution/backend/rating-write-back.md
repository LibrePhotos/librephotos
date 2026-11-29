---
title: "Rating write-back"
description: "How a rating reaches the file, and why a rescan never brings back an older one"
sidebar_position: 6
---

<Since version="1.8.0" /> With **Write edits to files** on, a rating set in LibrePhotos is written to the photo's XMP sidecar or media file by a background job (`write_photo_ratings` in `api/metadata/jobs.py`). A rescan reads the file's rating back. This page explains how the two stay apart, so that a rescan never takes a rating LibrePhotos itself wrote earlier for one another app set. The model is `verification/metadata/RatingWriteBack.tla`.

## The counters

`Photo` has two counters:

- `rating_edits` goes up with every rating edit (`edits.set_rating`), every "Restore from file", and every write that may have landed after a newer one (see below).
- `rating_edits_written` is the `rating_edits` the file has received.

A write is pending while they differ. The scan reads both right before it reads the file and leaves the rating alone while a write is pending. When it does take the file's rating, it writes it with `UPDATE ... WHERE rating_edits = rating_edits_written = <read>`, so a rating set or written while the file was read wins.

## One writer per photo

Only one job writes a photo's rating at a time. The job claims the photo through `rating_writer` (a token) and `rating_writer_until` (the end of the claim), in `api/metadata/rating_claim.py`:

1. **Claim.** `UPDATE ... SET rating_writer = <token>, rating_writer_until = now + lease WHERE rating_writer IS NULL OR rating_writer_until < now`. A job that finds the photo claimed queues itself again for `rating_writer_until` (`enqueue_task_at`), so the write of a worker that was killed while it held the claim still happens once the claim ends.
2. **Renew, read, write.** Before every write the job renews its claim (`WHERE rating_writer = <token>`), then reads the rating and `rating_edits` and runs ExifTool with no database transaction open. A job whose renewal matches no row has lost the claim and stops.
3. **Record.** `UPDATE ... SET rating_edits_written = <read> WHERE rating_edits = <read> AND rating_writer = <token>`, and `PhotoMetadata.file_rating` when the file was really written (a write `keeps_edits` skips, such as a Nextcloud local copy, leaves it). When a rating edit came during the write, the job reads and writes again, at most `RATING_WRITE_TRIES` (3) times. When the claim is gone, its write may have landed after the new holder's, so the job bumps `rating_edits` (`mark_rating_unwritten`): the photo counts as not written until a new job writes it.
4. **Release.** `UPDATE ... SET rating_writer = NULL WHERE rating_writer = <token>`. When a write is still pending then, the job queues a new one right away.

The lease is ExifTool's write timeout for the target (`writer.write_timeout`: 60 seconds plus a second per 10 MiB, after which the ExifTool process is killed) plus `RATING_WRITE_MARGIN` (2 minutes). A live job therefore keeps its claim while its write may still land, also for a long video, and another job can take the claim only once that write has ended.

## Restore from file

"Restore from file" (`edits.revert_all`) claims the photo like a job. While it holds the claim, no job writes the file, so the rating it reads is the file's; it then sets `rating_edits_written` with `rating_edits`, which ends any pending write. When a job holds the claim, it only bumps `rating_edits` and queues a write: the holder's record no longer matches, and the restored rating is written to the file.

## The hourly sweep

`write_pending_ratings` (scheduled hourly by `start_job_cleanup_service`) queues a write for every photo whose write is pending and that no job holds: a write ExifTool refused, a job lost from the queue, a worker killed between its release and its check. When the owner has turned **Write edits to files** off since, it ends the pending write instead, as `set_rating` does with write-back off.

## What is not covered

A claim can still end while its write may land when the host sleeps during the ExifTool write, when the system clock jumps, or when a worker is killed and its ExifTool process finishes the write after the claim ended. A later job may then write first and the older write land after it. The job that lost its claim marks the photo unwritten when it records, but a rescan that reads the file between that write and the mark can take the older rating. `RatingWriteBackCodeStall.cfg` shows this trace.
