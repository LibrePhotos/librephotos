------------------------------ MODULE OutboxWake ------------------------------
(* One offline edit, the app open, and a network that comes and goes, with a    *)
(* proxy or tunnel that may answer while the server is down: what starts the   *)
(* replay that sends the edit, and how long it waits.                          *)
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
          OfflineCounts,\* before: a network failure makes the wait after a gateway error longer
          MaxFlips      \* how often the network goes away again
VARIABLES net, row, wait, fails, bad, job, run, timer, trigger, flips, late
vars == <<net, row, wait, fails, bad, job, run, timer, trigger, flips, late>>

MaxExp == 3
Up(n) == IF n < MaxExp THEN n + 1 ELSE n

TypeOK ==
  /\ net \in {"off", "gateway", "on"} /\ row \in {"unsent", "sent"} /\ wait \in 0..(2 ^ MaxExp)
  /\ fails \in 0..MaxExp /\ bad \in 0..MaxExp /\ job \in BOOLEAN /\ run \in {"idle", "replay", "check", "arm"}
  /\ timer \in BOOLEAN /\ trigger \in BOOLEAN /\ flips \in 0..MaxFlips /\ late \in 0..(2 ^ MaxExp + 1)

\* The edit is made offline and its own trigger starts a run.
Init ==
  /\ net = "off" /\ row = "unsent" /\ wait = 0 /\ fails = 0 /\ bad = 0 /\ job = FALSE
  /\ run = "idle" /\ timer = FALSE /\ trigger = TRUE /\ flips = 0 /\ late = 0

\* The connectivity trigger sees the phone's network come back, not the server.
GoOnline ==
  /\ net # "on" /\ net' = "on" /\ late' = 0
  /\ trigger' = (trigger \/ net = "off")
  /\ UNCHANGED <<row, wait, fails, bad, job, run, timer, flips>>

GoOffline ==
  /\ net # "off" /\ flips < MaxFlips /\ net' = "off" /\ flips' = flips + 1 /\ late' = 0
  /\ UNCHANGED <<row, wait, fails, bad, job, run, timer, trigger>>

\* The proxy answers 502, or the tunnel 530: the server behind it is down.
ServerDown ==
  /\ net # "gateway" /\ flips < MaxFlips /\ net' = "gateway" /\ flips' = flips + 1 /\ late' = 0
  /\ trigger' = (trigger \/ net = "off")
  /\ UNCHANGED <<row, wait, fails, bad, job, run, timer>>

\* runSync: a trigger starts a run; one that arrives during a run is taken by it.
Start ==
  /\ trigger /\ run \in {"idle", "check"} /\ trigger' = FALSE /\ run' = "replay"
  /\ UNCHANGED <<net, row, wait, fails, bad, job, timer, flips, late>>

\* failOutboxRow: attempts stay 0, and `fails` is the row's count of retries.
Failed ==
  LET counts == net = "gateway" \/ OfflineCounts
  IN /\ fails' = IF counts THEN Up(fails) ELSE fails
     /\ bad' = IF net = "gateway" THEN Up(bad) ELSE bad
     /\ wait' = IF net = "off" /\ FlatWait THEN 1 ELSE 2 ^ fails'

\* drainOutbox and what the outbox_replay job leaves behind.
Replay ==
  /\ run = "replay" /\ run' = "check"
  /\ IF row = "unsent" /\ wait = 0
     THEN IF net = "on"
          THEN row' = "sent" /\ UNCHANGED <<wait, fails, bad, job>>
          ELSE Failed /\ job' = ChainJob /\ UNCHANGED row
     ELSE /\ job' = (ChainJob /\ row = "unsent") /\ UNCHANGED <<row, wait, fails, bad>>
  /\ UNCHANGED <<net, timer, trigger, flips, late>>

JobDue == job /\ wait = 0

\* hasEligibleJob: a chained job that is due runs in the same drain.
Check ==
  /\ run = "check" /\ ~trigger
  /\ IF JobDue THEN run' = "replay" /\ job' = FALSE ELSE run' = "arm" /\ UNCHANGED job
  /\ UNCHANGED <<net, row, wait, fails, bad, timer, trigger, flips, late>>

\* drainWake.arm after the run: the earliest waiting job, or nothing.
Arm ==
  /\ run = "arm" /\ run' = "idle"
  /\ timer' = (job /\ (wait > 0 \/ ArmOverdue))
  /\ UNCHANGED <<net, row, wait, fails, bad, job, trigger, flips, late>>

Wake ==
  /\ timer /\ JobDue /\ run = "idle"
  /\ timer' = FALSE /\ job' = FALSE /\ run' = "replay"
  /\ UNCHANGED <<net, row, wait, fails, bad, trigger, flips, late>>

Tick ==
  /\ wait > 0 /\ wait' = wait - 1
  /\ late' = IF net = "on" /\ row = "unsent" /\ late <= 2 ^ MaxExp THEN late + 1 ELSE late
  /\ UNCHANGED <<net, row, fails, bad, job, run, timer, trigger, flips>>

Next == GoOnline \/ GoOffline \/ ServerDown \/ Start \/ Replay \/ Check \/ Arm \/ Wake \/ Tick

Spec == Init /\ [][Next]_vars
        /\ WF_vars(GoOnline) /\ WF_vars(Start) /\ WF_vars(Replay) /\ WF_vars(Check)
        /\ WF_vars(Arm) /\ WF_vars(Wake) /\ WF_vars(Tick)

\* The edit arrives without the user doing anything more.
SentByItself == <>(row = "sent")

\* Once the server answers again, the edit waits one base wait at the most, and
\* longer only after gateway errors: twice as long for each one.
SoonOnceOnline == late <= 2 ^ bad
===============================================================================
