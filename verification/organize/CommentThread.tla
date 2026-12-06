---- MODULE CommentThread ----
\* Promise (albums/comments.py:1-10): a thread belongs to one photo in one
\* album, it is read "only while the album shows the photo", and "when a
\* photo leaves the album its thread goes (members.drop_threads)". Stated as:
\* once nothing runs, no comment exists for a photo the album does not hold.
\*
\* AlbumPhotoCommentsView.post (views/album_comments.py:60-65), no lock:
\*  Check   thread_of: album_for_member + the vouched AlbumUserPhoto link
\*          (comments.py:131-147)
\*  Create  add_comment: AlbumComment.objects.create (comments.py:166-172)
\* Taking the photo out (members.remove_photos, members.py:192-213; the edit
\* serializer's removedPhotos, serializers/album_user.py:418-429;
\* take_out_contributions, members.py:76-94), autocommitted:
\*  Unlink  album.photos.remove(...)
\*  Drop    drop_threads: delete the comments and likes on those photos
\* Re-adding the photo later shows the thread again, comments written after
\* the removal included.
\*
\* Locked = TRUE: the fix, as the code has it now: members.take_out and
\* comments._hold_thread (add_comment and set_liked) lock the album with
\* members.lock_album; the comment also checks the link once before the
\* lock (thread_of), which can only refuse. Both sides run in atomic() and lock the album row
\* (select_for_update) first; the comment re-reads the link under the lock.
\* CheckOutside = TRUE (mutation of the fix): the comment checks the link
\* before taking the lock.
EXTENDS Naturals

CONSTANTS Locked, CheckOutside

VARIABLES linked, comment, cpc, rpc, holder

vars == <<linked, comment, cpc, rpc, holder>>

TypeOK ==
  /\ linked \in BOOLEAN /\ comment \in BOOLEAN
  /\ cpc \in {"check", "lock", "create", "done", "refused"}
  /\ rpc \in {"lock", "unlink", "drop", "done"}
  /\ holder \in {"none", "c", "r"}

Init ==
  /\ linked = TRUE /\ comment = FALSE
  /\ cpc = IF Locked /\ ~CheckOutside THEN "lock" ELSE "check"
  /\ rpc = IF Locked THEN "lock" ELSE "unlink"
  /\ holder = "none"

CLock ==
  /\ cpc = "lock" /\ holder = "none"
  /\ holder' = "c"
  /\ cpc' = IF CheckOutside THEN "create" ELSE "check"
  /\ UNCHANGED <<linked, comment, rpc>>

CCheck ==
  /\ cpc = "check"
  /\ cpc' = IF ~linked THEN "refused"
            ELSE IF Locked /\ CheckOutside THEN "lock" ELSE "create"
  /\ holder' = IF ~linked /\ holder = "c" THEN "none" ELSE holder
  /\ UNCHANGED <<linked, comment, rpc>>

CCreate ==
  /\ cpc = "create"
  /\ comment' = TRUE
  /\ cpc' = "done"
  /\ holder' = IF holder = "c" THEN "none" ELSE holder
  /\ UNCHANGED <<linked, rpc>>

RLock ==
  /\ rpc = "lock" /\ holder = "none"
  /\ holder' = "r"
  /\ rpc' = "unlink"
  /\ UNCHANGED <<linked, comment, cpc>>

RUnlink ==
  /\ rpc = "unlink"
  /\ linked' = FALSE
  /\ rpc' = "drop"
  /\ UNCHANGED <<comment, cpc, holder>>

RDrop ==
  /\ rpc = "drop"
  /\ comment' = FALSE
  /\ rpc' = "done"
  /\ holder' = IF holder = "r" THEN "none" ELSE holder
  /\ UNCHANGED <<linked, cpc>>

Next == CLock \/ CCheck \/ CCreate \/ RLock \/ RUnlink \/ RDrop

Spec == Init /\ [][Next]_vars

Quiet == cpc \in {"done", "refused"} /\ rpc = "done"

NoOrphanThread == Quiet => (comment => linked)
====
