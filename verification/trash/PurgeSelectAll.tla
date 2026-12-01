--------------------------- MODULE PurgeSelectAll ---------------------------
(* Delete permanently on a select-all in the trash (DELETE
   /api/photosedit/delete/ with select_all; TrashcanActions.tsx) while
   another tab or device trashes and restores photos.

   `stamp[p]` is the photo's trashed_at on the database clock `clock`:
   trash_photos sets it with Now(), restore_photos clears it, so a photo
   restored and trashed again gets a newer one.

   Select          the trash listing (GET /api/days/?in_trashcan) answers
                   its days and snapshot_at, the database clock just before
                   it read them; Select all shows "Delete n photos
                   permanently?".
   Trash(p),
   Restore(p)      another tab or device moves a photo in or out.
   Confirm         the dialog's Delete: the query, expected_count = n and,
                   with Cutoff, trashed_before = the snapshot.
   Server          DeletePhotos: the query's photos, with Cutoff only those
                   trashed at or before trashed_before, read once; with
                   CountCheck another number than n deletes nothing and
                   answers 409 selection_changed with the current count and
                   a new snapshot, which the dialog shows to confirm again;
                   else those photos are purged (remove_photos, each still
                   in the trash and, with Cutoff, still trashed at or before
                   trashed_before).
   Reconfirm       the dialog's Delete for what the 409 named.

   `seen` is what the user confirmed: the trash at the listing, or at the
   409 that told them the new count. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, CountCheck, Cutoff, MaxClock

VARIABLES trash, stamp, clock, purged, phase, n, snap, seen, lastPurge

vars == <<trash, stamp, clock, purged, phase, n, snap, seen, lastPurge>>

Init ==
  /\ trash \in SUBSET Photos /\ stamp = [p \in Photos |-> 0] /\ clock = 0
  /\ purged = {} /\ phase = "idle" /\ n = 0 /\ snap = 0
  /\ seen = {} /\ lastPurge = {}

Bounded(s) == IF Cutoff THEN {p \in s : stamp[p] <= snap} ELSE s

Select ==
  /\ phase = "idle" /\ trash # {}
  /\ phase' = "confirming" /\ n' = Cardinality(trash) /\ snap' = clock /\ seen' = trash
  /\ lastPurge' = {}
  /\ UNCHANGED <<trash, stamp, clock, purged>>

Trash(p) ==
  /\ p \notin trash \cup purged /\ clock < MaxClock
  /\ trash' = trash \cup {p} /\ clock' = clock + 1
  /\ stamp' = [stamp EXCEPT ![p] = clock + 1]
  /\ UNCHANGED <<purged, phase, n, snap, seen, lastPurge>>

Restore(p) ==
  /\ p \in trash
  /\ trash' = trash \ {p}
  /\ UNCHANGED <<stamp, clock, purged, phase, n, snap, seen, lastPurge>>

Confirm ==
  /\ phase = "confirming"
  /\ phase' = "sent"
  /\ UNCHANGED <<trash, stamp, clock, purged, n, snap, seen, lastPurge>>

Server ==
  /\ phase = "sent"
  /\ LET chosen == Bounded(trash)
     IN IF CountCheck /\ Cardinality(chosen) # n
          THEN /\ phase' = "asked" /\ n' = Cardinality(trash) /\ snap' = clock
               /\ seen' = trash
               /\ UNCHANGED <<trash, stamp, clock, purged, lastPurge>>
          ELSE /\ purged' = purged \cup chosen /\ lastPurge' = chosen
               /\ trash' = trash \ chosen /\ phase' = "idle"
               /\ UNCHANGED <<stamp, clock, n, snap, seen>>

Reconfirm ==
  /\ phase = "asked"
  /\ phase' = "sent"
  /\ UNCHANGED <<trash, stamp, clock, purged, n, snap, seen, lastPurge>>

Next ==
  \/ Select \/ Confirm \/ Server \/ Reconfirm
  \/ \E p \in Photos : Trash(p) \/ Restore(p)

Spec == Init /\ [][Next]_vars

TypeOK == trash \subseteq Photos /\ purged \subseteq Photos /\ n \in 0..Cardinality(Photos)

PurgeCountConfirmed == phase = "idle" /\ lastPurge # {} => Cardinality(lastPurge) = n

PurgeOnlySeen == lastPurge \subseteq seen
=============================================================================
