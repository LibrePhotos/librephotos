------------------------------ MODULE SyncDrain ------------------------------
(* One photo flag; the single-flight sync drain versus offline edits.         *)
(* Code: apps/mobile/src/sync/orchestrator.ts startRun (if (inFlight) return  *)
(* inFlight: no enqueue), drain (enqueueJobs, runWorker, finally inFlight =   *)
(* null), apps/mobile/src/sync/jobs/worker.ts runWorker (claim by priority:   *)
(* outbox_replay 10 before remote_delta 20, hasEligibleJob, pruneJobs),       *)
(* apps/mobile/src/sync/remote/delta.ts pullEntityStep (fetch, then apply),   *)
(* apps/mobile/src/sync/remote/applier.ts applyPhotosPage (upsert overwrites),*)
(* apps/mobile/src/mutations/useMutations.ts after() (write, then notify).    *)
(* FixMode "none": before 1.8.0. "enqueue": startRun enqueues outbox_replay   *)
(* while a drain runs. "rerun": the code since 1.8.0, a trigger during a      *)
(* drain is recorded (RunState.requests) and the drain enqueues its jobs and  *)
(* runs the worker again before it closes.                                   *)
(* SkipPending: since 1.8.0, the photo upsert keeps the columns of a photo    *)
(* with a live outbox row (photoEditKept).                                   *)
EXTENDS Naturals, Sequences
CONSTANTS MaxEdits, MaxPages, FixMode, SkipPending
VARIABLES inFlight, jobs, wpc, snap, server, mirror, last, ob, notify, dirty, edits, pages
vars == <<inFlight, jobs, wpc, snap, server, mirror, last, ob, notify, dirty, edits, pages>>
Vals == {0, 1}
TypeOK == /\ inFlight \in BOOLEAN /\ jobs \subseteq {"outbox", "delta"}
          /\ wpc \in {"idle", "outbox", "fetch", "apply", "ending"}
          /\ snap \in Vals /\ server \in Vals /\ mirror \in Vals /\ last \in Vals
          /\ ob \in Seq(Vals) /\ notify \in BOOLEAN /\ dirty \in BOOLEAN
          /\ edits \in 0..MaxEdits /\ pages \in 0..MaxPages
Init == /\ inFlight = FALSE /\ jobs = {} /\ wpc = "idle" /\ snap = 0
        /\ server = 0 /\ mirror = 0 /\ last = 0 /\ ob = <<>>
        /\ notify = FALSE /\ dirty = FALSE /\ edits = 0 /\ pages = 0
Start == /\ jobs' = jobs \cup {"outbox", "delta"} /\ inFlight' = TRUE /\ UNCHANGED dirty
Busy == CASE FixMode = "enqueue" -> jobs' = jobs \cup {"outbox"} /\ UNCHANGED <<inFlight, dirty>>
          [] FixMode = "rerun"   -> dirty' = TRUE /\ UNCHANGED <<inFlight, jobs>>
          [] OTHER               -> UNCHANGED <<inFlight, jobs, dirty>>
(* runSync -> syncAll -> startRun, from a foreground/connectivity trigger *)
Trigger == /\ IF inFlight THEN Busy ELSE Start
           /\ UNCHANGED <<wpc, snap, server, mirror, last, ob, notify, edits, pages>>
(* favoritePhotos: mirror UPDATE + outbox INSERT in one db.batch *)
Edit(v) == /\ edits < MaxEdits /\ edits' = edits + 1
           /\ mirror' = v /\ last' = v /\ ob' = Append(ob, v) /\ notify' = TRUE
           /\ UNCHANGED <<inFlight, jobs, wpc, snap, server, dirty, pages>>
(* notifyOutboxWrite after the write resolved *)
Notify == /\ notify /\ notify' = FALSE
          /\ IF inFlight THEN Busy ELSE Start
          /\ UNCHANGED <<wpc, snap, server, mirror, last, ob, edits, pages>>
(* claimNextJob by priority *)
Claim == /\ inFlight /\ wpc = "idle"
         /\ IF "outbox" \in jobs THEN wpc' = "outbox" /\ jobs' = jobs \ {"outbox"}
            ELSE IF "delta" \in jobs THEN wpc' = "fetch" /\ jobs' = jobs \ {"delta"}
            ELSE wpc' = "ending" /\ UNCHANGED jobs
         /\ UNCHANGED <<inFlight, snap, server, mirror, last, ob, notify, dirty, edits, pages>>
(* drainOutbox: nextOutboxRow, execRow (server reachable), deleteOutboxRow *)
OutboxStep == /\ wpc = "outbox"
              /\ IF ob # <<>> THEN server' = Head(ob) /\ ob' = Tail(ob) /\ UNCHANGED wpc
                 ELSE wpc' = "idle" /\ UNCHANGED <<server, ob>>
              /\ UNCHANGED <<inFlight, jobs, snap, mirror, last, notify, dirty, edits, pages>>
(* pullEntityStep: page = await fetchPage(...) *)
Fetch == /\ wpc = "fetch" /\ snap' = server /\ wpc' = "apply"
         /\ UNCHANGED <<inFlight, jobs, server, mirror, last, ob, notify, dirty, edits, pages>>
(* page.apply: one runBatch of upserts + cursor; the job chains the next page *)
Apply == /\ wpc = "apply"
         /\ mirror' = IF SkipPending /\ ob # <<>> THEN mirror ELSE snap
         /\ \E more \in BOOLEAN :
              IF more /\ pages < MaxPages
              THEN jobs' = jobs \cup {"delta"} /\ pages' = pages + 1
              ELSE UNCHANGED <<jobs, pages>>
         /\ wpc' = "idle"
         /\ UNCHANGED <<inFlight, snap, server, last, ob, notify, dirty, edits>>
(* hasEligibleJob false, pruneJobs, log, then finally { inFlight = null } *)
End == /\ wpc = "ending"
       /\ IF dirty THEN /\ jobs' = jobs \cup {"outbox", "delta"} /\ dirty' = FALSE
                        /\ wpc' = "idle" /\ UNCHANGED inFlight
          ELSE /\ inFlight' = FALSE /\ wpc' = "idle" /\ UNCHANGED <<jobs, dirty>>
       /\ UNCHANGED <<snap, server, mirror, last, ob, notify, edits, pages>>
Next == Trigger \/ (\E v \in Vals : Edit(v)) \/ Notify \/ Claim \/ OutboxStep
        \/ Fetch \/ Apply \/ End
Spec == Init /\ [][Next]_vars
NoClobber == ob # <<>> => mirror = last
NoStranded == (~inFlight /\ ~notify) => ob = <<>>
=============================================================================
