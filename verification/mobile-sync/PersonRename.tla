---------------------------- MODULE PersonRename ----------------------------
(* A person renamed on the phone, offline or not, to a name the user may      *)
(* already have for another person (#3228). Since 1.8.0 the server refuses    *)
(* that rename with 400 `unique`.                                             *)
(* Code: apps/mobile/src/mutations/actions.ts renamePerson (mirror write and  *)
(* outbox row in one batch), apps/mobile/src/sync/outbox/replay.ts            *)
(* drainOutbox (the toast carries the server's error code),                  *)
(* apps/mobile/src/sync/outbox/executor.ts replayOutbox with                  *)
(* apps/mobile/src/lib/refusalMessage.ts (the words of the toast),            *)
(* dropOutboxRow in apps/mobile/src/mutations/outbox.ts and the remote_delta  *)
(* for the people it queues, whose page ends with reapplyPersonEditsSql.      *)
(* ExplainTaken: the toast names the refusal; FALSE shows the server's raw   *)
(*               text, the code before #3228                                 *)
(* Reread:       a refused rename queues a read of the people                *)
EXTENDS Naturals, Sequences
CONSTANTS Names, Taken, Start, MaxEdits, ExplainTaken, Reread
VARIABLES server, mirror, rows, told, stale, edits
vars == <<server, mirror, rows, told, stale, edits>>
Toasts == {"taken", "raw"}
TypeOK == /\ server \in Names /\ mirror \in Names
          /\ rows \in Seq(Names) /\ Len(rows) <= MaxEdits
          /\ told \subseteq Toasts /\ stale \in BOOLEAN /\ edits \in 0..MaxEdits
Init == /\ server = Start /\ mirror = Start /\ rows = <<>>
        /\ told = {} /\ stale = FALSE /\ edits = 0
Shown == IF rows = <<>> THEN server ELSE rows[Len(rows)]
(* renamePerson: UPDATE person + INSERT outbox, one batch *)
Rename(n) == /\ edits < MaxEdits
             /\ rows' = Append(rows, n) /\ mirror' = n /\ edits' = edits + 1
             /\ UNCHANGED <<server, told, stale>>
(* execRow person_rename answered 200, deleteOutboxRow *)
SendOk == /\ rows # <<>> /\ Head(rows) # Taken
          /\ server' = Head(rows) /\ rows' = Tail(rows)
          /\ UNCHANGED <<mirror, told, stale, edits>>
(* 400 unique: dropOutboxRow, onToast with the code, a remote_delta queued *)
SendRefused == /\ rows # <<>> /\ Head(rows) = Taken
               /\ rows' = Tail(rows)
               /\ told' = told \cup {IF ExplainTaken THEN "taken" ELSE "raw"}
               /\ stale' = (stale \/ Reread)
               /\ UNCHANGED <<server, mirror, edits>>
(* the people page of remote_delta: the server's names, then the names that *)
(* still wait to be sent on top (reapplyPersonEditsSql)                     *)
Pull == /\ stale
        /\ mirror' = Shown /\ stale' = FALSE
        /\ UNCHANGED <<server, rows, told, edits>>
Next == (\E n \in Names : Rename(n)) \/ SendOk \/ SendRefused \/ Pull
Spec == Init /\ [][Next]_vars
NoTwoPeopleOneName == server # Taken
RefusalExplained == "raw" \notin told
RefusedNameLeaves == mirror # Shown => stale
=============================================================================
