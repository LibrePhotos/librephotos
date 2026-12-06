---------------------------- MODULE UpgradeStart ----------------------------
(* An automatic upgrade task started at startup and from the admin card.    *)
(* api/jobs/upgrade_tasks.py                                                *)
(*  _start_once (start_upgrade_tasks, every container start / launch):     *)
(*    atomic: _record_start = UPDATE UpgradeTaskState SET started_at       *)
(*    WHERE pk AND started_at IS NULL (row lock), then _queue ->            *)
(*    enqueue_chain -> _lock_starts -> lock_all_starts (SELECT ... FOR      *)
(*    UPDATE every User row), _refuse_running, create the job row.          *)
(*  _start_locked (POST /api/upgrade-tasks/<key>/start/, Start or Retry):  *)
(*    atomic: lock_all_starts, _state_of, _refuse_while_busy, _queue,       *)
(*    _record_start (the same conditional UPDATE, row lock).                *)
(* PostgreSQL READ COMMITTED: a blocked UPDATE re-reads the committed row;  *)
(* a wait cycle is a deadlock that PostgreSQL ends by aborting one side.    *)
(* SQLite: transaction_mode IMMEDIATE takes the write lock at BEGIN.        *)
(* Fix = TRUE: the code since 1.8.0, _start_once calls lock_all_starts     *)
(* before _record_start, the order _start_locked takes them in.             *)
(* BusyCheck = FALSE is the mutation: the admin start skips                *)
(* _refuse_while_busy and _refuse_running.                                 *)
EXTENDS Naturals
CONSTANTS Startups, Admins, Db, Fix, BusyCheck
None == "none"
Procs == Startups \cup Admins
VARIABLES pc, users, row, dbLock, started, jobs, tentStarted, tentJob
vars == <<pc, users, row, dbLock, started, jobs, tentStarted, tentJob>>

PCs == {"begin", "s_update", "s_users", "s_check", "a_users", "a_busy",
        "a_record", "commit", "done", "failed"}
TypeOK == /\ pc \in [Procs -> PCs]
          /\ users \in Procs \cup {None} /\ row \in Procs \cup {None}
          /\ dbLock \in Procs \cup {None}
          /\ started \in BOOLEAN /\ jobs \in 0..5
          /\ tentStarted \in [Procs -> BOOLEAN] /\ tentJob \in [Procs -> BOOLEAN]

Init == /\ pc = [p \in Procs |-> "begin"]
        /\ users = None /\ row = None /\ dbLock = None
        /\ started = FALSE /\ jobs = 0
        /\ tentStarted = [p \in Procs |-> FALSE] /\ tentJob = [p \in Procs |-> FALSE]

Free(l, p) == l \in {None, p}
Go(p, to) == pc' = [pc EXCEPT ![p] = to]

(* transaction.atomic(): on SQLite BEGIN IMMEDIATE.                          *)
Begin(p) ==
  /\ pc[p] = "begin"
  /\ IF Db = "sqlite" THEN /\ dbLock = None /\ dbLock' = p ELSE UNCHANGED dbLock
  /\ Go(p, IF p \in Admins THEN "a_users"
           ELSE IF Fix THEN "s_users" ELSE "s_update")
  /\ UNCHANGED <<users, row, started, jobs, tentStarted, tentJob>>

(* _record_start in _start_once: the conditional UPDATE.                     *)
SUpdate(p) ==
  /\ pc[p] = "s_update" /\ Free(row, p) /\ row' = p
  /\ IF started
     THEN Go(p, "commit") /\ UNCHANGED tentStarted
     ELSE /\ tentStarted' = [tentStarted EXCEPT ![p] = TRUE]
          /\ Go(p, IF Fix THEN "s_check" ELSE "s_users")
  /\ UNCHANGED <<users, dbLock, started, jobs, tentJob>>

(* lock_all_starts inside enqueue_chain (_lock_starts, instance-wide type). *)
SUsers(p) ==
  /\ pc[p] = "s_users" /\ Free(users, p) /\ users' = p
  /\ Go(p, IF Fix THEN "s_update" ELSE "s_check")
  /\ UNCHANGED <<row, dbLock, started, jobs, tentStarted, tentJob>>

