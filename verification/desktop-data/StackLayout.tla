---------------------------- MODULE StackLayout ----------------------------
(* The stack pass of the desktop library against the passes that change the *)
(* rows it is computed from (walks, metadata, fingerprints, removed roots).  *)
(* Code (apps/desktop/src/library/indexer.ts):                               *)
(*  Change  a walk that removes or renames, or removeRoot: wakeStacksSoon() *)
(*  Meta    metadataPass writes a batch and sets metadataWritten            *)
(*  Drained metadataPass finds no batch: if metadataWritten, it clears it  *)
(*          and calls wakeStacksSoon()                                      *)
(*  Fire    the debounce timer: stackTimer = null, then wakeStacks()        *)
(*  Start   worker(): again = false at the top of each round               *)
(*  Read    stackPass: stackCandidates + storedStackLayout                  *)
(*  Write   writeStackLayout: one batch of the changed rows                 *)
(*  Check   worker(): while (again) runs another round, else running = false *)
(* ResetFirst = FALSE resets again after the write; Rerun = FALSE drops a    *)
(* wake that comes while a round runs; DrainWakes = FALSE never wakes the   *)
(* stack pass after the metadata batches.                                    *)
EXTENDS Naturals
CONSTANTS MaxChanges, Rerun, ResetFirst, DrainWakes

VARIABLES rows, timer, running, again, pc, snap, stored, metaDirty
vars == <<rows, timer, running, again, pc, snap, stored, metaDirty>>

TypeOK == /\ rows \in 0..MaxChanges /\ timer \in BOOLEAN /\ running \in BOOLEAN
          /\ again \in BOOLEAN /\ pc \in {"idle", "start", "read", "write", "check"}
          /\ snap \in 0..MaxChanges /\ stored \in 0..MaxChanges /\ metaDirty \in BOOLEAN

Init == /\ rows = 0 /\ timer = FALSE /\ running = FALSE /\ again = FALSE
        /\ pc = "idle" /\ snap = 0 /\ stored = 0 /\ metaDirty = FALSE

Change == /\ rows < MaxChanges /\ rows' = rows + 1 /\ timer' = TRUE
          /\ UNCHANGED <<running, again, pc, snap, stored, metaDirty>>

Meta == /\ rows < MaxChanges /\ rows' = rows + 1 /\ metaDirty' = TRUE
        /\ UNCHANGED <<timer, running, again, pc, snap, stored>>

Drained == /\ metaDirty /\ metaDirty' = FALSE
           /\ timer' = (timer \/ DrainWakes)
           /\ UNCHANGED <<rows, running, again, pc, snap, stored>>

Fire == /\ timer /\ timer' = FALSE
        /\ IF running
           THEN /\ again' = (again \/ Rerun) /\ UNCHANGED <<running, pc>>
           ELSE /\ running' = TRUE /\ pc' = "start" /\ UNCHANGED again
        /\ UNCHANGED <<rows, snap, stored, metaDirty>>

Start == /\ pc = "start" /\ pc' = "read"
         /\ again' = IF ResetFirst THEN FALSE ELSE again
         /\ UNCHANGED <<rows, timer, running, snap, stored, metaDirty>>

Read == /\ pc = "read" /\ pc' = "write" /\ snap' = rows
        /\ UNCHANGED <<rows, timer, running, again, stored, metaDirty>>

Write == /\ pc = "write" /\ pc' = "check" /\ stored' = snap
         /\ again' = IF ResetFirst THEN again ELSE FALSE
         /\ UNCHANGED <<rows, timer, running, snap, metaDirty>>

Check == /\ pc = "check"
         /\ IF again
            THEN pc' = "start" /\ UNCHANGED running
            ELSE pc' = "idle" /\ running' = FALSE
         /\ UNCHANGED <<rows, timer, again, snap, stored, metaDirty>>

Next == Change \/ Meta \/ Drained \/ Fire \/ Start \/ Read \/ Write \/ Check
Spec == Init /\ [][Next]_vars

Quiet == ~timer /\ ~running /\ ~metaDirty
LayoutIsCurrent == Quiet => stored = rows
=============================================================================
