----------------------------- MODULE WorkerStart -----------------------------
(***************************************************************************)
(* The job pool (api/jobs/pool.py) starts a worker for a slot. On Windows  *)
(* the worker is spawned: the child process is created first, then the     *)
(* pool hands it the handles of its stop event. A child that ends before   *)
(* that (killed by a virus scanner, failing at its own start) makes        *)
(* DuplicateHandle fail with WinError 5 in the pool's process.start().     *)
(*                                                                         *)
(* StartOk, StartEnds  Pool.start_worker: the child starts, or it ends     *)
(*             while starting, at most MaxEnds times. With Handled the     *)
(*             pool waits (restart_at, 2^n s up to 60 s) and starts the    *)
(*             slot again; without it the error leaves Pool.run and the    *)
(*             whole job pool stops (the code up to 1.8.0).                *)
(* Due         Pool.tick: the slot's restart time has passed.              *)
(* Exit        a running worker exits and Pool.replace frees its slot.     *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxEnds, MaxExits, Handled

VARIABLES pool, slot, ends, exits

vars == <<pool, slot, ends, exits>>

TypeOK ==
  /\ pool \in {"running", "stopped"}
  /\ slot \in {"empty", "waiting", "running"}
  /\ ends \in 0..MaxEnds
  /\ exits \in 0..MaxExits

Init ==
  /\ pool = "running"
  /\ slot = "empty"
  /\ ends = 0
  /\ exits = 0

StartOk ==
  /\ pool = "running"
  /\ slot = "empty"
  /\ slot' = "running"
  /\ UNCHANGED <<pool, ends, exits>>

StartEnds ==
  /\ pool = "running"
  /\ slot = "empty"
  /\ ends < MaxEnds
  /\ ends' = ends + 1
  /\ IF Handled
       THEN slot' = "waiting" /\ pool' = pool
       ELSE pool' = "stopped" /\ slot' = slot
  /\ UNCHANGED exits

Due ==
  /\ pool = "running"
  /\ slot = "waiting"
  /\ slot' = "empty"
  /\ UNCHANGED <<pool, ends, exits>>

Exit ==
  /\ slot = "running"
  /\ exits < MaxExits
  /\ slot' = "empty"
  /\ exits' = exits + 1
  /\ UNCHANGED <<pool, ends>>

Next == StartOk \/ StartEnds \/ Due \/ Exit

Spec ==
  /\ Init /\ [][Next]_vars
  /\ WF_vars(StartOk) /\ WF_vars(Due)

PoolKeepsRunning == pool = "running"

AWorkerRuns == <>[](slot = "running")
=============================================================================
