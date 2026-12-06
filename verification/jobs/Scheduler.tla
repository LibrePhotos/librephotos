----------------------------- MODULE Scheduler -----------------------------
(* api/jobs/scheduler.run_due in the pool of every host (Pool.tick, 5 s):   *)
(* read the due schedules, then fire(schedule, now) each: UPDATE next_run = *)
(* following(...) WHERE pk AND next_run = the value read, and in the same   *)
(* transaction store.add(..., dedupe_key=schedule:pk). An interval schedule.*)
(* CompareNextRun = FALSE is the mutation: UPDATE WHERE pk only.            *)
EXTENDS Naturals
CONSTANTS Pools, Step, MaxTime, CompareNextRun
VARIABLES now, nextRun, snap, pc, fires, openTask
vars == <<now, nextRun, snap, pc, fires, openTask>>
Occ == 0..(MaxTime + Step)
TypeOK == /\ now \in 0..MaxTime /\ nextRun \in Occ
          /\ pc \in [Pools -> {"idle", "read"}] /\ fires \in [Occ -> 0..5]
          /\ openTask \in BOOLEAN
Init == /\ now = 0 /\ nextRun = 0 /\ snap = [p \in Pools |-> 0]
        /\ pc = [p \in Pools |-> "idle"] /\ fires = [o \in Occ |-> 0] /\ openTask = FALSE
Tick == /\ now < MaxTime /\ now' = now + 1 /\ UNCHANGED <<nextRun, snap, pc, fires, openTask>>
Following(n) == n + Step * (((now - n) \div Step) + 1)
ReadDue(p) == /\ pc[p] = "idle" /\ nextRun <= now
              /\ snap' = [snap EXCEPT ![p] = nextRun] /\ pc' = [pc EXCEPT ![p] = "read"]
              /\ UNCHANGED <<now, nextRun, fires, openTask>>
Fire(p) ==
  /\ pc[p] = "read"
  /\ pc' = [pc EXCEPT ![p] = "idle"]
  /\ IF ~CompareNextRun \/ nextRun = snap[p]
     THEN /\ nextRun' = Following(snap[p])
          /\ IF openTask THEN UNCHANGED <<fires, openTask>>
             ELSE /\ fires' = [fires EXCEPT ![snap[p]] = @ + 1] /\ openTask' = TRUE
     ELSE UNCHANGED <<nextRun, fires, openTask>>
  /\ UNCHANGED <<now, snap>>
TaskEnds == /\ openTask /\ openTask' = FALSE /\ UNCHANGED <<now, nextRun, snap, pc, fires>>
Next == Tick \/ TaskEnds \/ \E p \in Pools : ReadDue(p) \/ Fire(p)
Spec == Init /\ [][Next]_vars
OncePerOccurrence == \A o \in Occ : fires[o] <= 1
=============================================================================
