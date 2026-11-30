---
title: "Moving and renaming photo files"
description: "How a move or rename keeps a photo's files together and never overwrites a file"
sidebar_position: 5
---

<Since version="1.8.0" />

A move (**Move to folder…**) and a rename (**Rename files…**) both go through `api/photos/files.py` `_carry_out`. Each photo moves all its files (`files_to_move`: the main file, RAW or JPEG variant, Live Photo video, XMP sidecars) or none of them.

## Never overwriting a file

The free-name check and the move are two steps, so another writer can put a file at the name in between. Every file step therefore goes through `api/photos/no_replace.py`, which uploads use too (`api/photos/upload_copies.py`):

- `place(source, dest)` gives the file its new name without replacing one: `os.link`, which fails when the name exists; where hard links are not available (FAT, some network shares, a symlink) it creates the name with `open(dest, "xb")` and renames the file over that empty placeholder with `os.replace`. When that rename fails (a Windows sharing violation from an antivirus or indexer), the original error is raised and the placeholder is removed when it can be; an empty name that stays behind is skipped as taken next time.
- `move_without_replacing(source, dest, staging, held)` is `place` plus removing the source name. A target on another file system (`EXDEV`: a second disk, per-folder Docker bind mounts, mergerfs or Unraid pools) is copied to the staging name in the target folder (`.move-<uuid>.part`), fsynced, placed without replacing, and only then is the source removed. Before the source is removed, `held` asks whether the move still holds its pending-move row; when it does not, the new name is taken away again and the move stops.
- The cleanups only delete a name while the other name still exists, so no failure deletes the only copy of a file.

Planning a move or rename (`is_taken`) counts a file on disk, a `File` or `FileCopy` row and the destinations of every pending move as taken.

The "Move Photos" and "Rename Photos" jobs, and the moves and renames of up to 100 photos that run within the request, refuse each other (`_refused_types` in `api/jobs/queue.py`): starting one while the other runs is a 409 `job_already_running`, as two moves were already.

Up to 1.7.0, the move was `shutil.move`, which replaces an existing file, and a rename could run beside a move: a rename into the move's target between its check and its move lost the renamed photo's file.

## Pending moves

Before the first file of a photo moves, `api/photos/pending_moves.py` `begin` commits a `PendingMove` row (a holder token, the host, `held_until` 10 minutes ahead, which of the files the scan had indexed) and one `PendingMoveFile` per file: source, destination (unique across pending moves) and staging name. The mover renews the lease by token before each file and before removing each source, and before each file it moves back after a failure; when the token is gone, it stops without moving anything back. The transaction that records the new paths deletes the row by its token. A move that fails cleanly moves its files back and deletes the row; when a file cannot be moved back, the row stays.

`api/photos/move_sweep.py` `finish_pending_moves` settles rows left behind by a kill. `manage.py start_upgrade_tasks` runs it at every start for the rows of this host, whatever their lease (no mover of this host runs before the workers start), and `start_job_cleanup_service` schedules it hourly for rows whose lease passed. Per owner it waits while a scan runs and registers as a "Move Photos" job, so no scan starts meanwhile; when another move or rename of the owner is still listed as running, that job already keeps scans away and the sweep runs without its own. Per row, taken over with a conditional UPDATE to a new token:

1. Settle every file: remove stray staging files; a file under both names (a kill between the link and the unlink, or a copy that was placed) that is the same file, or has the same bytes, loses its source name and counts as moved.
2. Roll forward when no target is blocked by another file: move the files still at their source, without replacing.
3. Otherwise, or when a forward move fails, roll back: move the moved files back to their sources, without replacing.
4. Record the paths (forward to the destinations, or back to the sources for rows a rescan had already moved) in one transaction that deletes the row by its token.

A row none of whose files is on disk (the library is not mounted) waits for the next run. When a move can be neither finished nor undone, or the record fails, the row stays, the error is logged, the sweep's job fails ("interrupted photo moves could not be finished or undone"), and the next hourly run tries again. One failing row never stops the others or the start. A photo with a pending move cannot be moved or renamed again until the row is gone.

The models are `verification/organize/MovePathRace.tla` and `MoveKill.tla`. They assume that a renew and the file step after it are not separated by a pause longer than the 10-minute lease.

Up to 1.7.0, a kill between two file moves left a photo's files in two folders for good: the next scan followed each file to where it was, and a later move only takes the files in the main file's folder.
