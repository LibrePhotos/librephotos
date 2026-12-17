--------------------------- MODULE ServerDetails ---------------------------
(* The LibrePhotos row of the viewer's info panel for the photo on screen. *)
(* Code (apps/desktop/src/edits/serverDetails.ts, useServerDetails, and    *)
(* apps/desktop/src/library/api.ts, serverRemoteOf):                       *)
(*  Init     the effect asks question 1 and shows Checking                 *)
(*  Record   serverRemoteOf hears that the server has the file;            *)
(*           recordServerHas writes upload_queue when the row did not say  *)
(*           so yet, or on every answer with RecordAlways (the code before)*)
(*  Deliver  the answer, with the server's photo details, reaches the hook *)
(*  Change   another write to upload_queue (backup progress, a check)      *)
(*  Recheck  the upload_queue watch fires 2.5 s later: the effect runs     *)
(*           again and asks the next question. With DropOnRecheck (the     *)
(*           code before) its cleanup drops the answers on their way       *)
(* KeepOrder: an answer asked before the one shown is not shown.          *)
EXTENDS Naturals
CONSTANTS MaxChanges, MaxAsks, RecordAlways, DropOnRecheck, KeepOrder

VARIABLES asked, phase, shown, recorded, dirty, changes, lost
vars == <<asked, phase, shown, recorded, dirty, changes, lost>>

Qs == 1..MaxAsks

TypeOK == /\ asked \in 1..MaxAsks /\ shown \in 0..MaxAsks
          /\ phase \in [Qs -> {"none", "asking", "fetching", "done"}]
          /\ recorded \in BOOLEAN /\ dirty \in BOOLEAN
          /\ changes \in 0..MaxChanges /\ lost \in BOOLEAN

Init == /\ asked = 1 /\ shown = 0
        /\ phase = [q \in Qs |-> IF q = 1 THEN "asking" ELSE "none"]
        /\ recorded = FALSE /\ dirty = FALSE /\ changes = 0 /\ lost = FALSE

Record(q) == /\ phase[q] = "asking"
             /\ phase' = [phase EXCEPT ![q] = "fetching"]
             /\ IF RecordAlways \/ ~recorded
                   THEN recorded' = TRUE /\ dirty' = TRUE
                   ELSE UNCHANGED <<recorded, dirty>>
             /\ UNCHANGED <<asked, shown, changes, lost>>

Live(q) == ~DropOnRecheck \/ q = asked
Newer(q) == ~KeepOrder \/ q > shown

Deliver(q) == /\ phase[q] = "fetching"
              /\ phase' = [phase EXCEPT ![q] = "done"]
              /\ shown' = IF Live(q) /\ Newer(q) THEN q ELSE shown
              /\ lost' = (lost \/ (shown = 0 /\ ~Live(q)))
              /\ UNCHANGED <<asked, recorded, dirty, changes>>

Change == /\ changes < MaxChanges /\ changes' = changes + 1 /\ dirty' = TRUE
          /\ UNCHANGED <<asked, phase, shown, recorded, lost>>

Recheck == /\ dirty /\ asked < MaxAsks
           /\ dirty' = FALSE /\ asked' = asked + 1
           /\ phase' = [phase EXCEPT ![asked + 1] = "asking"]
           /\ UNCHANGED <<shown, recorded, changes, lost>>

Next == \/ \E q \in Qs : Record(q) \/ Deliver(q)
        \/ Change \/ Recheck
Spec == Init /\ [][Next]_vars

NothingLost == ~lost
AsksSettle == asked <= 2 + changes
NeverOlder == [][shown' >= shown]_vars
=============================================================================
