----------------------------- MODULE JobRetry -----------------------------
(***************************************************************************)
(* A job's head task and the step chained after it (queue.enqueue_chain),  *)
(* with the attempts the queue runs of the head.                           *)
(*                                                                         *)
(* store.claim hands the job's unstarted row to the head (_hand_job_to,    *)
(* LongRunningJob.claimed_by_task: held). The head calls                   *)
(* LongRunningJob.claim (UPDATE where finished=False and started_at IS     *)
(* NULL; None makes it return), then works inline and completes the job    *)
(* (FanOut = FALSE: cluster_all_faces, train_faces), or resets the         *)
(* progress to 0 of 2 and then queues all its pieces and lets go of the    *)
(* job in one commit (FanOut = TRUE: queue.enqueue_pieces, enqueue_group:  *)
(* scan_photos, _queue_per_photo_tasks, reapply_date_rules_job,            *)
(* write_library_metadata, scan_faces). Atomic = FALSE is the code up to   *)
(* 1.7.0, one commit per piece. A piece counts its item once               *)
(* (CountedJobItem,                                                        *)
(* update_scan_counter) and the count that reaches the target finishes the *)
(* job. When the head returns, store.succeed first lets go of the job      *)
(* (_let_go_of_job: claimed_by_task = NULL, its own commit), then ends the *)
(* head row and releases or cancels the chained step.                      *)
(*                                                                         *)
(* An attempt can be killed: the pool requeues the head at once            *)
(* (Pool.replace / Pool.shutdown -> store.requeue_worker -> _lost with     *)
(* worker_gone), or the whole host vanishes (a Docker kill) and the lease  *)
(* runs out. A worker can abandon a head when recording its end raises a   *)
(* DatabaseError (Worker.run_one): the row stays running, nobody renews    *)
(* it. Under AllowStall a live attempt misses renewing its lease. The      *)
(* reaper of its own pool renews a lapsed lease only while the holder's    *)
(* WorkerProcess row still names the task (Pool.still_runs; VouchByTask =  *)
(* FALSE is the mutation that only asked whether the process is alive);    *)
(* with CrossPool the reaper is another host's, which cannot tell, and     *)
(* requeues the head (_lost, fenced by #3170).                             *)
(*                                                                         *)
(* Design: "old" is the code before #3171 (no takeover); "reclaim" its    *)
(* first version (any later claim of the head reopened the job row);       *)
(* "traced" its second (a trace of tasks or counted items left the job to  *)
(* its pieces, no let-go, no liveness check); "fixed" the code:            *)
(* _settle_job, in _lost's transaction, for a job its head still holds:    *)
(* worker gone and no trace -> reopen for the retry; otherwise fail it.    *)
(* TraceCheck = FALSE (only task rows count as a trace) and                *)
(* FailOnExpiry = FALSE are mutations of "fixed".                          *)
(* A head can also raise (MaxRaises times): an argument this release does  *)
(* not take, a database error nothing catches. SettleRaise = FALSE is the  *)
(* code before 1.8.0, where store.fail ended the task and left its job     *)
(* running.                                                                *)
(* Quitting (Stop): the attempt ends at a checkpoint (Worker.run_one ->     *)
(* store.put_back) or Pool.shutdown kills it (put_back_of_worker). It is   *)
(* put back like a killed one, but not counted: attempts is the number of  *)
(* runs, Counted the column QueuedTask.attempts. StopCounts is the code up *)
(* to 1.7.0 for a worker killed at the end of the grace.                   *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS MaxAttempts, MaxCrashes, FanOut, AllowStall, CrossPool, Design,
          TraceCheck, FailOnExpiry, VouchByTask, MaxRaises, SettleRaise,
          MaxStops, StopCounts, Atomic

Attempts == 1..(MaxAttempts + MaxStops)
Items == {1, 2}
Alive == {"claimjob", "working", "ending", "ended"}
Fixed == Design = "fixed"

VARIABLES task, attempts, holder, lease, pc, fan, held, jobStarted, owner,
          jobFinished, jobFailed, workDone, progress, target, queued, counted,
          successor, crashes, stalls, staleWrite, liveFailed, abandoned,
          idleVouched, raises, stops

vars == <<task, attempts, holder, lease, pc, fan, held, jobStarted, owner,
          jobFinished, jobFailed, workDone, progress, target, queued, counted,
          successor, crashes, stalls, staleWrite, liveFailed, abandoned,
          idleVouched, raises, stops>>

TypeOK ==
  /\ task \in {"queued", "running", "gone", "failed"}
  /\ attempts \in 0..(MaxAttempts + MaxStops)
  /\ holder \in 0..(MaxAttempts + MaxStops)
  /\ lease \in {"none", "fresh", "expired"}
  /\ pc \in [Attempts -> {"none", "done", "dead"} \cup Alive]
  /\ fan \in [Attempts -> 0..2]
  /\ held \in BOOLEAN
  /\ jobStarted \in BOOLEAN
  /\ owner \in 0..(MaxAttempts + MaxStops)
  /\ jobFinished \in BOOLEAN
  /\ jobFailed \in BOOLEAN
  /\ workDone \in BOOLEAN
  /\ progress \in 0..2
  /\ target \in {0, 2}
  /\ queued \in [Items -> 0..(MaxAttempts + MaxStops)]
  /\ counted \in [Items -> BOOLEAN]
  /\ successor \in {"waiting", "queued", "cancelled"}
  /\ crashes \in 0..MaxCrashes
  /\ stalls \in 0..1
  /\ staleWrite \in BOOLEAN
  /\ liveFailed \in BOOLEAN
  /\ abandoned \in [Attempts -> BOOLEAN]
  /\ idleVouched \in BOOLEAN
  /\ raises \in 0..MaxRaises
  /\ stops \in 0..MaxStops

Init ==
  /\ task = "queued"
  /\ attempts = 0
  /\ holder = 0
  /\ lease = "none"
  /\ pc = [a \in Attempts |-> "none"]
  /\ fan = [a \in Attempts |-> 0]
  /\ held = FALSE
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
  /\ liveFailed = FALSE
  /\ abandoned = [a \in Attempts |-> FALSE]
  /\ idleVouched = FALSE
  /\ raises = 0
  /\ stops = 0

Counted == IF StopCounts THEN attempts ELSE attempts - stops

JobVars == <<jobStarted, owner, jobFinished, jobFailed, workDone, progress,
             target, queued, counted, staleWrite>>

(* store.claim -> _hand_job_to; under "reclaim" a later claim reopened a  *)
(* started, unfinished row.                                               *)
ClaimTask ==
  /\ task = "queued"
  /\ Counted < MaxAttempts
  /\ LET a == attempts + 1 IN
     /\ task' = "running"
     /\ attempts' = a
     /\ holder' = a
     /\ lease' = "fresh"
     /\ pc' = [pc EXCEPT ![a] = "claimjob"]
  /\ held' = (held \/ (attempts = 0 /\ ~jobStarted /\ ~jobFinished))
  /\ IF Design = "reclaim" /\ jobStarted /\ ~jobFinished
     THEN jobStarted' = FALSE
     ELSE UNCHANGED jobStarted
  /\ UNCHANGED <<fan, owner, jobFinished, jobFailed, workDone, progress, target,
                 queued, counted, successor, crashes, stalls, staleWrite,
                 liveFailed, abandoned, idleVouched, raises, stops>>

(* LongRunningJob.claim *)
ClaimJob(a) ==
  /\ pc[a] = "claimjob"
  /\ IF ~jobFinished /\ ~jobStarted
     THEN /\ jobStarted' = TRUE
          /\ owner' = a
          /\ pc' = [pc EXCEPT ![a] = "working"]
     ELSE /\ pc' = [pc EXCEPT ![a] = "ending"]
          /\ UNCHANGED <<jobStarted, owner>>
  /\ UNCHANGED <<task, attempts, holder, lease, fan, held, jobFinished, jobFailed,
                 workDone, progress, target, queued, counted, successor, crashes,
                 stalls, staleWrite, liveFailed, abandoned, idleVouched, raises, stops>>

(* The inline work, then lrj.complete() (refused once the job ended). *)
Work(a) ==
  /\ ~FanOut
  /\ pc[a] = "working"
  /\ workDone' = TRUE
  /\ IF ~jobFinished
     THEN /\ jobFinished' = TRUE
          /\ staleWrite' = (staleWrite \/ owner /= a)
     ELSE UNCHANGED <<jobFinished, staleWrite>>
  /\ pc' = [pc EXCEPT ![a] = "ending"]
  /\ UNCHANGED <<task, attempts, holder, lease, fan, held, jobStarted, owner,
                 jobFailed, progress, target, queued, counted, successor,
                 crashes, stalls, liveFailed, abandoned, idleVouched, raises, stops>>

(* store.add_pieces: first update_progress(0, 2), its own commit; then, in *)
(* one commit, every piece is queued and the job left to them, unless the  *)
(* job has ended.                                                          *)
Target(a) ==
  /\ FanOut
  /\ Atomic
  /\ pc[a] = "working"
  /\ fan[a] = 0
  /\ fan' = [fan EXCEPT ![a] = 1]
  /\ IF ~jobFinished
     THEN /\ progress' = 0
          /\ target' = 2
          /\ staleWrite' = (staleWrite \/ owner /= a)
     ELSE UNCHANGED <<progress, target, staleWrite>>
  /\ UNCHANGED <<task, attempts, holder, lease, pc, held, jobStarted, owner,
                 jobFinished, jobFailed, workDone, queued, counted, successor,
                 crashes, stalls, liveFailed, abandoned, idleVouched, raises, stops>>

QueueAll(a) ==
  /\ FanOut
  /\ Atomic
  /\ pc[a] = "working"
  /\ fan[a] = 1
  /\ fan' = [fan EXCEPT ![a] = 2]
  /\ IF ~jobFinished
     THEN /\ queued' = [i \in Items |-> queued[i] + 1]
          /\ workDone' = TRUE
          /\ held' = FALSE
     ELSE UNCHANGED <<queued, workDone, held>>
  /\ UNCHANGED <<task, attempts, holder, lease, pc, jobStarted, owner,
                 jobFinished, jobFailed, progress, target, counted, successor,
                 crashes, stalls, staleWrite, liveFailed, abandoned, idleVouched,
                 raises, stops>>

(* One step of the old fan-out: before the first item update_progress(0, 2)     *)
(* (refused once the job ended), then enqueue_task of the next item, each *)
(* its own commit.                                                         *)
Enqueue(a) ==
  /\ FanOut
  /\ ~Atomic
  /\ pc[a] = "working"
  /\ fan[a] < 2
  /\ IF fan[a] = 0 /\ ~jobFinished
     THEN /\ progress' = 0
          /\ target' = 2
          /\ staleWrite' = (staleWrite \/ owner /= a)
     ELSE UNCHANGED <<progress, target, staleWrite>>
  /\ queued' = [queued EXCEPT ![fan[a] + 1] = @ + 1]
  /\ fan' = [fan EXCEPT ![a] = @ + 1]
  /\ workDone' = (workDone \/ fan[a] + 1 = 2)
  /\ UNCHANGED <<task, attempts, holder, lease, pc, held, jobStarted, owner,
                 jobFinished, jobFailed, counted, successor, crashes, stalls,
                 liveFailed, abandoned, idleVouched, raises, stops>>

(* The fan-out head returns after queuing its last item. *)
Return(a) ==
  /\ FanOut
  /\ pc[a] = "working"
  /\ fan[a] = 2
  /\ pc' = [pc EXCEPT ![a] = "ending"]
  /\ UNCHANGED <<task, attempts, holder, lease, fan, held, JobVars, successor,
                 crashes, stalls, liveFailed, abandoned, idleVouched, raises, stops>>

(* A piece: update_scan_counter(job_id, item=...), its row deleted. *)
Piece(i) ==
  /\ queued[i] > 0
  /\ queued' = [queued EXCEPT ![i] = @ - 1]
  /\ IF ~jobFinished /\ ~counted[i]
     THEN /\ counted' = [counted EXCEPT ![i] = TRUE]
          /\ progress' = progress + 1
          /\ jobFinished' = (progress + 1 >= target)
     ELSE UNCHANGED <<counted, progress, jobFinished>>
  /\ UNCHANGED <<task, attempts, holder, lease, pc, fan, held, jobStarted, owner,
                 jobFailed, workDone, target, successor, crashes, stalls,
                 staleWrite, liveFailed, abandoned, idleVouched, raises, stops>>

Holds(a) == holder = a /\ task = "running"

(* store.succeed, first commit (fixed only): _let_go_of_job. *)
LetGo(a) ==
  /\ Fixed
  /\ pc[a] = "ending"
  /\ IF Holds(a) THEN held' = FALSE ELSE UNCHANGED held
  /\ pc' = [pc EXCEPT ![a] = "ended"]
  /\ UNCHANGED <<task, attempts, holder, lease, fan, jobStarted, owner,
                 jobFinished, jobFailed, workDone, progress, target, queued,
                 counted, successor, crashes, stalls, staleWrite, liveFailed,
                 abandoned, idleVouched, raises, stops>>

(* store.succeed, fenced: only the attempt that holds the head row ends it; *)
(* _job_went_through releases or cancels the chained step.                 *)
Succeed(a) ==
  /\ pc[a] = IF Fixed THEN "ended" ELSE "ending"
  /\ IF Holds(a)
     THEN /\ task' = "gone"
          /\ holder' = 0
          /\ lease' = "none"
          /\ successor' = IF successor = "waiting"
                          THEN IF jobFailed THEN "cancelled" ELSE "queued"
                          ELSE successor
     ELSE UNCHANGED <<task, holder, lease, successor>>
  /\ pc' = [pc EXCEPT ![a] = "done"]
  /\ UNCHANGED <<attempts, fan, held, jobStarted, owner, jobFinished, jobFailed,
                 workDone, progress, target, queued, counted, crashes, stalls,
                 staleWrite, liveFailed, abandoned, idleVouched, raises, stops>>

Trace ==
  \/ \E i \in Items : queued[i] > 0
  \/ (TraceCheck /\ \E i \in Items : counted[i])

(* What _settle_job does: "none", "reopen" or "fail". *)
Settle(gone, retried) ==
  IF Fixed
  THEN IF ~held \/ jobFinished THEN "none"
       ELSE IF ~Trace /\ gone /\ retried THEN "reopen"
       ELSE IF ~gone /\ retried /\ ~FailOnExpiry THEN "none"
       ELSE "fail"
  ELSE IF Design = "traced"
  THEN IF jobFinished \/ Trace THEN "none"
       ELSE IF gone /\ retried THEN "reopen"
       ELSE "fail"
  ELSE "none"

(* store._lost and _settle_job, one transaction; who is the lost attempt, *)
(* counts whether it uses up an attempt.                                   *)
Lose(gone, who, counts) ==
  /\ holder' = 0
  /\ lease' = "none"
  /\ LET retried == ~counts \/ Counted < MaxAttempts
         act == Settle(gone, retried)
         others == IF gone THEN Attempts \ {who} ELSE Attempts
     IN /\ task' = IF retried THEN "queued" ELSE "failed"
        /\ successor' = IF ~retried /\ successor = "waiting"
                        THEN "cancelled" ELSE successor
        /\ jobStarted' = IF act = "reopen" THEN FALSE ELSE jobStarted
        /\ jobFinished' = (jobFinished \/ act = "fail")
        /\ jobFailed' = (jobFailed \/ act = "fail")
        /\ liveFailed' = (liveFailed \/
                          (act = "fail" /\ \E b \in others : pc[b] \in Alive))

Lost(gone, who) == Lose(gone, who, TRUE)

(* run_task catches what the head raised: store.fail, fenced, ends the    *)
(* head row and the chained step, and settles the job the head holds.     *)
Raise(a) ==
  /\ pc[a] \in {"claimjob", "working"}
  /\ raises < MaxRaises
  /\ raises' = raises + 1
  /\ pc' = [pc EXCEPT ![a] = "done"]
  /\ IF Holds(a)
     THEN LET fails == SettleRaise /\ Settle(FALSE, FALSE) = "fail" IN
          /\ task' = "failed"
          /\ holder' = 0
          /\ lease' = "none"
          /\ successor' = IF successor = "waiting" THEN "cancelled" ELSE successor
          /\ jobFinished' = (jobFinished \/ fails)
          /\ jobFailed' = (jobFailed \/ fails)
          /\ liveFailed' = (liveFailed \/
                            (fails /\ \E b \in Attempts \ {a} : pc[b] \in Alive))
     ELSE UNCHANGED <<task, holder, lease, successor, jobFinished, jobFailed,
                      liveFailed>>
  /\ UNCHANGED <<attempts, fan, held, jobStarted, owner, workDone, progress,
                 target, queued, counted, crashes, stalls, staleWrite, abandoned,
                 idleVouched, stops>>

(* A hard kill; Pool.replace requeues what the process held. *)
Crash(a) ==
  /\ pc[a] \in Alive
  /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ pc' = [pc EXCEPT ![a] = "dead"]
  /\ IF Holds(a)
     THEN Lost(TRUE, a)
     ELSE UNCHANGED <<task, holder, lease, successor, jobStarted, jobFinished,
                      jobFailed, liveFailed>>
  /\ UNCHANGED <<attempts, fan, held, owner, workDone, progress, target, queued,
                 counted, stalls, staleWrite, abandoned, idleVouched, raises, stops>>

(* LibrePhotos is closed; the next attempt runs when it is opened again.   *)
Stop(a) ==
  /\ pc[a] \in {"claimjob", "working"}
  /\ Holds(a)
  /\ stops < MaxStops
  /\ stops' = stops + 1
  /\ pc' = [pc EXCEPT ![a] = "dead"]
  /\ Lose(TRUE, a, StopCounts)
  /\ UNCHANGED <<attempts, fan, held, owner, workDone, progress, target, queued,
                 counted, crashes, stalls, staleWrite, abandoned, idleVouched, raises>>

(* The worker could not record the end (Worker.run_one catches a          *)
(* DatabaseError) and moves on; the head row stays running.                *)
Abandon(a) ==
  /\ pc[a] \in {"ending", "ended"}
  /\ ~\E b \in Attempts : abandoned[b]
  /\ pc' = [pc EXCEPT ![a] = "done"]
  /\ abandoned' = [abandoned EXCEPT ![a] = TRUE]
  /\ UNCHANGED <<task, attempts, holder, lease, fan, held, JobVars, successor,
                 crashes, stalls, liveFailed, idleVouched, raises, stops>>

(* The host goes away with the attempt (a Docker kill): nobody requeues. *)
Vanish(a) ==
  /\ pc[a] \in Alive
  /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ pc' = [pc EXCEPT ![a] = "dead"]
  /\ UNCHANGED <<task, attempts, holder, lease, fan, held, JobVars, successor,
                 stalls, liveFailed, abandoned, idleVouched, raises, stops>>

(* Nobody renews the lease of a head whose attempt no longer runs. *)
Expire ==
  /\ task = "running"
  /\ lease = "fresh"
  /\ pc[holder] \notin Alive
  /\ lease' = "expired"
  /\ UNCHANGED <<task, attempts, holder, pc, fan, held, JobVars, successor,
                 crashes, stalls, liveFailed, abandoned, idleVouched, raises, stops>>

(* A live attempt misses renewing for a whole lease (suspend, DB outage). *)
Stall(a) ==
  /\ AllowStall
  /\ stalls < 1
  /\ pc[a] \in Alive
  /\ Holds(a)
  /\ lease = "fresh"
  /\ stalls' = stalls + 1
  /\ lease' = "expired"
  /\ UNCHANGED <<task, attempts, holder, pc, fan, held, JobVars, successor,
                 crashes, liveFailed, abandoned, idleVouched, raises, stops>>

(* Worker._renew after the stall. *)
Renew(a) ==
  /\ pc[a] \in Alive
  /\ Holds(a)
  /\ lease = "expired"
  /\ lease' = "fresh"
  /\ UNCHANGED <<task, attempts, holder, pc, fan, held, JobVars, successor,
                 crashes, stalls, liveFailed, abandoned, idleVouched, raises, stops>>

SeesHolderAlive ==
  /\ Fixed
  /\ ~CrossPool
  /\ \/ pc[holder] \in Alive
     \/ ~VouchByTask /\ abandoned[holder]

(* Pool.requeue_expired of the holder's own pool: renews a live holder. *)
OwnReaper ==
  /\ task = "running"
  /\ lease = "expired"
  /\ SeesHolderAlive
  /\ lease' = "fresh"
  /\ idleVouched' = (idleVouched \/ pc[holder] \notin Alive)
  /\ UNCHANGED <<task, attempts, holder, pc, fan, held, JobVars, successor,
                 crashes, stalls, liveFailed, abandoned, raises, stops>>

(* store.requeue_expired for a holder the reaper cannot see alive. *)
Reaper ==
  /\ task = "running"
  /\ lease = "expired"
  /\ ~SeesHolderAlive
  /\ Lost(FALSE, holder)
  /\ UNCHANGED <<attempts, pc, fan, held, owner, workDone, progress, target,
                 queued, counted, crashes, stalls, staleWrite, abandoned, idleVouched, raises, stops>>

Quiet ==
  /\ task \in {"gone", "failed"}
  /\ \A i \in Items : queued[i] = 0
  /\ \A a \in Attempts : pc[a] \in {"none", "done", "dead"}

(* cleanup.fail_stuck_jobs, after STUCK_JOB_HOURS. *)
FailStuck ==
  /\ Quiet
  /\ ~jobFinished
  /\ jobFinished' = TRUE
  /\ jobFailed' = TRUE
  /\ UNCHANGED <<task, attempts, holder, lease, pc, fan, held, jobStarted, owner,
                 workDone, progress, target, queued, counted, successor, crashes,
                 stalls, staleWrite, liveFailed, abandoned, idleVouched, raises, stops>>

Next ==
  \/ ClaimTask \/ OwnReaper \/ Reaper \/ Expire \/ FailStuck
  \/ \E a \in Attempts : ClaimJob(a) \/ Work(a) \/ Enqueue(a) \/ Return(a)
                         \/ Target(a) \/ QueueAll(a)
                         \/ LetGo(a) \/ Succeed(a) \/ Crash(a) \/ Vanish(a)
                         \/ Abandon(a) \/ Stall(a) \/ Renew(a) \/ Raise(a)
                         \/ Stop(a)
  \/ \E i \in Items : Piece(i)

Spec == Init /\ [][Next]_vars
        /\ WF_vars(ClaimTask) /\ WF_vars(OwnReaper) /\ WF_vars(Reaper)
        /\ WF_vars(Expire) /\ WF_vars(FailStuck)
        /\ \A a \in Attempts : WF_vars(ClaimJob(a)) /\ WF_vars(Work(a))
                               /\ WF_vars(Enqueue(a)) /\ WF_vars(Return(a))
                               /\ WF_vars(Target(a)) /\ WF_vars(QueueAll(a))
                               /\ WF_vars(LetGo(a)) /\ WF_vars(Succeed(a))
        /\ \A i \in Items : WF_vars(Piece(i))

(* ---- Promises ---- *)
(* Two attempts never work on the job at once. *)
NoTwoAttemptsWork == Cardinality({a \in Attempts : pc[a] = "working"}) <= 1
(* Only the attempt that owns the job writes its outcome or progress. *)
NoStaleJobWrite == ~staleWrite
(* The reaper renews a lapsed lease only while its holder runs the task. *)
NoIdleVouch == ~idleVouched
(* The queue never fails a job while an attempt of its head still runs. *)
NoLiveHeadFailed == ~liveFailed
(* The head row is gone only once the work ran or the job failed. *)
SucceededMeansWorked == task = "gone" => (workDone \/ jobFailed)
(* Closing LibrePhotos, however often, does not fail a job.               *)
QuitKeepsJob ==
  jobFailed =>
    crashes + raises + stalls > 0 \/ \E a \in Attempts : abandoned[a]
(* Once all pieces are queued, losing the head does not fail the job.      *)
QueuedWorkGoesOn == Atomic /\ FanOut /\ workDone => ~jobFailed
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
(* The chained step is eventually queued or cancelled. *)
ChainEnds == <>(successor /= "waiting")
=============================================================================
