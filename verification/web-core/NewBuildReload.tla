---------------------------- MODULE NewBuildReload ----------------------------
(***************************************************************************)
(* The reload after a deploy removed a code file of the running build      *)
(* (apps/frontend/src/service/newBuildReload.ts) and the error reporting   *)
(* that asks it first (service/errorReporting/reportBrowserError.ts).      *)
(*                                                                         *)
(* A stale chunk error reloads the page once per guard time (the time in   *)
(* sessionStorage); every error is held back while that reload is under    *)
(* way. The reload can be refused: "Leave site?" while files upload or an  *)
(* edit is unsaved, and the user stays. Any other error is reported        *)
(* through the Sentry client, which is loaded with the first report; that  *)
(* load can fail (offline, or the client's own chunk was removed).         *)
(*                                                                         *)
(* Time is two steps: an instant is "fresh" until the guard time passed.   *)
(*                                                                         *)
(* LatchExpires: the code since 1.8.0 -- errors are held back only for the *)
(* guard time after the reload was asked for (before, for good).           *)
(* RetryClientLoad: the code since 1.8.0 -- a failed client load is not     *)
(* kept, so the next report loads it again (before, every later report     *)
(* reused the failure).                                                    *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS LatchExpires, RetryClientLoad, MaxLoadFailures

VARIABLES latch, guard, reload, client, loadFailures, heldForGood, droppedForGood

vars == <<latch, guard, reload, client, loadFailures, heldForGood, droppedForGood>>

TypeOK ==
  /\ latch \in {"off", "fresh", "old"}
  /\ guard \in {"none", "fresh", "old"}
  /\ reload \in {"none", "pending", "gone"}
  /\ client \in {"none", "failed", "loaded"}
  /\ loadFailures \in 0..MaxLoadFailures
  /\ heldForGood \in BOOLEAN
  /\ droppedForGood \in BOOLEAN

Init ==
  /\ latch = "off"
  /\ guard = "none"
  /\ reload = "none"
  /\ client = "none"
  /\ loadFailures = 0
  /\ heldForGood = FALSE
  /\ droppedForGood = FALSE

Alive == reload # "gone"

(* reloadsForNewBuild: the reload under way holds the error back. *)
Holding == latch = "fresh" \/ (latch = "old" /\ ~LatchExpires)

(* A held-back error with no reload under way and the guard time over. *)
HeldStale == latch = "old" /\ reload = "none"

(* loadClient().then(capture): reuse a loaded client, else load it. *)
Report ==
  /\ heldForGood' = heldForGood
  /\ IF client = "failed" /\ ~RetryClientLoad
     THEN /\ droppedForGood' = (droppedForGood \/ reload = "none")
          /\ UNCHANGED <<client, loadFailures>>
     ELSE IF client = "loaded"
     THEN UNCHANGED <<client, loadFailures, droppedForGood>>
     ELSE /\ \/ client' = "loaded" /\ UNCHANGED loadFailures
             \/ /\ loadFailures < MaxLoadFailures
                /\ client' = "failed" /\ loadFailures' = loadFailures + 1
          /\ UNCHANGED droppedForGood

Hold ==
  /\ heldForGood' = (heldForGood \/ HeldStale)
  /\ UNCHANGED <<client, loadFailures, droppedForGood>>

(* reportBrowserError for an error that is not a stale chunk. *)
OtherError ==
  /\ Alive
  /\ IF Holding THEN Hold ELSE Report
  /\ UNCHANGED <<latch, guard, reload>>

(* reportBrowserError / vite:preloadError for a stale chunk: reloadOnce. *)
StaleChunkError ==
  /\ Alive
  /\ IF Holding
     THEN /\ Hold /\ UNCHANGED <<latch, guard, reload>>
     ELSE IF guard = "fresh"
     THEN /\ Report /\ UNCHANGED <<latch, guard, reload>>
     ELSE /\ latch' = "fresh" /\ guard' = "fresh" /\ reload' = "pending"
          /\ UNCHANGED <<client, loadFailures, heldForGood, droppedForGood>>

(* "Leave site?": the user stays, the page outlives location.reload(). *)
BeforeUnload_stay ==
  /\ reload = "pending"
  /\ reload' = "none"
  /\ UNCHANGED <<latch, guard, client, loadFailures, heldForGood, droppedForGood>>

(* The reload happens: the next page starts these modules over. *)
Reload_commit ==
  /\ reload = "pending"
  /\ reload' = "gone"
  /\ UNCHANGED <<latch, guard, client, loadFailures, heldForGood, droppedForGood>>

(* The guard time passes. *)
Tick ==
  /\ Alive /\ (latch = "fresh" \/ guard = "fresh")
  /\ latch' = IF latch = "fresh" THEN "old" ELSE latch
  /\ guard' = IF guard = "fresh" THEN "old" ELSE guard
  /\ UNCHANGED <<reload, client, loadFailures, heldForGood, droppedForGood>>

Next ==
  \/ OtherError \/ StaleChunkError \/ BeforeUnload_stay \/ Reload_commit \/ Tick

Spec == Init /\ [][Next]_vars

(* A page that outlived its reload by the guard time reports again. *)
ReportsResumeAfterRefusedReload == ~heldForGood

(* A report is never dropped only because an earlier client load failed. *)
FailedClientLoadIsRetried == ~droppedForGood
=============================================================================
