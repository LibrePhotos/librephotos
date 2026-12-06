------------------------------ MODULE GateResume ------------------------------
(***************************************************************************)
(* Backup waiting for Wi-Fi, with the app open in the foreground, and the  *)
(* media-library change gate.                                              *)
(*                                                                         *)
(* An upload_asset job that meets a closed gate re-enqueues itself with    *)
(* notBefore = now + GATE_RETRY_MS (sync/jobs/handlers.ts, types.ts) and the *)
(* job completes. The drain stops as soon as no job is eligible now         *)
(* (sync/jobs/worker.ts runWorker, queue.ts hasEligibleJob): a job that     *)
(* becomes eligible later is left for the next drain. A drain starts from a *)
(* trigger: the app coming to the foreground, a camera-roll change, the OS  *)
(* background task, an outbox write, or the network listener, which fires  *)
(* only when isConnected goes false -> true (sync/triggers.ts).             *)
(* Cellular -> Wi-Fi keeps isConnected true. Plugging in the charger fires  *)
(* nothing.                                                                 *)
(*                                                                         *)
(* The model keeps the app in the foreground, so only the network listener *)
(* and the wake can start the upload drain.                                *)
(*                                                                         *)
(* TriggerOnGateChange: the network listener fires on any change that can  *)
(* open the gate. Not enough on its own: runSync joins a drain that is     *)
(* still in flight (sync/orchestrator.ts startRun), and that drain ends.   *)
(* ArmTimer: TRUE is the code. Every run in sync/run.ts ends with          *)
(* drainWake.arm (sync/drain-wake.ts): a timer at the earliest             *)
(* next_attempt_at of a pending job (nextJobDueAt) that starts a drain     *)
(* then. The drain it starts is syncDueJobs: it enqueues nothing and runs  *)
(* only the jobs that are due.                                             *)
(* WakeFullSync: the mutation where the wake starts a full sync instead,   *)
(* which enqueues a device_scan (and a camera-roll diff) every             *)
(* GATE_RETRY_MS while the phone waits for Wi-Fi.                          *)
(*                                                                         *)
(* The change gate (sync/media-change.ts createMediaChangeGate): a         *)
(* media-library change asks for a camera-roll diff. A diff runs at most   *)
(* once every MEDIA_CHANGE_MIN_DIFF_GAP_MS; a change inside that window    *)
(* arms one trailing diff at its end (TrailingDiff, the code) instead of   *)
(* being dropped.                                                          *)
(* A diff request is a count (requestMediaDiff); a scan pass serves the    *)
(* requests made before it started and reads the library as it is then.    *)
(* A run that joins while a device_scan job waits for its retry is         *)
(* deduplicated against that job, so it adds nothing. ChainDue, the code:  *)
(* a pass that ends with a request left enqueues another device_scan;      *)
(* without, the request waits for some later trigger.                      *)
(***************************************************************************)
EXTENDS Integers

CONSTANTS TriggerOnGateChange, ArmTimer, WakeFullSync, MaxFlips, TrailingDiff, ChainDue, MaxChanges

VARIABLES net, drain, job, uploaded, flips, scanned,
          changes, diffNow, window, trailing, requests, served, scanJob, pass, passSees, diffed

upload == <<net, drain, job, uploaded, flips, scanned>>
gate == <<changes, diffNow, window, trailing, requests, served, scanJob, pass, passSees, diffed>>
vars == <<upload, gate>>

TypeOK ==
  /\ net \in {"wifi", "cellular"}
  /\ drain \in BOOLEAN
  /\ job \in {"eligible", "later"}
  /\ uploaded \in BOOLEAN
  /\ flips \in 0..MaxFlips
  /\ scanned \in BOOLEAN
  /\ changes \in 0..MaxChanges
  /\ diffNow \in BOOLEAN
  /\ window \in {"open", "closed"}
  /\ trailing \in BOOLEAN
  /\ requests \in 0..(MaxChanges + 1) /\ served \in 0..(MaxChanges + 1)
  /\ scanJob \in BOOLEAN
  /\ pass \in -1..(MaxChanges + 1)
  /\ passSees \in 0..MaxChanges /\ diffed \in 0..MaxChanges

NoPass == -1

Init ==
  /\ net = "cellular" /\ drain = TRUE /\ job = "eligible"
  /\ uploaded = FALSE /\ flips = 0 /\ scanned = FALSE
  /\ changes = 0 /\ diffNow = FALSE
  /\ requests = 0 /\ served = 0 /\ scanJob = FALSE /\ pass = NoPass
  /\ passSees = 0 /\ diffed = 0
  /\ window = "open" /\ trailing = FALSE

