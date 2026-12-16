------------------------------ MODULE UploadItem ------------------------------
(***************************************************************************)
(* One camera-roll asset through the mobile upload path, with the app      *)
(* killed at any await, server failures and the Wi-Fi gate flipping.       *)
(*                                                                         *)
(* The upload_asset job (sync/jobs/handlers.ts) calls the uploadAsset      *)
(* seam (sync/run.ts), which runs runUploadItem (sync/upload/worker.ts):   *)
(*   Gate       gate.check() in the seam and again in runUploadItem.       *)
(*   Check      setQueueState checking + GET /api/exists/{hash}:           *)
(*              skipped_exists when the server has it.                     *)
(*   Start      with GateAtStart, gate.check() again right before the      *)
(*              transfer (a closed gate puts the row back to pending),     *)
(*              then setQueueState uploading and the background upload     *)
(*              task (expo-transport.ts).                                  *)
(*   Abort      gate.watch: the network listener fires, the gate is read   *)
(*              and found closed, and the task is cancelled; the row goes  *)
(*              back to pending without an attempt. Without SplitAbort the *)
(*              move to cellular and the cancel are one step (Flip).       *)
(*   Finish     the bytes are in; /api/upload/complete/ commits a photo.   *)
(*   Fail       a call fails. With RecheckOnError a transfer that fails    *)
(*              while the gate is closed goes back to pending uncounted    *)
(*              (the catch in processItem reads the gate again); otherwise *)
(*              markFailed counts an attempt.                              *)
(* A failed call goes to markFailed and the job throws, failJob puts it    *)
(* back with backoff (sync/jobs/queue.ts). A completion can commit on the  *)
(* server and still look failed to the client (timeout, dropped answer).   *)
(* A kill leaves the job `running`; runBootReclaim on the next start puts  *)
(* it back to pending, and runUploadItem then processes the row whatever   *)
(* its state, except done/skipped_exists.                                  *)
(*                                                                         *)
(* ExistsCheck: TRUE is the code; FALSE drops the existence check.         *)
(* GateAtStart: TRUE is the code; FALSE reads the gate once, before the    *)
(* network work, as the code before this fix did.                          *)
(* SplitAbort: TRUE is the code (the listener runs after the move);        *)
(* FALSE is the idealised atomic cancel.                                   *)
(* RecheckOnError: TRUE is the code.                                       *)
(*                                                                         *)
(* LoseAccess, RegainAccess: the user narrows the app's photo access to    *)
(* selected photos, or allows all photos again. With HoldsOnLostAccess a   *)
(* call that fails while the app cannot read every photo holds the row     *)
(* (holdUploadForAccess in failItem, sync/upload/worker.ts): it goes back  *)
(* to pending without an attempt, waits 15 minutes and the job ends; a     *)
(* later upload window takes it again (Retake). FALSE is the code before   *)
(* #3253: the failure counted like any other.                              *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxKills, MaxFails, MaxFlips, GateAtStart, ExistsCheck, SplitAbort, RecheckOnError,
          MaxAccessLosses, HoldsOnLostAccess

VARIABLES net, uq, job, pc, alive, kills, fails, flips, serverPhotos,
          cellularBytes, cellularStart, burned, access, losses, held, accessBurned

accessVars == <<access, losses, held, accessBurned>>

vars == <<net, uq, job, pc, alive, kills, fails, flips, serverPhotos,
          cellularBytes, cellularStart, burned, access, losses, held, accessBurned>>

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
  /\ cellularStart \in BOOLEAN
  /\ burned \in BOOLEAN
  /\ access \in {"all", "limited"}
  /\ losses \in 0..MaxAccessLosses
  /\ held \in BOOLEAN
  /\ accessBurned \in BOOLEAN

Init ==
  /\ net = "wifi" /\ uq = "pending" /\ job = "pending" /\ pc = "idle"
  /\ alive = TRUE /\ kills = 0 /\ fails = 0 /\ flips = 0
  /\ serverPhotos = 0 /\ cellularBytes = FALSE
  /\ cellularStart = FALSE /\ burned = FALSE
  /\ access = "all" /\ losses = 0 /\ held = FALSE /\ accessBurned = FALSE

Flip ==
  /\ flips < MaxFlips
  /\ net' = IF net = "wifi" THEN "cellular" ELSE "wifi"
  /\ flips' = flips + 1
  /\ IF GateAtStart /\ ~SplitAbort /\ pc = "sending" /\ net' = "cellular"
     THEN pc' = "idle" /\ uq' = "pending" /\ job' = "pending"
     ELSE UNCHANGED <<pc, uq, job>>
  /\ UNCHANGED <<alive, kills, fails, serverPhotos, cellularBytes, cellularStart, burned>> /\ UNCHANGED accessVars

\* gate.watch fires after the move and cancels the transfer.
Abort ==
  /\ GateAtStart /\ SplitAbort
  /\ alive /\ pc = "sending" /\ net = "cellular"
  /\ pc' = "idle" /\ uq' = "pending" /\ job' = "pending"
  /\ UNCHANGED <<net, alive, kills, fails, flips, serverPhotos, cellularBytes, cellularStart, burned>> /\ UNCHANGED accessVars

Claim ==
  /\ alive /\ job = "pending" /\ pc = "idle"
  /\ job' = "running"
  /\ UNCHANGED <<net, uq, pc, alive, kills, fails, flips, serverPhotos, cellularBytes, cellularStart, burned>> /\ UNCHANGED accessVars

\* runUploadItem: a done/skipped row is a no-op; otherwise the gate.
Gate ==
  /\ alive /\ job = "running" /\ pc = "idle"
  /\ IF uq \in {"done", "skipped"}
     THEN job' = "done" /\ UNCHANGED pc
     ELSE IF net = "wifi" THEN pc' = "gated" /\ UNCHANGED job
     ELSE job' = "pending" /\ UNCHANGED pc
  /\ UNCHANGED <<net, uq, alive, kills, fails, flips, serverPhotos, cellularBytes, cellularStart, burned>> /\ UNCHANGED accessVars

Check ==
  /\ alive /\ pc = "gated"
  /\ IF ExistsCheck /\ serverPhotos > 0
     THEN uq' = "skipped" /\ pc' = "idle" /\ job' = "done"
     ELSE uq' = "checking" /\ pc' = "checked" /\ UNCHANGED job
  /\ UNCHANGED <<net, alive, kills, fails, flips, serverPhotos, cellularBytes, cellularStart, burned>> /\ UNCHANGED accessVars

Start ==
  /\ alive /\ pc = "checked"
  /\ IF GateAtStart /\ net = "cellular"
     THEN pc' = "idle" /\ uq' = "pending" /\ job' = "pending"
          /\ UNCHANGED <<cellularBytes, cellularStart>>
     ELSE /\ uq' = "uploading" /\ pc' = "sending" /\ UNCHANGED job
          /\ cellularBytes' = (cellularBytes \/ net = "cellular")
          /\ cellularStart' = (cellularStart \/ net = "cellular")
  /\ UNCHANGED <<net, alive, kills, fails, flips, serverPhotos, burned>> /\ UNCHANGED accessVars

\* The bytes go out; complete commits on the server. The client may still
\* see a failure (lostAnswer).
Finish(lostAnswer) ==
  /\ alive /\ pc = "sending"
  /\ lostAnswer => fails < MaxFails
  /\ serverPhotos' = IF serverPhotos < 2 THEN serverPhotos + 1 ELSE 2
  /\ cellularBytes' = (cellularBytes \/ net = "cellular")
  /\ IF ~lostAnswer
     THEN uq' = "done" /\ job' = "done" /\ UNCHANGED <<fails, held, accessBurned>>
     ELSE IF HoldsOnLostAccess /\ access = "limited"
     THEN uq' = "pending" /\ job' = "done" /\ held' = TRUE /\ UNCHANGED <<fails, accessBurned>>
     ELSE /\ uq' = "failed" /\ job' = "pending" /\ fails' = fails + 1
          /\ accessBurned' = (accessBurned \/ access = "limited") /\ UNCHANGED held
  /\ pc' = "idle"
  /\ UNCHANGED <<net, alive, kills, flips, cellularStart, burned, access, losses>>

\* A call fails before anything committed: a 4xx/5xx, or the transfer
\* breaking because the network went away.
Fail ==
  /\ alive /\ pc \in {"gated", "checked", "sending"} /\ fails < MaxFails
  /\ pc' = "idle"
  /\ IF RecheckOnError /\ pc = "sending" /\ net = "cellular"
     THEN uq' = "pending" /\ job' = "pending" /\ UNCHANGED <<fails, burned, held, accessBurned>>
     ELSE IF HoldsOnLostAccess /\ access = "limited"
     THEN uq' = "pending" /\ job' = "done" /\ held' = TRUE /\ UNCHANGED <<fails, burned, accessBurned>>
     ELSE /\ uq' = "failed" /\ job' = "pending" /\ fails' = fails + 1
          /\ burned' = (burned \/ (pc = "sending" /\ net = "cellular"))
          /\ accessBurned' = (accessBurned \/ access = "limited") /\ UNCHANGED held
  /\ UNCHANGED <<net, alive, kills, flips, serverPhotos, cellularBytes, cellularStart, access, losses>>

LoseAccess ==
  /\ access = "all" /\ losses < MaxAccessLosses
  /\ access' = "limited" /\ losses' = losses + 1
  /\ UNCHANGED <<net, uq, job, pc, alive, kills, fails, flips, serverPhotos, cellularBytes, cellularStart, burned, held, accessBurned>>

RegainAccess ==
  /\ access = "limited"
  /\ access' = "all"
  /\ UNCHANGED <<net, uq, job, pc, alive, kills, fails, flips, serverPhotos, cellularBytes, cellularStart, burned, losses, held, accessBurned>>

\* After the hold's wait, an upload window opens a new job for the row.
Retake ==
  /\ alive /\ held /\ job = "done" /\ uq = "pending"
  /\ job' = "pending" /\ held' = FALSE
  /\ UNCHANGED <<net, uq, pc, alive, kills, fails, flips, serverPhotos, cellularBytes, cellularStart, burned, access, losses, accessBurned>>

\* The OS kills the app at any await (also right after Finish committed).
Kill ==
  /\ alive /\ kills < MaxKills
  /\ alive' = FALSE /\ pc' = "idle" /\ kills' = kills + 1
  /\ UNCHANGED <<net, uq, job, fails, flips, serverPhotos, cellularBytes, cellularStart, burned>> /\ UNCHANGED accessVars

\* Next start: runBootReclaim.
Restart ==
  /\ ~alive
  /\ alive' = TRUE
  /\ job' = IF job = "running" THEN "pending" ELSE job
  /\ UNCHANGED <<net, uq, pc, kills, fails, flips, serverPhotos, cellularBytes, cellularStart, burned>> /\ UNCHANGED accessVars

Next == Flip \/ Abort \/ Claim \/ Gate \/ Check \/ Start \/ Fail \/ Kill \/ Restart
        \/ Finish(TRUE) \/ Finish(FALSE) \/ LoseAccess \/ RegainAccess \/ Retake

Spec == Init /\ [][Next]_vars

\* No bytes cross a cellular network while the user asked for Wi-Fi only.
\* Holds only with the atomic cancel: with SplitAbort the transfer runs on
\* between the move and the listener.
WifiOnlyHonoured == ~cellularBytes

\* No transfer starts on cellular while the user asked for Wi-Fi only.
NoStartOnCellular == ~cellularStart

\* A transfer broken by the move off Wi-Fi never counts against the
\* attempt cap.
NoAttemptBurnedByGate == ~burned

\* Each asset becomes at most one server photo, across kills and retries.
AtMostOnce == serverPhotos <= 1

\* A failure while the app cannot read every photo never counts against the
\* attempt cap.
NoAttemptBurnedByAccess == ~accessBurned

\* A job that ended left the row settled, or held as pending for a later
\* window: nothing is stranded in checking or uploading where
\* enqueueUploadWindow cannot see it.
NotStranded == job = "done" => uq \in {"done", "skipped"} \/ (held /\ uq = "pending")
===============================================================================
