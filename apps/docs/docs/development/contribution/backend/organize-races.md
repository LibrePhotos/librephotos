---
title: "Events, places and album comments under concurrent edits"
description: "How Event jobs, place membership and album comment threads keep concurrent edits"
sidebar_position: 6
---

<Since version="1.8.0" />

## Event covers and titles

`regenerate_event_titles` and `generate_event_albums` (`api/albums/auto_albums.py`) load the Events at the start and write them while the owner can pick a cover (`PATCH /api/albums/auto/{id}/`). Every write names its columns:

- `AlbumAuto._generate_title` saves `title_parts` and `title` (`update_fields`, which also moves `last_modified` for the sync feed);
- the Event run saves `timestamp`, `gps_lat` and `gps_lon` only when it changed them;
- `_merge_album` moves the merged Event's favourite and cover with conditional UPDATEs: the cover only onto an Event without one, so the Event's own pick wins;
- `AlbumAutoEditSerializer.update` saves only the fields of the request.

Up to 1.7.0 these were full-row saves: the job wrote back the cover it loaded before the owner's pick, and a cover pick wrote back the title from before the job's new one.

A narrowed save of an Event deleted meanwhile fails instead of inserting the row again. The title job runs each Event in a savepoint (`_unless_deleted`): on `ObjectNotUpdated` or a `DatabaseError` it checks that the Event is gone and goes on with the next one. The Event job runs each group, finding or merging its Events included, in a transaction (`_with_one_retry`): when an Event it works on was deleted meanwhile (`ObjectNotUpdated`, `AlbumAuto.DoesNotExist`, or a deferred foreign key `IntegrityError` at the commit), the group runs once more from the current rows. `_generate_title` computes the title in a savepoint, so the fallback title can still be saved after a failed query on PostgreSQL.

## Place membership

`refresh_user_places` (`api/places/membership.py`) runs in one `transaction.atomic()` block and first locks the owner's `User` row (`_lock_owner`, `select_for_update(no_key=True)`: `FOR NO KEY UPDATE` on PostgreSQL, so rows that point at the user, such as a photo's tombstone, can still be inserted meanwhile), then reads the places, the positions and the links. On PostgreSQL two refreshes of one user run one after the other, and the second reads what the first committed; on SQLite the IMMEDIATE transaction does the same. A position change commits before its own refresh runs, so the refresh that runs last reads the new position. Up to 1.7.0 a full refresh that read an old position removed a photo another refresh had just put into the place, and two refreshes creating the same link failed with an `IntegrityError`.

## Comment threads and photos leaving an album

A thread belongs to a photo in an album, and goes when the photo leaves it. `members.take_out` (behind `remove_photos`, `take_out_contributions` and the edit serializer's `removedPhotos`) locks the album row (`lock_album`) and removes the photos and their comments and likes in one transaction. `add_comment` and `set_liked` lock the same row in their transaction and check again that the album shows the photo (`_hold_thread`), answering 404 otherwise. So a comment either lands before the photo leaves, and is deleted with it, or is refused. The same lock serializes two likes of one user, so a double tap gives one like instead of a unique-constraint error (`api/tests/albums/test_album_like_postgres.py`, two connections, in the PostgreSQL CI step).

The models are `verification/organize/AutoAlbumCover.tla`, `PlaceMembership.tla` and `CommentThread.tla`.
