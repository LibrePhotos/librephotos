--------------------------- MODULE RollingDeploy ---------------------------
(* The old and the new release's workers share one queue while a host        *)
(* (Coolify, Kubernetes) starts the new container before it stops the old.   *)
(* One task of a job, queued by the new release (Kind "new": its function,   *)
(* or a parameter, model or encoding of its arguments, is not in the old     *)
(* one; "shared": both can run it) or by the old one and gone from the new   *)
(* ("gone": no running release has it once the old left).                    *)
(*  NewStarts : deploy/docker/backend/entrypoint.sh: migrate (Migrates: the  *)
(*              release has a migration), then start_upgrade_tasks, the web  *)
(*              server and run_workers, which queue the task.                *)
(*  Guard     : Worker.run_one (apps/backend/api/jobs/worker.py) ->          *)
(*              ReleaseGuard.database_is_newer: a migration this code lacks  *)
(*              means no more claims.                                        *)
(*  Claim     : Worker._claim -> store.claim, and with PostCheck the guard   *)
(*              again; a newer database puts the task back, not counted      *)
(*              (store.release).                                             *)
(*  Run       : run_task. A function this release lacks, arguments it does   *)
(*              not take (_check_arguments) or cannot read: with PutBack     *)
(*              store.leave_to_another_release, which queues it again in     *)
(*              UNKNOWN_FUNCTION_DELAY (Delay ticks) and, after max_attempts *)
(*              claims, fails the task and its job; else the task fails at   *)
(*              once (the code before 1.8.0).                                *)
(*  OldStops  : the host stops the old container within Overlap ticks.       *)
(* SettleJob = FALSE: store.fail ends the task and not its job (the code     *)
(* before 1.8.0). Bounded = FALSE: an unknown function is put back for ever. *)
EXTENDS Naturals
CONSTANTS Kind, Migrates, PostCheck, PutBack, SettleJob, Bounded,
          MaxAttempts, Delay, Overlap
VARIABLES migrated, new, old, newW, task, job, attempts, wait, time, oldRanNew
vars == <<migrated, new, old, newW, task, job, attempts, wait, time, oldRanNew>>

TypeOK == /\ migrated \in BOOLEAN /\ new \in {"down", "migrated", "up"}
          /\ old \in {"idle", "passed", "claimed", "gone"}
          /\ newW \in {"idle", "claimed"}
          /\ task \in {"none", "queued", "running", "failed", "done"}
          /\ job \in {"none", "running", "done", "failed"}
          /\ attempts \in 0..(MaxAttempts + 1) /\ wait \in 0..Delay
          /\ time \in 0..Overlap /\ oldRanNew \in BOOLEAN

Init == /\ migrated = FALSE /\ new = "down" /\ old = "idle" /\ newW = "idle"
        /\ task = (IF Kind = "gone" THEN "queued" ELSE "none")
        /\ job = (IF Kind = "gone" THEN "running" ELSE "none")
        /\ attempts = 0 /\ wait = 0 /\ time = 0 /\ oldRanNew = FALSE

Migrate == /\ new = "down" /\ new' = "migrated" /\ migrated' = Migrates
           /\ UNCHANGED <<old, newW, task, job, attempts, wait, time, oldRanNew>>
Enqueue == /\ new = "migrated" /\ new' = "up"
           /\ IF Kind = "gone" THEN UNCHANGED <<task, job>>
              ELSE task' = "queued" /\ job' = "running"
           /\ UNCHANGED <<migrated, old, newW, attempts, wait, time, oldRanNew>>

(* Time only passes while both releases run and the task waits.              *)
Tick == /\ new = "up" /\ old # "gone" /\ time < Overlap /\ time' = time + 1
        /\ wait' = IF wait > 0 THEN wait - 1 ELSE 0
        /\ UNCHANGED <<migrated, new, old, newW, task, job, attempts, oldRanNew>>
Ready == /\ old = "gone" /\ wait > 0 /\ wait' = 0
         /\ UNCHANGED <<migrated, new, old, newW, task, job, attempts, time, oldRanNew>>

(* The container stops: a worker in a task is killed and its task requeued.  *)
OldStops == /\ old # "gone" /\ new = "up" /\ old' = "gone"
            /\ task' = IF old = "claimed" THEN "queued" ELSE task
            /\ UNCHANGED <<migrated, new, newW, job, attempts, wait, time, oldRanNew>>

Guard == /\ old = "idle" /\ ~migrated /\ old' = "passed"
         /\ UNCHANGED <<migrated, new, newW, task, job, attempts, wait, time, oldRanNew>>
Claimable == task = "queued" /\ wait = 0
OldClaim ==
  /\ old = "passed"
  /\ IF ~Claimable THEN old' = "idle" /\ UNCHANGED <<task, attempts>>
     ELSE IF PostCheck /\ migrated
       THEN old' = "idle" /\ UNCHANGED <<task, attempts>>
       ELSE old' = "claimed" /\ task' = "running" /\ attempts' = attempts + 1
  /\ UNCHANGED <<migrated, new, newW, job, wait, time, oldRanNew>>

Ends(result) == /\ task' = result
                /\ job' = IF result = "done" THEN "done"
                          ELSE IF SettleJob THEN "failed" ELSE job
                /\ UNCHANGED <<attempts, wait>>
(* store.leave_to_another_release -> store._lost                             *)
Unknown ==
  IF ~PutBack \/ (Bounded /\ attempts >= MaxAttempts) THEN Ends("failed")
  ELSE /\ task' = "queued" /\ wait' = Delay
       /\ attempts' = IF Bounded THEN attempts ELSE 0
       /\ UNCHANGED job

OldRun == /\ old = "claimed" /\ old' = "idle"
          /\ oldRanNew' = (oldRanNew \/ (migrated /\ Kind # "gone"))
          /\ IF Kind = "new" THEN Unknown ELSE Ends("done")
          /\ UNCHANGED <<migrated, new, newW, time>>

NewClaim == /\ new = "up" /\ newW = "idle" /\ Claimable
            /\ newW' = "claimed" /\ task' = "running" /\ attempts' = attempts + 1
            /\ UNCHANGED <<migrated, new, old, job, wait, time, oldRanNew>>
NewRun == /\ newW = "claimed" /\ newW' = "idle"
          /\ IF Kind = "gone" THEN Unknown ELSE Ends("done")
          /\ UNCHANGED <<migrated, new, old, time, oldRanNew>>

Old == Guard \/ OldClaim \/ OldRun
New == Migrate \/ Enqueue \/ NewClaim \/ NewRun
Next == Old \/ New \/ Tick \/ Ready \/ OldStops
Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(New) /\ WF_vars(Old) /\ WF_vars(Tick) /\ WF_vars(Ready)
        /\ WF_vars(OldStops)

(* Once the new release migrated the database, the old one's code runs none  *)
(* of its tasks.                                                             *)
NoOldCodeOnNewTasks == ~oldRanNew
(* A task the new release queued is not lost to a worker of the old one.     *)
NewTaskNotLost == Kind # "gone" => task # "failed"
(* The job ends, and is not shown as running with no task behind it.         *)
JobEnds == <>(job \in {"done", "failed"})
=============================================================================
