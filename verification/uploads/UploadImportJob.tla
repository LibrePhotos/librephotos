---- MODULE UploadImportJob ----
\* One sealed Import Uploads job (api/jobs/upload_import.py) counting the
\* uploads Ph, each processed by an import_uploaded_photo task of the
\* at-least-once queue (api/jobs/store.py claim / _lost / succeed), with
\* workers hard-killed (memory limit, OOM, deploy) at any point.
EXTENDS Naturals, FiniteSets

CONSTANTS Ph, MaxAttempts, MaxCrashes, RecordOnce, HookInTxn, SweepFinishes,
          SharedPhoto, KeyByUpload

\* SharedPhoto: the two uploads make one Photo (a RAW or a Live Photo video
\* adopted by the image uploaded first, file_handlers._adopt_as_variant), so
\* their tasks carry the same photo_id and different paths
PhotoOf(p) == IF SharedPhoto THEN "shared" ELSE p

\* KeyByUpload: item_key("upload", photo_id, path); FALSE is the mutation that
\* keys the count by the photo alone
CountKey(p) == IF KeyByUpload THEN p ELSE PhotoOf(p)

VARIABLES ts, attempts, processed, recorded, current, finished, requested,
          sweepPc, crashes

vars == <<ts, attempts, processed, recorded, current, finished, requested,
          sweepPc, crashes>>

Target == Cardinality(Ph)
Ended == {"acked", "failed"}

Init ==
  /\ ts = [p \in Ph |-> "queued"]
  /\ attempts = [p \in Ph |-> 0]
  /\ processed = [p \in Ph |-> FALSE]
  /\ recorded = {}
  /\ current = 0
  /\ finished = FALSE
  /\ requested = FALSE
  /\ sweepPc = "idle"
  /\ crashes = 0

\* store.claim: QUEUED -> RUNNING, attempts + 1
Claim(p) ==
  /\ ts[p] = "queued"
  /\ ts' = [ts EXCEPT ![p] = "run"]
  /\ attempts' = [attempts EXCEPT ![p] = @ + 1]
  /\ UNCHANGED <<processed, recorded, current, finished, requested, sweepPc, crashes>>

\* run_upload_steps then record_upload -> update_job_result:
\* progress_current + 1, committed (RecordOnce: first_count records the upload's
\* CountedJobItem, keyed by CountKey, in the same transaction, so a second
\* delivery counts nothing and goes on to the finish check)
Record(p) ==
  /\ ts[p] = "run"
  /\ processed' = [processed EXCEPT ![p] = TRUE]
  /\ IF RecordOnce /\ CountKey(p) \in recorded
       THEN UNCHANGED <<current, recorded>>
       ELSE /\ current' = current + 1
            /\ recorded' = recorded \cup {CountKey(p)}
  /\ ts' = [ts EXCEPT ![p] = "rec"]
  /\ UNCHANGED <<attempts, finished, requested, sweepPc, crashes>>

\* finish_job_if_complete: the conditional UPDATE finished=True, committed;
\* refresh_planner_stats() and _on_job_finished -> on_import_finished come after
\* (HookInTxn: on_import_finished runs in the transaction of the UPDATE, through
\* _FINISH_HOOKS_IN_TRANSACTION, so a kill rolls both back)
FinishCheck(p) ==
  /\ ts[p] = "rec"
  /\ IF ~finished /\ current >= Target
       THEN /\ finished' = TRUE
            /\ IF HookInTxn
                 THEN /\ requested' = TRUE
                      /\ ts' = [ts EXCEPT ![p] = "ack"]
                 ELSE /\ ts' = [ts EXCEPT ![p] = "hook"]
                      /\ UNCHANGED requested
       ELSE /\ ts' = [ts EXCEPT ![p] = "ack"]
            /\ UNCHANGED <<finished, requested>>
  /\ UNCHANGED <<attempts, processed, recorded, current, sweepPc, crashes>>