(* _refuse_running: JobAlreadyRunning rolls the start back.                 *)
SCheck(p) ==
  /\ pc[p] = "s_check"
  /\ IF jobs > 0 THEN Go(p, "failed") ELSE Go(p, "commit")
  /\ tentJob' = [tentJob EXCEPT ![p] = jobs = 0]
  /\ UNCHANGED <<users, row, dbLock, started, jobs, tentStarted>>

AUsers(p) ==
  /\ pc[p] = "a_users" /\ Free(users, p) /\ users' = p /\ Go(p, "a_busy")
  /\ UNCHANGED <<row, dbLock, started, jobs, tentStarted, tentJob>>

(* _refuse_while_busy, then _queue (its _refuse_running sees the same).      *)
ABusy(p) ==
  /\ pc[p] = "a_busy"
  /\ IF BusyCheck /\ jobs > 0 THEN Go(p, "failed") /\ UNCHANGED tentJob
     ELSE /\ tentJob' = [tentJob EXCEPT ![p] = TRUE] /\ Go(p, "a_record")
  /\ UNCHANGED <<users, row, dbLock, started, jobs, tentStarted>>

(* _record_start in _start_locked; its False answer is ignored.             *)
ARecord(p) ==
  /\ pc[p] = "a_record" /\ Free(row, p) /\ row' = p
  /\ tentStarted' = [tentStarted EXCEPT ![p] = ~started]
  /\ Go(p, "commit")
  /\ UNCHANGED <<users, dbLock, started, jobs, tentJob>>

Commit(p) ==
  /\ pc[p] = "commit"
  /\ started' = (started \/ tentStarted[p])
  /\ jobs' = jobs + (IF tentJob[p] THEN 1 ELSE 0)
  /\ users' = IF users = p THEN None ELSE users
  /\ row' = IF row = p THEN None ELSE row
  /\ dbLock' = IF dbLock = p THEN None ELSE dbLock
  /\ tentStarted' = [tentStarted EXCEPT ![p] = FALSE]
  /\ tentJob' = [tentJob EXCEPT ![p] = FALSE]
  /\ Go(p, "done")

(* A rollback: a refused start, a kill, or PostgreSQL's deadlock victim.    *)
Abort(p) ==
  /\ pc[p] \notin {"done", "failed", "begin"}
  /\ users' = IF users = p THEN None ELSE users
  /\ row' = IF row = p THEN None ELSE row
  /\ dbLock' = IF dbLock = p THEN None ELSE dbLock
  /\ tentStarted' = [tentStarted EXCEPT ![p] = FALSE]
  /\ tentJob' = [tentJob EXCEPT ![p] = FALSE]
  /\ Go(p, "failed")
  /\ UNCHANGED <<started, jobs>>

Failed(p) ==
  /\ pc[p] = "failed"
  /\ users' = IF users = p THEN None ELSE users
  /\ row' = IF row = p THEN None ELSE row
  /\ dbLock' = IF dbLock = p THEN None ELSE dbLock
  /\ (users = p \/ row = p \/ dbLock = p)
  /\ tentStarted' = [tentStarted EXCEPT ![p] = FALSE]
  /\ tentJob' = [tentJob EXCEPT ![p] = FALSE]
  /\ UNCHANGED <<pc, started, jobs>>

Next == \E p \in Procs : Begin(p) \/ SUpdate(p) \/ SUsers(p) \/ SCheck(p)
          \/ AUsers(p) \/ ABusy(p) \/ ARecord(p) \/ Commit(p) \/ Abort(p) \/ Failed(p)
Spec == Init /\ [][Next]_vars

(* The upgrade task's job is queued once.                                   *)
QueuedOnce == jobs <= 1

(* No two starts wait for each other (PostgreSQL would abort one: a 500     *)
(* job_start_failed on the card, or a logged failure at startup).           *)
Waits(p, q) ==
  \/ pc[p] \in {"s_update", "a_record"} /\ row = q /\ q # p
  \/ pc[p] \in {"s_users", "a_users"} /\ users = q /\ q # p
NoWaitCycle == \A p, q \in Procs : ~(Waits(p, q) /\ Waits(q, p))
=============================================================================
