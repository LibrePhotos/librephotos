----------------------------- MODULE JobRetry -----------------------------
(***************************************************************************)
(* A job's head task and the step chained after it (queue.enqueue_chain),  *)
(* with the attempts the queue runs of the head.                           *)
(*                                                                         *)
(* store.claim hands the job's unstarted row to the head (_hand_job_to,    *)
(* LongRunningJob.claimed_by_task). The head calls LongRunningJob.claim    *)
(* (UPDATE where finished=False and started_at IS NULL; None makes it     *)
(* return), then either works inline and completes the job (FanOut =      *)
(* FALSE: cluster_all_faces, train_faces) or lists its items, resets the   *)
(* progress to 0 of 2 and queues one piece per item (FanOut = TRUE:        *)
(* scan_photos, _begin_photo_scan, reapply_date_rules, write_photos). A    *)
(* piece counts its item once (CountedJobItem, update_scan_counter) and    *)
(* the count that reaches the target finishes the job.                    *)
(*                                                                         *)
(* An attempt can be killed: the pool requeues the head at once            *)
(* (Pool.replace / Pool.shutdown -> store.requeue_worker -> _lost with     *)
(* worker_gone). Under AllowStall a live attempt can miss renewing its     *)
(* lease and go on running while the reaper requeues the head              *)
(* (store.requeue_expired -> _lost, fenced by #3170). store.succeed is     *)
(* fenced to the attempt that holds the head row.                          *)
(*                                                                         *)
(* Design: "old" is the code before #3171 (no takeover); "reclaim" its    *)
(* first version (any later claim of the head reopened the job row);       *)
(* "fixed" the code: _settle_job, in _lost's transaction, reopens the     *)
(* job row for the retry only when the worker is gone and the job left no  *)
(* trace (no other task with its job_id, no CountedJobItem), fails it when *)
(* the lease expired and it left no trace, and fails it on the last        *)
(* attempt when it left no trace. TraceCheck = FALSE and FailOnExpiry =    *)
(* FALSE are mutations of "fixed".                                         *)
(*                                                                         *)
(* Not modelled: a fan-out is one step here, so a head killed half way     *)
(* through queuing its pieces is out of scope.                            *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS MaxAttempts, MaxCrashes, FanOut, AllowStall, Design,
          TraceCheck, FailOnExpiry

Attempts == 1..MaxAttempts
Items == {1, 2}
Alive == {"claimjob", "working", "ending"}

VARIABLES task, attempts, holder, lease, pc, jobStarted, owner, jobFinished,
          jobFailed, workDone, progress, target, queued, counted, successor,
          crashes, stalls, staleWrite

vars == <<task, attempts, holder, lease, pc, jobStarted, owner, jobFinished,
          jobFailed, workDone, progress, target, queued, counted, successor,
          crashes, stalls, staleWrite>>

TypeOK ==
  /\ task \in {"queued", "running", "gone", "failed"}
  /\ attempts \in 0..MaxAttempts
  /\ holder \in 0..MaxAttempts
  /\ lease \in {"none", "fresh", "expired"}
  /\ pc \in [Attempts -> {"none", "claimjob", "working", "ending", "done", "dead"}]
  /\ jobStarted \in BOOLEAN
  /\ owner \in 0..MaxAttempts
  /\ jobFinished \in BOOLEAN
  /\ jobFailed \in BOOLEAN
  /\ workDone \in BOOLEAN
  /\ progress \in 0..2
  /\ target \in {0, 2}
  /\ queued \in [Items -> 0..MaxAttempts]
  /\ counted \in [Items -> BOOLEAN]
  /\ successor \in {"waiting", "queued", "cancelled"}
  /\ crashes \in 0..MaxCrashes
  /\ stalls \in 0..1
  /\ staleWrite \in BOOLEAN

Init ==
  /\ task = "queued"
  /\ attempts = 0
  /\ holder = 0
  /\ lease = "none"
  /\ pc = [a \in Attempts |-> "none"]
  /\ jobStarted = FALSE
  /\ owner = 0
  /\ jobFinished = FALSE
  /\ jobFailed = FALSE
  /\ workDone = FALSE
  /\ progress = 0
  /\ target = 0
  /\ queued = [i \in Items |-> 0]
  /\ counted = [i \in Items |-> FALSE]
  /\ successor = "waiting"
  /\ crashes = 0
  /\ stalls = 0
  /\ staleWrite = FALSE

NoTrace == \A i \in Items : queued[i] = 0 /\ ~counted[i]
Clean == ~TraceCheck \/ NoTrace

(* store.claim; under "reclaim" it also reopened a started, unfinished row. *)
ClaimTask ==
  /\ task = "queued"
  /\ attempts < MaxAttempts
  /\ LET a == attempts + 1 IN
     /\ task' = "running"
     /\ attempts' = a
     /\ holder' = a
     /\ lease' = "fresh"
     /\ pc' = [pc EXCEPT ![a] = "claimjob"]
  /\ IF Design = "reclaim" /\ jobStarted /\ ~jobFinished
     THEN jobStarted' = FALSE
     ELSE UNCHANGED jobStarted
  /\ UNCHANGED <<owner, jobFinished, jobFailed, workDone, progress, target,
                 queued, counted, successor, crashes, stalls, staleWrite>>

(* LongRunningJob.claim *)
ClaimJob(a) ==
  /\ pc[a] = "claimjob"
  /\ IF ~jobFinished /\ ~jobStarted
     THEN /\ jobStarted' = TRUE
          /\ owner' = a
          /\ pc' = [pc EXCEPT ![a] = "working"]
     ELSE /\ pc' = [pc EXCEPT ![a] = "ending"]
          /\ UNCHANGED <<jobStarted, owner>>
  /\ UNCHANGED <<task, attempts, holder, lease, jobFinished, jobFailed, workDone,
                 progress, target, queued, counted, successor, crashes, stalls,
                 staleWrite>>

(* The inline work, then lrj.complete() (LongRunningJob._end where          *)
(* finished=False). A write by an attempt that no longer owns the job is   *)
(* a stale write.                                                          *)
Work(a) ==
  /\ ~FanOut
  /\ pc[a] = "working"
  /\ workDone' = TRUE
  /\ IF ~jobFinished
     THEN /\ jobFinished' = TRUE
          /\ staleWrite' = (staleWrite \/ owner /= a)
     ELSE UNCHANGED <<jobFinished, staleWrite>>
  /\ pc' = [pc EXCEPT ![a] = "ending"]
  /\ UNCHANGED <<task, attempts, holder, lease, jobStarted, owner, jobFailed,
                 progress, target, queued, counted, successor, crashes, stalls>>

(* The fan-out: update_progress(current=0, target=2), then one piece per   *)
(* item. The pieces are queued also for an ended job; they count nothing.  *)
Begin(a) ==
  /\ FanOut
  /\ pc[a] = "working"
  /\ workDone' = TRUE
  /\ IF ~jobFinished
     THEN /\ progress' = 0
          /\ target' = 2
          /\ staleWrite' = (staleWrite \/ owner /= a)
     ELSE UNCHANGED <<progress, target, staleWrite>>
  /\ queued' = [i \in Items |-> queued[i] + 1]
  /\ pc' = [pc EXCEPT ![a] = "ending"]
  /\ UNCHANGED <<task, attempts, holder, lease, jobStarted, owner, jobFinished,
                 jobFailed, counted, successor, crashes, stalls>>

(* A piece: update_scan_counter(job_id, item=...). *)
Piece(i) ==
  /\ queued[i] > 0
  /\ queued' = [queued EXCEPT ![i] = @ - 1]
  /\ IF ~jobFinished /\ ~counted[i]
     THEN /\ counted' = [counted EXCEPT ![i] = TRUE]
          /\ progress' = progress + 1
          /\ jobFinished' = (progress + 1 >= target)
     ELSE UNCHANGED <<counted, progress, jobFinished>>
  /\ UNCHANGED <<task, attempts, holder, lease, pc, jobStarted, owner, jobFailed,
                 workDone, target, successor, crashes, stalls, staleWrite>>

(* store.succeed, fenced: only the attempt that holds the head row ends it; *)
(* _job_went_through releases or cancels the chained step.                 *)
Succeed(a) ==
  /\ pc[a] = "ending"
  /\ IF holder = a /\ task = "running"
     THEN /\ task' = "gone"
          /\ holder' = 0
          /\ lease' = "none"
          /\ successor' = IF successor = "waiting"
                          THEN IF jobFailed THEN "cancelled" ELSE "queued"
                          ELSE successor
     ELSE UNCHANGED <<task, holder, lease, successor>>
  /\ pc' = [pc EXCEPT ![a] = "done"]
  /\ UNCHANGED <<attempts, jobStarted, owner, jobFinished, jobFailed, workDone,
                 progress, target, queued, counted, crashes, stalls, staleWrite>>

FailJob ==
  /\ jobFinished' = TRUE
  /\ jobFailed' = TRUE

(* store._lost and _settle_job, one transaction. gone: requeue_worker.     *)
Lost(gone) ==
  /\ holder' = 0
  /\ lease' = "none"
  /\ IF attempts >= MaxAttempts
     THEN /\ task' = "failed"
          /\ successor' = IF successor = "waiting" THEN "cancelled" ELSE successor
          /\ UNCHANGED jobStarted
          /\ IF Design = "fixed" /\ ~jobFinished /\ Clean
             THEN FailJob
             ELSE UNCHANGED <<jobFinished, jobFailed>>
     ELSE /\ task' = "queued"
          /\ UNCHANGED successor
          /\ IF Design = "fixed" /\ gone /\ ~jobFinished /\ Clean
             THEN /\ jobStarted' = FALSE
                  /\ UNCHANGED <<jobFinished, jobFailed>>
             ELSE /\ UNCHANGED jobStarted
                  /\ IF Design = "fixed" /\ ~gone /\ FailOnExpiry
                        /\ ~jobFinished /\ Clean
                     THEN FailJob
                     ELSE UNCHANGED <<jobFinished, jobFailed>>

(* A hard kill; Pool.replace requeues what the process held. *)
Crash(a) ==
  /\ pc[a] \in Alive
  /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ pc' = [pc EXCEPT ![a] = "dead"]
  /\ IF holder = a /\ task = "running"
     THEN Lost(TRUE)
     ELSE UNCHANGED <<task, holder, lease, successor, jobStarted, jobFinished,
                      jobFailed>>
  /\ UNCHANGED <<attempts, owner, workDone, progress, target, queued, counted,
                 stalls, staleWrite>>

(* A live attempt misses renewing for a whole lease and runs on. *)
Stall(a) ==
  /\ AllowStall
  /\ stalls < 1
  /\ pc[a] \in Alive
  /\ holder = a
  /\ task = "running"
  /\ lease = "fresh"
  /\ stalls' = stalls + 1
  /\ lease' = "expired"
  /\ UNCHANGED <<task, attempts, holder, pc, jobStarted, owner, jobFinished,
                 jobFailed, workDone, progress, target, queued, counted,
                 successor, crashes, staleWrite>>

(* Worker._renew before the reaper came by. *)
Renew(a) ==
  /\ pc[a] \in Alive
  /\ holder = a
  /\ task = "running"
  /\ lease = "expired"
  /\ lease' = "fresh"
  /\ UNCHANGED <<task, attempts, holder, pc, jobStarted, owner, jobFinished,
                 jobFailed, workDone, progress, target, queued, counted,
                 successor, crashes, stalls, staleWrite>>

(* store.requeue_expired, fenced to the expired holder (#3170). *)
Reaper ==
  /\ task = "running"
  /\ lease = "expired"
  /\ Lost(FALSE)
  /\ UNCHANGED <<attempts, pc, owner, workDone, progress, target, queued,
                 counted, crashes, stalls, staleWrite>>

Quiet ==
  /\ task \in {"gone", "failed"}
  /\ \A i \in Items : queued[i] = 0
  /\ \A a \in Attempts : pc[a] \in {"none", "done", "dead"}

(* cleanup.fail_stuck_jobs, after STUCK_JOB_HOURS. *)
FailStuck ==
  /\ Quiet
  /\ ~jobFinished
  /\ FailJob
  /\ UNCHANGED <<task, attempts, holder, lease, pc, jobStarted, owner, workDone,
                 progress, target, queued, counted, successor, crashes, stalls,
                 staleWrite>>

Next ==
  \/ ClaimTask \/ Reaper \/ FailStuck
  \/ \E a \in Attempts : ClaimJob(a) \/ Work(a) \/ Begin(a) \/ Succeed(a)
                         \/ Crash(a) \/ Stall(a) \/ Renew(a)
  \/ \E i \in Items : Piece(i)

Spec == Init /\ [][Next]_vars
        /\ WF_vars(ClaimTask) /\ WF_vars(Reaper) /\ WF_vars(FailStuck)
        /\ \A a \in Attempts : WF_vars(ClaimJob(a)) /\ WF_vars(Work(a))
                               /\ WF_vars(Begin(a)) /\ WF_vars(Succeed(a))
        /\ \A i \in Items : WF_vars(Piece(i))

(* ---- Promises ---- *)
(* Two attempts never work on the job at once. *)
NoTwoAttemptsWork == Cardinality({a \in Attempts : pc[a] = "working"}) <= 1
(* Only the attempt that owns the job writes its outcome or progress. *)
NoStaleJobWrite == ~staleWrite
(* The head row is gone only once the work ran or the job failed. *)
SucceededMeansWorked == task = "gone" => (workDone \/ jobFailed)
(* The chained step starts only after the work it waits for. *)
SuccessorAfterWork == successor = "queued" => workDone
(* A job completed without failing did its work and reached its target. *)
CompletedMeansDone ==
  (jobFinished /\ ~jobFailed) => (workDone /\ (FanOut => progress = target))
(* Once nothing is left to run, the job has ended without the stuck-job  *)
(* cleanup.                                                              *)
NoStuckJob == Quiet => jobFinished
(* The job row ends. *)
JobEnds == <>jobFinished
=============================================================================
