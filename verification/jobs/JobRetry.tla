----------------------------- MODULE JobRetry -----------------------------
(***************************************************************************)
(* A job's head task and the step chained after it (queue.enqueue_chain).  *)
(*                                                                         *)
(* The head task runs e.g. scan_photos / cluster_all_faces: it first calls *)
(* LongRunningJob.claim (UPDATE WHERE job_id AND finished=False AND        *)
(* started_at IS NULL), works, then lrj.complete(). The queue retries a    *)
(* task whose worker was killed (Pool.replace -> store.requeue_worker ->   *)
(* _lost), up to max_attempts. store.succeed releases the chained step     *)
(* when _job_went_through. The hourly cleanup (cleanup.fail_stuck_jobs)    *)
(* fails an unfinished job that no open task names once it is silent for  *)
(* STUCK_JOB_HOURS.                                                        *)
(*                                                                         *)
(* ReclaimOnRetry: the code since #3171 -- store.claim hands the job's    *)
(* unstarted row to the task (LongRunningJob.claimed_by_task) and, when it *)
(* claims that same task again, clears the unfinished row's started_at, so *)
(* the retry's LongRunningJob.claim takes over the job row its earlier     *)
(* attempt started. FALSE is the code before it.                           *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxAttempts, MaxCrashes, ReclaimOnRetry

VARIABLES task, attempts, wpc, startedBy, jobFinished, jobFailed,
          workDone, successor, crashes

vars == <<task, attempts, wpc, startedBy, jobFinished, jobFailed,
          workDone, successor, crashes>>

TypeOK ==
  /\ task \in {"queued", "running", "gone", "failed"}
  /\ attempts \in 0..(MaxAttempts + 1)
  /\ wpc \in {"idle", "claimjob", "working", "ending", "dead"}
  /\ startedBy \in 0..(MaxAttempts + 1)
  /\ jobFinished \in BOOLEAN
  /\ jobFailed \in BOOLEAN
  /\ workDone \in BOOLEAN
  /\ successor \in {"waiting", "queued", "cancelled"}
  /\ crashes \in 0..MaxCrashes

Init ==
  /\ task = "queued"
  /\ attempts = 0
  /\ wpc = "idle"
  /\ startedBy = 0
  /\ jobFinished = FALSE
  /\ jobFailed = FALSE
  /\ workDone = FALSE
  /\ successor = "waiting"
  /\ crashes = 0

Unchanged(vs) == UNCHANGED vs

(* store.claim *)
ClaimTask ==
  /\ wpc = "idle" /\ task = "queued"
  /\ task' = "running" /\ attempts' = attempts + 1 /\ wpc' = "claimjob"
  /\ UNCHANGED <<startedBy, jobFinished, jobFailed, workDone, successor, crashes>>

(* LongRunningJob.claim(user, type, job_id): None -> the task returns.   *)
(* Under ReclaimOnRetry, startedBy < attempts is store._hand_job_to having *)
(* reopened the row for a later claim of the same task.                    *)
ClaimJob ==
  /\ wpc = "claimjob"
  /\ IF ~jobFinished /\ (startedBy = 0 \/ (ReclaimOnRetry /\ startedBy < attempts))
     THEN /\ startedBy' = attempts /\ wpc' = "working"
     ELSE /\ wpc' = "ending" /\ UNCHANGED startedBy
  /\ UNCHANGED <<task, attempts, jobFinished, jobFailed, workDone, successor, crashes>>

(* The work, then lrj.complete() (LongRunningJob._end WHERE finished=False). *)
Work ==
  /\ wpc = "working"
  /\ IF ~jobFinished
     THEN /\ workDone' = TRUE /\ jobFinished' = TRUE
     ELSE UNCHANGED <<workDone, jobFinished>>
  /\ wpc' = "ending"
  /\ UNCHANGED <<task, attempts, startedBy, jobFailed, successor, crashes>>

(* store.succeed: _job_went_through (no row, or not cancelled and not      *)
(* failed) releases the successor; the row is deleted.                     *)
Succeed ==
  /\ wpc = "ending"
  /\ task' = "gone"
  /\ successor' = IF successor = "waiting"
                  THEN IF ~jobFailed THEN "queued" ELSE "cancelled"
                  ELSE successor
  /\ wpc' = "idle"
  /\ UNCHANGED <<attempts, startedBy, jobFinished, jobFailed, workDone, crashes>>

(* A hard kill while the task runs; the pool requeues it (_lost). *)
CrashAndRequeue ==
  /\ wpc \in {"claimjob", "working", "ending"}
  /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ wpc' = "idle"
  /\ IF attempts >= MaxAttempts
     THEN /\ task' = "failed"
          /\ successor' = IF successor = "waiting" THEN "cancelled" ELSE successor
     ELSE /\ task' = "queued" /\ UNCHANGED successor
  /\ UNCHANGED <<attempts, startedBy, jobFinished, jobFailed, workDone>>

(* cleanup.fail_stuck_jobs: unfinished, silent, named by no open task. *)
FailStuck ==
  /\ ~jobFinished
  /\ task \in {"gone", "failed"}
  /\ jobFinished' = TRUE /\ jobFailed' = TRUE
  /\ UNCHANGED <<task, attempts, wpc, startedBy, workDone, successor, crashes>>

Next == ClaimTask \/ ClaimJob \/ Work \/ Succeed \/ CrashAndRequeue \/ FailStuck

Spec == Init /\ [][Next]_vars /\ WF_vars(ClaimTask) /\ WF_vars(ClaimJob)
        /\ WF_vars(Work) /\ WF_vars(Succeed) /\ WF_vars(FailStuck)

(* The queue retried the task, so its row is gone only once the work ran   *)
(* (or the job was failed for a reason the user sees).                     *)
SucceededMeansWorked == task = "gone" => (workDone \/ jobFailed)
(* The chained step starts only after the work it waits for. *)
SuccessorAfterWork == successor = "queued" => workDone
(* The row ends: jobs do not stay "running" forever. *)
JobEnds == <>jobFinished
=============================================================================
