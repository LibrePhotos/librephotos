---------------------------- MODULE StackLayout ----------------------------
(* The stack pass of the desktop library against the passes that change the *)
(* rows it is computed from (walks, metadata, fingerprints, removed roots).  *)
(* Code (apps/desktop/src/library/indexer.ts):                               *)
(*  Change  a walk, metadataPass or removeRoot writes rows, wakeStacksSoon() *)
(*  Fire    the debounce timer: stackTimer = null, then wakeStacks()        *)
(*  Start   worker(): again = false at the top of each round               *)
(*  Read    stackPass: stackCandidates + storedStackLayout                  *)
(*  Write   writeStackLayout: one batch of the changed rows                 *)
(*  Check   worker(): while (again) runs another round, else running = false *)
(* ResetFirst = FALSE resets again after the write; Rerun = FALSE drops a    *)
(* wake that comes while a round runs.                                       *)
EXTENDS Naturals
CONSTANTS MaxChanges, Rerun, ResetFirst

VARIABLES rows, timer, running, again, pc, snap, stored
vars == <<rows, timer, running, again, pc, snap, stored>>

TypeOK == /\ rows \in 0..MaxChanges /\ timer \in BOOLEAN /\ running \in BOOLEAN
          /\ again \in BOOLEAN /\ pc \in {"idle", "start", "read", "write", "check"}
          /\ snap \in 0..MaxChanges /\ stored \in 0..MaxChanges

Init == /\ rows = 0 /\ timer = FALSE /\ running = FALSE /\ again = FALSE
        /\ pc = "idle" /\ snap = 0 /\ stored = 0

Change == /\ rows < MaxChanges /\ rows' = rows + 1 /\ timer' = TRUE
          /\ UNCHANGED <<running, again, pc, snap, stored>>

Fire == /\ timer /\ timer' = FALSE
        /\ IF running
           THEN /\ again' = (again \/ Rerun) /\ UNCHANGED <<running, pc>>
           ELSE /\ running' = TRUE /\ pc' = "start" /\ UNCHANGED again
        /\ UNCHANGED <<rows, snap, stored>>

Start == /\ pc = "start" /\ pc' = "read"
         /\ again' = IF ResetFirst THEN FALSE ELSE again
         /\ UNCHANGED <<rows, timer, running, snap, stored>>

Read == /\ pc = "read" /\ pc' = "write" /\ snap' = rows
        /\ UNCHANGED <<rows, timer, running, again, stored>>

Write == /\ pc = "write" /\ pc' = "check" /\ stored' = snap
         /\ again' = IF ResetFirst THEN again ELSE FALSE
         /\ UNCHANGED <<rows, timer, running, snap>>

Check == /\ pc = "check"
         /\ IF again
            THEN pc' = "start" /\ UNCHANGED running
            ELSE pc' = "idle" /\ running' = FALSE
         /\ UNCHANGED <<rows, timer, again, snap, stored>>

Next == Change \/ Fire \/ Start \/ Read \/ Write \/ Check
Spec == Init /\ [][Next]_vars

Quiet == ~timer /\ ~running
LayoutIsCurrent == Quiet => stored = rows
=============================================================================
