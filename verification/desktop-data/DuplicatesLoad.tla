--------------------------- MODULE DuplicatesLoad ---------------------------
(* The Duplicates page's loader against the writes it shows.                *)
(* Code (apps/desktop/src/organize/settledLoader.ts, organize/data.ts):     *)
(*  Change  a file table changes: loader.poke() restarts the quiet timer   *)
(*  Fire    the timer runs run()                                           *)
(*  Dismiss a dismissal is written: loader.now() runs run() at once        *)
(*  run()   a loader that runs sets again, otherwise it starts a load      *)
(*  Read    load(): duplicateCandidates + phash_groups + dismissals         *)
(*  Done    deliver(value) unless again; while (again) load once more      *)
(* Rerun = FALSE drops a run() that comes while a load runs; NowRuns = FALSE *)
(* leaves a dismissal to wait for a later change.                           *)
EXTENDS Naturals
CONSTANTS MaxChanges, Rerun, NowRuns

VARIABLES rows, timer, running, again, pc, snap, shown
vars == <<rows, timer, running, again, pc, snap, shown>>

TypeOK == /\ rows \in 0..MaxChanges /\ timer \in BOOLEAN /\ running \in BOOLEAN
          /\ again \in BOOLEAN /\ pc \in {"idle", "read", "done"}
          /\ snap \in 0..MaxChanges /\ shown \in 0..MaxChanges

Init == /\ rows = 0 /\ timer = FALSE /\ running = TRUE /\ again = FALSE
        /\ pc = "read" /\ snap = 0 /\ shown = 0

Run == IF running
       THEN /\ again' = (again \/ Rerun) /\ UNCHANGED <<running, pc>>
       ELSE /\ running' = TRUE /\ again' = FALSE /\ pc' = "read"

Change == /\ rows < MaxChanges /\ rows' = rows + 1 /\ timer' = TRUE
          /\ UNCHANGED <<running, again, pc, snap, shown>>

Fire == /\ timer /\ timer' = FALSE /\ Run
        /\ UNCHANGED <<rows, snap, shown>>

Dismiss == /\ rows < MaxChanges /\ rows' = rows + 1
           /\ IF NowRuns THEN Run ELSE UNCHANGED <<running, again, pc>>
           /\ UNCHANGED <<timer, snap, shown>>

Read == /\ pc = "read" /\ pc' = "done" /\ snap' = rows
        /\ UNCHANGED <<rows, timer, running, again, shown>>

Done == /\ pc = "done"
        /\ shown' = IF again THEN shown ELSE snap
        /\ IF again
           THEN /\ again' = FALSE /\ pc' = "read" /\ UNCHANGED running
           ELSE /\ running' = FALSE /\ pc' = "idle" /\ UNCHANGED again
        /\ UNCHANGED <<rows, timer, snap>>

Next == Change \/ Fire \/ Dismiss \/ Read \/ Done
Spec == Init /\ [][Next]_vars

Quiet == ~timer /\ ~running
ShownIsCurrent == Quiet => shown = rows
=============================================================================