\* on_import_finished -> request_upload_followups(user)
Hook(p) ==
  /\ ts[p] = "hook"
  /\ requested' = TRUE
  /\ ts' = [ts EXCEPT ![p] = "ack"]
  /\ UNCHANGED <<attempts, processed, recorded, current, finished, sweepPc, crashes>>

\* worker.run_task -> store.succeed deletes the task
Ack(p) ==
  /\ ts[p] = "ack"
  /\ ts' = [ts EXCEPT ![p] = "acked"]
  /\ UNCHANGED <<attempts, processed, recorded, current, finished, requested, sweepPc, crashes>>

\* the worker dies holding the task: requeue_worker / requeue_expired -> _lost
Crash(p) ==
  /\ ts[p] \in {"run", "rec", "hook", "ack"}
  /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ ts' = [ts EXCEPT ![p] = IF attempts[p] >= MaxAttempts THEN "failed" ELSE "queued"]
  /\ UNCHANGED <<attempts, processed, recorded, current, finished, requested, sweepPc>>

NoOpenTask == \A p \in Ph : ts[p] \in Ended

\* sweep_upload_imports -> _lost_jobs / _finish_lost: lost_now.update(finished=True),
\* only for a job still short of its target (progress_current < progress_target)
SweepFlip ==
  /\ sweepPc = "idle"
  /\ ~finished /\ current < Target /\ NoOpenTask
  /\ finished' = TRUE
  /\ IF HookInTxn
       THEN /\ requested' = TRUE
            /\ UNCHANGED sweepPc
       ELSE /\ sweepPc' = "flipped"
            /\ UNCHANGED requested
  /\ UNCHANGED <<ts, attempts, processed, recorded, current, crashes>>

\* SweepFinishes: sweep_upload_imports -> _counted_jobs -> finish_job_if_complete,
\* for a sealed job that reached its target, whether or not its tasks are over
SweepFinish ==
  /\ SweepFinishes
  /\ sweepPc = "idle"
  /\ ~finished /\ current >= Target
  /\ finished' = TRUE
  /\ IF HookInTxn
       THEN /\ requested' = TRUE
            /\ UNCHANGED sweepPc
       ELSE /\ sweepPc' = "flipped"
            /\ UNCHANGED requested
  /\ UNCHANGED <<ts, attempts, processed, recorded, current, crashes>>

\* _finish_lost: update_job_result(record_lost), on_import_finished
SweepHook ==
  /\ sweepPc = "flipped"
  /\ requested' = TRUE
  /\ sweepPc' = "idle"
  /\ UNCHANGED <<ts, attempts, processed, recorded, current, finished, crashes>>

\* the worker running the sweep dies; its rerun finds the job finished and returns
SweepCrash ==
  /\ sweepPc = "flipped"
  /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ sweepPc' = "idle"
  /\ UNCHANGED <<ts, attempts, processed, recorded, current, finished, requested>>

Next ==
  \/ \E p \in Ph : Claim(p) \/ Record(p) \/ FinishCheck(p) \/ Hook(p) \/ Ack(p) \/ Crash(p)
  \/ SweepFlip \/ SweepFinish \/ SweepHook \/ SweepCrash

Spec == Init /\ [][Next]_vars

Quiescent == NoOpenTask /\ sweepPc = "idle" /\ ~ENABLED SweepFlip /\ ~ENABLED SweepFinish

TypeOK ==
  /\ ts \in [Ph -> {"queued", "run", "rec", "hook", "ack", "acked", "failed"}]
  /\ current \in 0..(Target * (MaxAttempts + 1))
  /\ sweepPc \in {"idle", "flipped"}

\* the job finishes only once each upload was processed or its task failed for good
NoEarlyFinish == finished => \A p \in Ph : processed[p] \/ ts[p] = "failed"

\* a finished job has requested its follow-ups
FollowupsRequested == Quiescent => (finished => requested)

\* never stuck "processing"
JobEnds == Quiescent => finished

\* once every upload was processed the count has reached the target
AllProcessedCounted == (\A p \in Ph : processed[p]) => current >= Target
====
