# organize

TLA+ models of organizing a library: Event covers and titles, place membership, and comment threads on album photos.

Run one model from this folder:

```
everystate -config <X>.cfg <Spec>.tla
```

`node scripts/check-verification.mjs` at the repo root runs every model and checks each result against the tables below.

Last confirmed against the code at 002f132c5, with the fix of this folder's albums PR applied.

## AutoAlbumCover

Promise: once nothing runs, an Event's cover is the owner's last pick, and its title is the one the last title run made.

| Action | Backend |
|---|---|
| `Load` | `apps/backend/api/albums/auto_albums.py` `regenerate_event_titles`: every Event, read once at the start of the job (`generate_event_albums` has the same shape through `_event_album` and `_update_event_album`) |
| `Save1` | `apps/backend/api/models/album_auto.py` `_generate_title`: now `save(update_fields=["title_parts", "title"])`; up to a1779aa48 a full save |
| `Save2` | up to a1779aa48 the job's second full `au.save()`; now gone (the Event run saves only `timestamp`, `gps_lat` and `gps_lon`, when they changed) |
| `ULoad`, `USave` | `PATCH /api/albums/auto/{id}/`: `get_object()`, then `AlbumAutoEditSerializer.update`, now `save(update_fields=["cover_photo"])`; up to a1779aa48 a full save |

Constants: `Picks`; switches `Fixed`, `HalfFixed` (mutation: only the second save narrowed).

| Config | Fixed | HalfFixed | Picks | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|
| AutoAlbumCover | TRUE | FALSE | 1 | PickKept | current code | ok |
| AutoAlbumCoverTitle | TRUE | FALSE | 1 | TitleKept | current code | ok |
| AutoAlbumCoverFixed | TRUE | FALSE | 2 | PickKept, TitleKept | current code, two picks | ok |
| AutoAlbumCoverFullSaves | FALSE | FALSE | 1 | PickKept, TitleKept | mutation: the code up to a1779aa48 | PickKept |
| AutoAlbumCoverFixedBrokenHalf | TRUE | TRUE | 1 | PickKept, TitleKept | mutation | PickKept |

Not modelled: an Event deleted while a job holds it. Its narrowed save then fails instead of inserting the row again; the title job skips that Event (`_unless_deleted`) and the Event job runs that group once more (`_with_one_retry`), so the job goes on (`EventDeletedDuringGenerationTest`).

## PlaceMembership

Promise: once nothing runs, the photo is linked to the place exactly when its position is inside the circle, and no refresh failed.

| Action | Backend |
|---|---|
| position change | `apps/backend/api/metadata/edits.py` `_move_photos` / `_clear_location`, the scan's `_read_metadata`: commit the position, then `refresh_photo_places` |
| place change | `apps/backend/api/views/user_places.py`: commit the circle, then `refresh_user_places(owner)` |
| `Lock` | `apps/backend/api/places/membership.py` `refresh_user_places`: one `transaction.atomic()` block, `_lock_owner` (`select_for_update(no_key=True)` on the owner's `User` row; SQLite's IMMEDIATE transaction serializes the same) |
| `Places`, `Pos`, `Links`, `Write` | inside it: `_smallest_first`, the positions, `_sync_links` (the through rows, then delete the stale and `bulk_create` the missing links) |

Constants: `MaxMoves`, `MaxResizes`; switches `Locked`, `PlacesOutside` (mutation: places read before the lock).

| Config | Locked | PlacesOutside | Moves | Resizes | Invariants | Kind | Expected |
|---|---|---|---|---|---|---|---|
| PlaceMembership | TRUE | FALSE | 1 | 1 | MembershipMatches | current code | ok |
| PlaceMembershipDuplicateLink | TRUE | FALSE | 1 | 1 | NoFailedRefresh | current code | ok |
| PlaceMembershipFixed | TRUE | FALSE | 2 | 2 | both | current code | ok |
| PlaceMembershipUnlocked | FALSE | FALSE | 1 | 1 | MembershipMatches | mutation: the code up to a1779aa48 | MembershipMatches |
| PlaceMembershipUnlockedDuplicateLink | FALSE | FALSE | 1 | 1 | NoFailedRefresh | mutation: the code up to a1779aa48 | NoFailedRefresh |
| PlaceMembershipFixedBrokenPlacesOutside | TRUE | TRUE | 1 | 1 | both | mutation | MembershipMatches |

## CommentThread

Promise: once nothing runs, no comment exists for a photo the album does not hold.

| Action | Backend |
|---|---|
| `CCheck` | `apps/backend/api/albums/comments.py` `thread_of` (before the lock, can only refuse) and `_hold_thread` (after it): the vouched `AlbumUserPhoto` link, 404 without it |
| `CLock` | `_hold_thread` -> `apps/backend/api/albums/members.py` `lock_album`: `select_for_update` on the album row, inside `add_comment`'s and `set_liked`'s `transaction.atomic()` |
| `CCreate` | `AlbumComment.objects.create` (or the `AlbumLike`) |
| `RLock`, `RUnlink`, `RDrop` | `members.take_out` (from `remove_photos`, `take_out_contributions` and the edit serializer's `removedPhotos`): one `atomic()` block, `lock_album`, `album.photos.remove`, `drop_threads` |

Switches `Locked`, `CheckOutside` (mutation: the link checked only before the lock).

| Config | Locked | CheckOutside | Kind | Expected |
|---|---|---|---|---|
| CommentThread | TRUE | FALSE | current code | ok |
| CommentThreadFixed | TRUE | FALSE | current code | ok |
| CommentThreadUnlocked | FALSE | FALSE | mutation: the code up to a1779aa48 | NoOrphanThread |
| CommentThreadFixedBrokenCheckOutside | TRUE | TRUE | mutation | NoOrphanThread |

The album lock also makes a double-tapped like one like: the second `set_liked` waits for the first and finds its like (`api/tests/albums/test_album_like_postgres.py`, two connections on PostgreSQL).
