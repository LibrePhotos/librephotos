---
title: "Copies without metadata and Nextcloud changes"
description: "The copy lock, forgetting an owner's copies, and Nextcloud copies a stopped scan downloaded"
sidebar_position: 16
---

<Since version="1.8.0" />

## The copy lock

A recipient of a library shared without original files gets a copy without metadata (`ensure_copy` in `apps/backend/api/sharing/copies.py`), made on the first request and kept under `MEDIA_ROOT/library_copies/<owner id>/`. One request makes a given copy; the others get a 503 with `Retry-After` at once.

`_copy_lock` opens the copy's lock file, `MEDIA_ROOT/library_copy_locks/<owner id>/<copy name>.lock` (`copy_lock_path`), and takes an OS lock on it with `try_lock` from `librephotos/instance_lock.py`: `flock` on Linux and macOS, `msvcrt.locking` on Windows. The OS drops the lock when its holder closes the file or dies, so a killed worker leaves nothing to take over. Lock files are empty and never removed, so no request ever locks a file another request has just unlinked; they live outside the copy folders, which `delete_copies` and `forget_owner_copies` clear.

Up to 1.7.0 the lock was a file made with `O_EXCL`. A request took over a lock older than `STALE_LOCK_SECONDS` or one that had gone, and every request removed the lock file by path when it finished, so it could remove another request's fresh lock and two requests made the same copy.

## Forgetting an owner's copies

When an owner's last library share is deleted, by the API or by a cascade, their copies go:

1. `forget_copies_after_last_share` (post_delete) locks the owner's User row (`select_for_update(no_key=True)`) before it counts the remaining shares. On PostgreSQL two deletes of an owner's last two shares then run one after the other, and the second sees the first one's commit; before, each saw the other's share (write skew under READ COMMITTED) and neither forgot. On SQLite the delete transaction is `BEGIN IMMEDIATE` and was already serial.
2. It queues `forget_owner_copies` in the delete's transaction (`enqueue_task_at`), so the job commits with the delete and survives a kill; before, `on_commit` called it and a kill right after the commit lost it. The job does nothing when the owner shares their library again by the time it runs.
3. `ensure_copy` looks for a share of the owner again after the copy is in place, and removes it (a 404) when there is none: a copy a request finished after the folder was removed would stay otherwise. Copies for an album or a shared person are not checked: their owner may have no library share.

## Nextcloud changes a stopped scan downloaded

The Nextcloud scan (`apps/backend/nextcloud/directory_watcher.py`) downloads every new and changed file first, then imports them one by one. A scan that stopped in between (cancelled, killed, lease lost) left the new file on disk with the remote modification time, so the next scan found it `CURRENT` and, its path being indexed, skipped it for good.

`_sync_local_copies` now skips a `CURRENT`, indexed copy only when it was read as it is: the File row's `indexed_mtime_ns` (recorded by `handle_new_image`, #2296) is the copy's `st_mtime_ns` now (`recorded_reads`, `_read_as_it_is`). A row without a record (indexed before #2296), a sidecar and an exact copy of another file keep the old rule.

## Tests and models

- `apps/backend/api/tests/media_serving/test_library_share_media.py`: a held lock is a 503 however old, a lock file a killed request left does not block, the forget runs as a queued job (no `on_commit`), keeps the copies of a library shared again, and a copy finished after the last share ended is removed.
- `apps/backend/api/tests/sharing_and_public/test_copies_forget_postgres.py`: on PostgreSQL, the delete of an owner's second-to-last share and of their last share wait on the owner row (`pg_blocking_pids`) and the forget is queued once.
- `apps/backend/api/tests/scanning/test_nextcloud_remote_changes.py`: a change downloaded by a stopped scan is imported by the next one, and not again after that.
- `verification/sharing/NextcloudChange.tla`, `CopiesForget.tla` and `CopyLock.tla`.
