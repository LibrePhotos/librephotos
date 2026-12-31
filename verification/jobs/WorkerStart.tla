----------------------------- MODULE WorkerStart -----------------------------
(***************************************************************************)
(* The job pool (api/jobs/pool.py) starts a worker for a slot. On Windows  *)
(* the worker is spawned: the child process is created first, then the     *)
(* pool hands it the handles of its stop event. A child that ends before   *)
(* that (killed by a virus scanner, failing at its own start) makes        *)
(* DuplicateHandle fail with WinError 5 in the pool's process.start().     *)
(*                                                                         *)
(* StartOk      Pool.start_worker: the child starts.                       *)
(* StartEnds    the child ends while it is handed its handles, at most     *)
(*              MaxEnds times. With Handled the pool waits (restart_at,    *)
(*              2^n s up to 60 s) and starts the slot again; the           *)
(*              ReportAfter-th time in a row is logged as an error         *)
(*              (Reports). Without Handled the error leaves Pool.run and   *)
(*              the whole pool stops with an error report (up to 1.8.0).   *)
(* StartRefused Windows refuses to start the worker program itself         *)
(*              (Refused): any other PermissionError leaves Pool.run, the  *)
(*              pool stops with an error report.                           *)
(* DemandFails  Pool.wanted: a worker is missing and store.demand, which   *)
(*              counts the waiting tasks, raises a DatabaseError (the      *)
(*              database restarts), at most MaxOutages times. With         *)
(*              DbHandled Pool.tick logs it and asks again on the next     *)
(*              tick. Without DbHandled the error leaves Pool.run and the  *)
(*              whole pool stops with an error report (up to 1.9.0).       *)
(* Due          Pool.tick: the slot's restart time has passed.             *)
(* Exit         a worker that ran long exits; Pool.replace frees the slot  *)
(*              and clears its count of failures in a row.                 *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxEnds, MaxExits, MaxOutages, ReportAfter, Handled, Reports, Refused,
          DbHandled

VARIABLES pool, slot, ends, exits, outages, inARow, reported

vars == <<pool, slot, ends, exits, outages, inARow, reported>>

TypeOK ==
  /\ pool \in {"running", "stopped"}
  /\ slot \in {"empty", "waiting", "running"}
  /\ ends \in 0..MaxEnds
  /\ exits \in 0..MaxExits
  /\ outages \in 0..MaxOutages
  /\ inARow \in 0..MaxEnds
  /\ reported \in BOOLEAN

Init ==
  /\ pool = "running"
  /\ slot = "empty"
  /\ ends = 0
  /\ exits = 0
  /\ outages = 0
  /\ inARow = 0
  /\ reported = FALSE

StartOk ==
  /\ pool = "running"
  /\ slot = "empty"
  /\ slot' = "running"
  /\ UNCHANGED <<pool, ends, exits, outages, inARow, reported>>

StartEnds ==
  /\ pool = "running"
  /\ slot = "empty"
  /\ ends < MaxEnds
  /\ ends' = ends + 1
  /\ inARow' = inARow + 1
  /\ IF Handled
       THEN /\ slot' = "waiting"
            /\ pool' = pool
            /\ reported' = (reported \/ (Reports /\ inARow + 1 = ReportAfter))
       ELSE /\ pool' = "stopped"
            /\ slot' = slot
            /\ reported' = TRUE
  /\ UNCHANGED <<exits, outages>>

StartRefused ==
  /\ Refused
  /\ pool = "running"
  /\ slot = "empty"
  /\ pool' = "stopped"
  /\ reported' = TRUE
  /\ UNCHANGED <<slot, ends, exits, outages, inARow>>

DemandFails ==
  /\ pool = "running"
  /\ slot # "running"
  /\ outages < MaxOutages
  /\ outages' = outages + 1
  /\ IF DbHandled
       THEN UNCHANGED <<pool, reported>>
       ELSE /\ pool' = "stopped"
            /\ reported' = TRUE
  /\ UNCHANGED <<slot, ends, exits, inARow>>

Due ==
  /\ pool = "running"
  /\ slot = "waiting"
  /\ slot' = "empty"
  /\ UNCHANGED <<pool, ends, exits, outages, inARow, reported>>

Exit ==
  /\ slot = "running"
  /\ exits < MaxExits
  /\ slot' = "empty"
  /\ exits' = exits + 1
  /\ inARow' = 0
  /\ UNCHANGED <<pool, ends, outages, reported>>

Next == StartOk \/ StartEnds \/ StartRefused \/ DemandFails \/ Due \/ Exit

Spec ==
  /\ Init /\ [][Next]_vars
  /\ WF_vars(StartOk) /\ WF_vars(Due)

PoolKeepsRunning == pool = "running"

StopsOnlyReported == pool = "stopped" => reported

KeptEndingIsReported == inARow >= ReportAfter => reported

AWorkerRuns == <>[](slot = "running")
=============================================================================
