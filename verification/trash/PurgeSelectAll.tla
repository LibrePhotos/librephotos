--------------------------- MODULE PurgeSelectAll ---------------------------
(* Delete permanently on a select-all in the trash (DELETE
   /api/photosedit/delete/ with select_all; TrashcanActions.tsx) while
   another tab or device trashes and restores photos.

   Select          the user selects all: the dialog says "Delete n photos
                   permanently?" for the n photos the trash holds.
   Trash(p),
   Restore(p)      another tab or device moves a photo in or out of the
                   trash (trash_photos / restore_photos).
   Confirm         the dialog's Delete: the request carries the query and,
                   with CountCheck, expected_count = n.
   Server          DeletePhotos: the query's photos are read once (the pk
                   snapshot); with CountCheck another number than n deletes
                   nothing and answers 409 selection_changed with the
                   current count, which the dialog shows to confirm again;
                   else the snapshot is purged (remove_photos, each photo
                   still in the trash).
   Reconfirm       the dialog's Delete for the count the 409 named.

   `seen` is what the user confirmed: the photos the trash held when they
   selected, or when a 409 told them the new count. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, CountCheck

VARIABLES trash, purged, phase, n, seen, lastPurge

vars == <<trash, purged, phase, n, seen, lastPurge>>

Init ==
  /\ trash \in SUBSET Photos /\ purged = {} /\ phase = "idle"
  /\ n = 0 /\ seen = {} /\ lastPurge = {}

Select ==
  /\ phase = "idle" /\ trash # {}
  /\ phase' = "confirming" /\ n' = Cardinality(trash) /\ seen' = trash
  /\ UNCHANGED <<trash, purged, lastPurge>>

Trash(p) ==
  /\ p \notin trash \cup purged
  /\ trash' = trash \cup {p}
  /\ UNCHANGED <<purged, phase, n, seen, lastPurge>>

Restore(p) ==
  /\ p \in trash
  /\ trash' = trash \ {p}
  /\ UNCHANGED <<purged, phase, n, seen, lastPurge>>

Confirm ==
  /\ phase = "confirming"
  /\ phase' = "sent"
  /\ UNCHANGED <<trash, purged, n, seen, lastPurge>>

Server ==
  /\ phase = "sent"
  /\ IF CountCheck /\ Cardinality(trash) # n
       THEN /\ phase' = "asked" /\ n' = Cardinality(trash) /\ seen' = trash
            /\ UNCHANGED <<trash, purged, lastPurge>>
       ELSE /\ purged' = purged \cup trash /\ lastPurge' = trash
            /\ trash' = {} /\ phase' = "idle"
            /\ UNCHANGED <<n, seen>>

Reconfirm ==
  /\ phase = "asked"
  /\ phase' = "sent"
  /\ UNCHANGED <<trash, purged, n, seen, lastPurge>>

Next ==
  \/ Select \/ Confirm \/ Server \/ Reconfirm
  \/ \E p \in Photos : Trash(p) \/ Restore(p)

Spec == Init /\ [][Next]_vars

TypeOK == trash \subseteq Photos /\ purged \subseteq Photos /\ n \in 0..Cardinality(Photos)

PurgeCountConfirmed == phase = "idle" /\ lastPurge # {} => Cardinality(lastPurge) = n

PurgeOnlySeen == lastPurge \subseteq seen
=============================================================================