\* The phone moves between cellular and Wi-Fi; it never goes offline.
Flip ==
  /\ flips < MaxFlips
  /\ net' = IF net = "wifi" THEN "cellular" ELSE "wifi"
  /\ flips' = flips + 1
  /\ drain' = IF TriggerOnGateChange /\ net' = "wifi" THEN TRUE ELSE drain
  /\ UNCHANGED <<job, uploaded, scanned>>
  /\ UNCHANGED gate

\* The drain runs the upload_asset job: gated, or the upload.
RunJob ==
  /\ drain /\ job = "eligible" /\ ~uploaded
  /\ IF net = "wifi"
     THEN uploaded' = TRUE /\ UNCHANGED job
     ELSE job' = "later" /\ UNCHANGED uploaded
  /\ UNCHANGED <<net, flips, drain, scanned>>
  /\ UNCHANGED gate

\* Nothing eligible now: the drain ends.
EndDrain ==
  /\ drain /\ (job = "later" \/ uploaded)
  /\ drain' = FALSE
  /\ UNCHANGED <<net, job, uploaded, flips, scanned>>
  /\ UNCHANGED gate

\* GATE_RETRY_MS passes.
Tick ==
  /\ job = "later"
  /\ job' = "eligible"
  /\ drain' = IF ArmTimer THEN TRUE ELSE drain
  /\ scanned' = (scanned \/ (ArmTimer /\ WakeFullSync))
  /\ UNCHANGED <<net, uploaded, flips>>
  /\ UNCHANGED gate

\* The phone reports a change to the photo library (onChange).
Change ==
  /\ changes < MaxChanges
  /\ changes' = changes + 1
  /\ IF window = "open"
     THEN diffNow' = TRUE /\ UNCHANGED trailing
     ELSE trailing' = (trailing \/ TrailingDiff) /\ UNCHANGED diffNow
  /\ UNCHANGED <<window, requests, served, scanJob, pass, passSees, diffed>>
  /\ UNCHANGED upload

\* fireScan or runDiff: requestMediaDiff and a backup run, whose device_scan
\* is dropped when one is live; the next ten minutes are the window.
Diff ==
  /\ diffNow
  /\ diffNow' = FALSE /\ window' = "closed"
  /\ requests' = requests + 1 /\ scanJob' = TRUE
  /\ UNCHANGED <<changes, trailing, served, pass, passSees, diffed>>
  /\ UNCHANGED upload

\* The first device_scan of a pass.
StartPass ==
  /\ scanJob /\ pass = NoPass
  /\ pass' = requests /\ passSees' = changes
  /\ UNCHANGED <<changes, diffNow, window, trailing, requests, served, scanJob, diffed>>
  /\ UNCHANGED upload

\* The last one, after any number of failures and retries.
FinishPass ==
  /\ scanJob /\ pass # NoPass
  /\ served' = pass /\ diffed' = passSees /\ pass' = NoPass
  /\ scanJob' = (ChainDue /\ requests > pass)
  /\ UNCHANGED <<changes, diffNow, window, trailing, requests, passSees>>
  /\ UNCHANGED upload

\* MEDIA_CHANGE_MIN_DIFF_GAP_MS passes; an armed trailing diff fires.
WindowEnds ==
  /\ window = "closed"
  /\ window' = "open"
  /\ IF trailing THEN diffNow' = TRUE /\ trailing' = FALSE ELSE UNCHANGED <<diffNow, trailing>>
  /\ UNCHANGED <<changes, requests, served, scanJob, pass, passSees, diffed>>
  /\ UNCHANGED upload

Next == Flip \/ RunJob \/ EndDrain \/ Tick \/ Change \/ Diff \/ WindowEnds
        \/ StartPass \/ FinishPass

Spec == Init /\ [][Next]_vars
        /\ WF_vars(RunJob) /\ WF_vars(EndDrain) /\ WF_vars(Tick)
        /\ WF_vars(Diff) /\ WF_vars(WindowEnds)
        /\ WF_vars(StartPass) /\ WF_vars(FinishPass)

\* Once the phone stays on Wi-Fi, the waiting photo is uploaded.
UploadsOnceOnWifi == (<>[](net = "wifi")) => <>uploaded

\* Every reported change to the library is diffed eventually.
EveryChangeDiffed == <>[](diffed = changes)

\* No wake scans the camera roll.
NoScanWithoutChange == ~scanned
===============================================================================
