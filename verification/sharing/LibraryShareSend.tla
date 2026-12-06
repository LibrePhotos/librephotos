---- MODULE LibraryShareSend ----
\* "A switch of a library share reaches the phones": once the phone has pulled
\* the whole feed, it keeps no location the share no longer shows.
\* The delta feed sends a photo again only when its last_modified moved past
\* the phone's cursor, so a switch also bumps the photos the owner shared with
\* that person one by one:
\*   Write : share.save(update_fields=...) or the create in LibraryShareViewSet
\*           (apps/backend/api/views/library_shares.py): the switch goes off.
\*   Bump  : the post_save receiver _library_share_saved ->
\*           _resend_redacted_photos (api/sync_signals.py).
\*   Kill  : the web process dies between the two.
\*   Pull  : the phone's next pull of the feed.
\* Atomic = TRUE is the code: both in one transaction.atomic(). FALSE is the
\* code before this fix: Django sends post_save after save() committed.
\* Ending a share needs neither: its post_delete receiver runs in the
\* transaction of the delete.
EXTENDS Naturals

CONSTANTS Atomic

VARIABLES shown, modified, pc, cursor, onPhone
vars == <<shown, modified, pc, cursor, onPhone>>

Init ==
  /\ shown = TRUE
  /\ modified = 1
  /\ pc = "idle"
  /\ cursor = 0
  /\ onPhone = FALSE

Write ==
  /\ pc = "idle"
  /\ shown' = FALSE
  /\ IF Atomic
       THEN modified' = modified + 1 /\ pc' = "done"
       ELSE pc' = "bump" /\ UNCHANGED modified
  /\ UNCHANGED <<cursor, onPhone>>

Bump ==
  /\ pc = "bump"
  /\ modified' = modified + 1
  /\ pc' = "done"
  /\ UNCHANGED <<shown, cursor, onPhone>>

Kill ==
  /\ pc = "bump"
  /\ pc' = "dead"
  /\ UNCHANGED <<shown, modified, cursor, onPhone>>

Pull ==
  /\ cursor < modified
  /\ cursor' = modified
  /\ onPhone' = shown
  /\ UNCHANGED <<shown, modified, pc>>

Next == Write \/ Bump \/ Kill \/ Pull

Spec == Init /\ [][Next]_vars

TypeOK == shown \in BOOLEAN /\ onPhone \in BOOLEAN /\ modified \in 1..2 /\ cursor \in 0..2

Quiet == pc # "bump" /\ cursor = modified

PhoneForgetsWhatIsOff == Quiet /\ onPhone => shown
====
