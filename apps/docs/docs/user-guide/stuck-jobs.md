---
title: "When a job gets stuck"
description: "When LibrePhotos marks a job failed, how to stop a job, and how to remove it from the list."
---

LibrePhotos checks every hour for jobs that have made no progress for a day and marks them failed, with the error "Job made no progress for 24 hours"; the job keeps the errors it had recorded. A job that runs for days but keeps making progress, such as the first scan of a large library, is left alone. The threshold is the `STUCK_JOB_HOURS` variable (see [Environment variables](../installation/environment-variables.md#stuck-jobs)).

<Since version="1.5.0" /> A job that a running worker is still busy with is left alone too, however long it goes without progress: **Find similar faces** reports none while it groups the faces of a large library.

<Since version="1.7.0" /> So is a job whose work still waits in the queue, for example behind another user's scan of a large library: it starts in its turn.

<Since version="1.7.0" /> A job now always runs exactly the photos it counted when it started, and reaches 100 % with the last of them. Photos that need the work only after it started wait for the next run.

<Since version="1.7.0" /> Some jobs cover the whole server rather than one user's library: **Look up place names**, **Check file contents**, **Download models** and the upgrade tasks (such as **Remove photo details from thumbnails**). Only one of each runs at a time, whichever admin starts it; a second start answers that the job is already running. A scan does not start while a move or rename of your photos is running, just as a move waits for a scan; a move or rename of a few photos done at once shows in the job list as a short **Move photos** or **Rename photos** job for that reason. A job waiting its turn in the queue counts as running however long it waits, so the same job is not started twice meanwhile.

<Since version="1.5.0" /> When LibrePhotos restarts while jobs run (an update, a changed compose file, a reboot, a worker killed for using too much memory), the work the old backend had already taken from the queue runs again about 10 minutes after the restart. A scan interrupted that way still reaches 100 % and starts its follow-up jobs.

If a job is still running and you want to stop it, use the **Cancel** button in its **Worker logs** row or on its detail page, or the one under the progress bar in the account menu. A dialog asks first; **Keep running** leaves the job alone. Cancelling marks the job as cancelled and finished and removes any of its steps that are still waiting in the queue. Jobs check for cancellation as they go and stop at their next checkpoint, so it can take a few seconds before a running job actually stops; photos a scan already took off the queue are skipped. A model download or a download of selected photos still runs to the end. **Find similar faces** is the one exception while it rebuilds the face clusters: it finishes the rebuild, so you are not left without clusters, but it does not start **Find more photos of these people** afterwards. Cancelling frees the queue for a new job at once, so you do not need to remove the entry afterwards. The next scan picks up what a cancelled or failed scan, tagging, geolocation or face scan left behind.

The **Remove** button (or **Remove entry** in a row's **⋮** menu) only deletes the log entry from the database — it does **not** stop a running job. Use it for a job that has genuinely crashed (nothing is progressing and the logs show an ungraceful failure) so that the queue will accept new jobs again.

Removing a finished job deletes its record and result; nothing in your library changes. Two runs are different, because a later run starts from them:

- The newest scan of the whole scan directory that reached every file is the reference for the next normal scan, which only rereads the files changed since then (see [Scan photos](job-system.md#scan-photos)). Without it, the next normal scan reads every file of your library again, as a full scan does. So its **Remove** and **Remove entry** are greyed out, and pointing at it says "This scan is the reference for the next incremental scan"; LibrePhotos refuses to remove it in any other way too, also for an admin. It can be removed once a newer scan of the whole library has finished. A cancelled scan, a scan of a few selected files or a Nextcloud scan does not replace it. This scan is kept by the automatic cleanup of old jobs as well.
- The newest complete **Add geolocation** run: the next one looks up the photos added since it started. Remove it and the next run looks up the places of every photo added since the run before it, or of all your photos if none is left. The confirmation dialog warns about it.

<Since version="1.6.0" /> To clear a long list at once, open **Account menu > My jobs** and click **Remove finished jobs**. A dialog says how many jobs go. It removes the records of your finished jobs, whether they completed, failed or were cancelled. It keeps a job that is still running or queued, the scan the next normal scan is measured against, and every **Add geolocation** run that went through all its photos, so nothing in your library changes and the next scans work as before. The button is greyed out, with the reason, when there is nothing to remove. It is not on the **Worker logs** table of the Admin area, which lists every user's jobs; remove those one at a time.

## Earlier versions {#earlier-versions}

How older releases differed, newest first.

**Up to 1.6.0**

- A job that waited in the queue for more than a day was marked failed and did nothing when its turn came.
- A job could stop short of 100 % when another job did some of its photos meanwhile (it then counted as running for a day and held up the next start), or reach 100 % and start its follow-up jobs before all of its photos were done. Work that ran again after a restart was counted twice.
- Two admins could run the same server-wide job side by side, and a scan could start in the middle of a move.

**Up to 1.5.1**

- **My jobs** could only remove one job per click.

**Up to 1.4.0**

- A job that a worker was still busy with could be marked failed, and still showed as failed after it succeeded.
- After a restart, the work the old backend had taken from the queue stayed there for months: the scan stopped just short of 100 %, was marked failed a day later and never started its follow-ups.

**Up to 1.3.0**

- Every job was marked failed 24 hours after it started, even while it was still working.
- A cancelled scan kept importing the photos it had queued, and duplicate and stack detection, face training, search embeddings, file variant repair and event albums ran to the end.
- The reference scan could be removed, and the next scan then read the whole library again. The confirmation dialog could not tell which scan was the reference, and it also warned about **Scan faces**, which picks the photos whose faces have not been looked for whatever ran before.
- **Cancel** and **Remove** acted on the first click, without asking.
