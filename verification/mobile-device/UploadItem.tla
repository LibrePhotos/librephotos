------------------------------ MODULE UploadItem ------------------------------
(***************************************************************************)
(* One camera-roll asset through the mobile upload path, with the app      *)
(* killed at any await, server failures and the Wi-Fi gate flipping.       *)
(*                                                                         *)
(* The upload_asset job (sync/jobs/handlers.ts) calls the uploadAsset    *)
(* seam (sync/run.ts), which runs runUploadItem (sync/upload/worker.ts):   *)
(*   Gate       gate.check() in the seam and again in runUploadItem.       *)
(*   Check      setQueueState checking + GET /api/exists/{hash}:           *)
(*              skipped_exists when the server has it.                     *)
(*   Start      with GateAtStart, gate.check() again right before the      *)
(*              transfer (a closed gate puts the row back to pending), then *)
(*              setQueueState uploading and the background upload task     *)
(*              (expo-transport.ts). gate.watch cancels the task when the  *)
(*              network or battery changes and the gate closes, and the    *)
(*              row goes back to pending: the Flip below.                  *)
(*   Finish     the bytes are in; /api/upload/complete/ commits a photo.   *)
(*   MarkDone   markDone.                                                  *)
(* A failed call goes to markFailed and the job throws, failJob puts it    *)
(* back with backoff (sync/jobs/queue.ts). A completion can commit on the  *)
(* server and still look failed to the client (timeout, dropped answer).   *)
(* A kill leaves the job `running`; runBootReclaim on the next start puts  *)
(* it back to pending, and runUploadItem then processes the row whatever   *)
(* its state, except done/skipped_exists.                                  *)
(*                                                                         *)
(* ExistsCheck: TRUE is the code; FALSE is the mutation that drops the     *)
(* existence check.                                                        *)
(* GateAtStart: TRUE is the code; FALSE is the code before it, which read  *)
(* the gate once before the network work.                                  *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxKills, MaxFails, MaxFlips, GateAtStart, ExistsCheck

VARIABLES net, uq, job, pc, alive, kills, fails, flips, serverPhotos,
          cellularBytes

vars == <<net, uq, job, pc, alive, kills, fails, flips, serverPhotos, cellularBytes>>

TypeOK ==
  /\ net \in {"wifi", "cellular"}
  /\ uq \in {"pending", "checking", "uploading", "done", "skipped", "failed"}
  /\ job \in {"pending", "running", "done"}
  /\ pc \in {"idle", "gated", "checked", "sending"}
  /\ alive \in BOOLEAN
  /\ kills \in 0..MaxKills
  /\ fails \in 0..MaxFails
  /\ flips \in 0..MaxFlips
  /\ serverPhotos \in 0..2
  /\ cellularBytes \in BOOLEAN

Init ==
  /\ net = "wifi" /\ uq = "pending" /\ job = "pending" /\ pc = "idle"
  /\ alive = TRUE /\ kills = 0 /\ fails = 0 /\ flips = 0
  /\ serverPhotos = 0 /\ cellularBytes = FALSE

Unchanged(v) == UNCHANGED v

Flip ==
  /\ flips < MaxFlips
  /\ net' = IF net = "wifi" THEN "cellular" ELSE "wifi"
  /\ flips' = flips + 1
  /\ pc' = IF GateAtStart /\ pc = "sending" /\ net' = "cellular" THEN "checked" ELSE pc
  /\ UNCHANGED <<uq, job, alive, kills, fails, serverPhotos, cellularBytes>>

Claim ==
  /\ alive /\ job = "pending" /\ pc = "idle"
  /\ job' = "running"
  /\ UNCHANGED <<net, uq, pc, alive, kills, fails, flips, serverPhotos, cellularBytes>>

\* runUploadItem: a done/skipped row is a no-op; otherwise the gate.
Gate ==
  /\ alive /\ job = "running" /\ pc = "idle"
  /\ IF uq \in {"done", "skipped"}
     THEN job' = "done" /\ UNCHANGED pc
     ELSE IF net = "wifi" THEN pc' = "gated" /\ UNCHANGED job
     ELSE job' = "pending" /\ UNCHANGED pc
  /\ UNCHANGED <<net, uq, alive, kills, fails, flips, serverPhotos, cellularBytes>>

Check ==
  /\ alive /\ pc = "gated"
  /\ IF ExistsCheck /\ serverPhotos > 0
     THEN uq' = "skipped" /\ pc' = "idle" /\ job' = "done"
     ELSE uq' = "checking" /\ pc' = "checked" /\ UNCHANGED job
  /\ UNCHANGED <<net, alive, kills, fails, flips, serverPhotos, cellularBytes>>

Start ==
  /\ alive /\ pc = "checked"
  /\ GateAtStart => net = "wifi"
  /\ uq' = "uploading" /\ pc' = "sending"
  /\ cellularBytes' = (cellularBytes \/ net = "cellular")
  /\ UNCHANGED <<net, job, alive, kills, fails, flips, serverPhotos>>

\* The bytes go out; complete commits on the server. The client may still
\* see a failure (lostAnswer).
Finish(lostAnswer) ==
  /\ alive /\ pc = "sending"
  /\ lostAnswer => fails < MaxFails
  /\ serverPhotos' = IF serverPhotos < 2 THEN serverPhotos + 1 ELSE 2
  /\ cellularBytes' = (cellularBytes \/ net = "cellular")
  /\ IF lostAnswer
     THEN uq' = "failed" /\ job' = "pending" /\ fails' = fails + 1
     ELSE uq' = "done" /\ job' = "done" /\ UNCHANGED fails
  /\ pc' = "idle"
  /\ UNCHANGED <<net, alive, kills, flips>>

\* 4xx/5xx before anything committed.
Fail ==
  /\ alive /\ pc \in {"gated", "checked", "sending"} /\ fails < MaxFails
  /\ uq' = "failed" /\ job' = "pending" /\ pc' = "idle" /\ fails' = fails + 1
  /\ UNCHANGED <<net, alive, kills, flips, serverPhotos, cellularBytes>>

\* The OS kills the app at any await (also right after Finish committed).
Kill ==
  /\ alive /\ kills < MaxKills
  /\ alive' = FALSE /\ pc' = "idle" /\ kills' = kills + 1
  /\ UNCHANGED <<net, uq, job, fails, flips, serverPhotos, cellularBytes>>

\* Next start: runBootReclaim.
Restart ==
  /\ ~alive
  /\ alive' = TRUE
  /\ job' = IF job = "running" THEN "pending" ELSE job
  /\ UNCHANGED <<net, uq, pc, kills, fails, flips, serverPhotos, cellularBytes>>

Next == Flip \/ Claim \/ Gate \/ Check \/ Start \/ Fail \/ Kill \/ Restart
        \/ Finish(TRUE) \/ Finish(FALSE)

Spec == Init /\ [][Next]_vars

\* No bytes cross a cellular network while the user asked for Wi-Fi only.
WifiOnlyHonoured == ~cellularBytes

\* Each asset becomes at most one server photo, across kills and retries.
AtMostOnce == serverPhotos <= 1

\* A job that ended left the row settled: nothing is stranded in checking or
\* uploading where enqueueUploadWindow (handlers.ts:140-159) cannot see it.
NotStranded == job = "done" => uq \in {"done", "skipped"}
===============================================================================
