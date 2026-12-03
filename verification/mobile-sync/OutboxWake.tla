------------------------------ MODULE OutboxWake ------------------------------
(* One offline edit, the app open, and a network that comes and goes: what     *)
(* starts the replay that sends it.                                           *)
(* Code: apps/mobile/src/mutations/outbox.ts failOutboxRow (the wait after a   *)
(* failed send) and outboxWaitsUntil, apps/mobile/src/sync/jobs/handlers.ts    *)
(* outbox_replay (a pass that leaves a waiting row chains a job due when the   *)
(* row is), apps/mobile/src/sync/drain-wake.ts arm, and the connectivity       *)
(* trigger in apps/mobile/src/sync/triggers.ts.                                *)
(* Time passes in ticks of the base wait, 15 seconds.                          *)
EXTENDS Naturals
CONSTANTS ChainJob,     \* the code: the pass chains a job due when the row is
          ArmOverdue,   \* the code: a job due before the wake is armed starts a run too
          FlatWait,     \* the code: a network failure always waits one tick
          MaxFlips      \* how often the network goes away again
VARIABLES net, row, wait, fails, job, run, timer, trigger, flips, late
vars == <<net, row, wait, fails, job, run, timer, trigger, flips, late>>

MaxExp == 3
WaitAfter(n) == IF FlatWait THEN 1 ELSE 2 ^ (IF n > MaxExp THEN MaxExp ELSE n)

TypeOK ==
  /\ net \in BOOLEAN /\ row \in {"unsent", "sent"} /\ wait \in 0..(2 ^ MaxExp)
  /\ fails \in 0..MaxExp /\ job \in BOOLEAN /\ run \in {"idle", "replay", "check", "arm"}
  /\ timer \in BOOLEAN /\ trigger \in BOOLEAN /\ flips \in 0..MaxFlips /\ late \in 0..2

\* The edit is made offline and its own trigger starts a run.
Init ==
  /\ net = FALSE /\ row = "unsent" /\ wait = 0 /\ fails = 0 /\ job = FALSE
  /\ run = "idle" /\ timer = FALSE /\ trigger = TRUE /\ flips = 0 /\ late = 0

GoOnline ==
  /\ ~net /\ net' = TRUE /\ trigger' = TRUE /\ late' = 0
  /\ UNCHANGED <<row, wait, fails, job, run, timer, flips>>

GoOffline ==
  /\ net /\ flips < MaxFlips /\ net' = FALSE /\ flips' = flips + 1 /\ late' = 0
  /\ UNCHANGED <<row, wait, fails, job, run, timer, trigger>>

\* runSync: a trigger starts a run; one that arrives during a run is taken by it.
Start ==
  /\ trigger /\ run \in {"idle", "check"} /\ trigger' = FALSE /\ run' = "replay"
  /\ UNCHANGED <<net, row, wait, fails, job, timer, flips, late>>

\* drainOutbox and what the outbox_replay job leaves behind.
Replay ==
  /\ run = "replay" /\ run' = "check"
  /\ IF row = "unsent" /\ wait = 0
     THEN IF net
          THEN row' = "sent" /\ UNCHANGED <<wait, fails, job>>
          ELSE /\ wait' = WaitAfter(fails)
               /\ fails' = IF fails < MaxExp THEN fails + 1 ELSE fails
               /\ job' = ChainJob /\ UNCHANGED row
     ELSE /\ job' = (ChainJob /\ row = "unsent") /\ UNCHANGED <<row, wait, fails>>
  /\ UNCHANGED <<net, timer, trigger, flips, late>>

JobDue == job /\ wait = 0

\* hasEligibleJob: a chained job that is due runs in the same drain.
Check ==
  /\ run = "check" /\ ~trigger
  /\ IF JobDue THEN run' = "replay" /\ job' = FALSE ELSE run' = "arm" /\ UNCHANGED job
  /\ UNCHANGED <<net, row, wait, fails, timer, trigger, flips, late>>

\* drainWake.arm after the run: the earliest waiting job, or nothing.
Arm ==
  /\ run = "arm" /\ run' = "idle"
  /\ timer' = (job /\ (wait > 0 \/ ArmOverdue))
  /\ UNCHANGED <<net, row, wait, fails, job, trigger, flips, late>>

Wake ==
  /\ timer /\ JobDue /\ run = "idle"
  /\ timer' = FALSE /\ job' = FALSE /\ run' = "replay"
  /\ UNCHANGED <<net, row, wait, fails, trigger, flips, late>>

Tick ==
  /\ wait > 0 /\ wait' = wait - 1
  /\ late' = IF net /\ row = "unsent" /\ late < 2 THEN late + 1 ELSE late
  /\ UNCHANGED <<net, row, fails, job, run, timer, trigger, flips>>

Next == GoOnline \/ GoOffline \/ Start \/ Replay \/ Check \/ Arm \/ Wake \/ Tick

Spec == Init /\ [][Next]_vars
        /\ WF_vars(GoOnline) /\ WF_vars(Start) /\ WF_vars(Replay) /\ WF_vars(Check)
        /\ WF_vars(Arm) /\ WF_vars(Wake) /\ WF_vars(Tick)

\* The edit arrives without the user doing anything more.
SentByItself == <>(row = "sent")

\* Back online, the phone never sits out more than one base wait.
SoonOnceOnline == late <= 1
===============================================================================
