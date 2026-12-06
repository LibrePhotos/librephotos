---------------------------- MODULE QueueLease ----------------------------
(***************************************************************************)
(* The task queue's lease (api/jobs/store.py, api/jobs/worker.py,          *)
(* api/jobs/pool.py) for the members of one TaskGroup (enqueue_group).     *)
(*                                                                         *)
(* Workers claim a task (store.claim), renew its lease every minute        *)
(* (Worker._renew -> store.renew), and end it                              *)
(* (run_task -> store.succeed / store.fail). A worker can be hard-killed;  *)
(* the pool then requeues what it held (Pool.replace -> _requeue ->        *)
(* store.requeue_worker -> _lost). The pool's reaper (store.requeue_expired*)
(* every 30 s) reads the expired leases and then requeues each (_lost).    *)
(*                                                                         *)
(* SinglePool = FALSE: several hosts, each with a pool and its reaper.      *)
(* AllowStall: a live worker may miss renewing for a whole LEASE (host     *)
(* suspend, DB outage, SQLite write lock held > 10 min).                   *)
(* Fenced: the code since #3170 -- every write after the claim matches     *)
(* the attempt (store._held: pk, status=RUNNING, worker, started_at; the   *)
(* holder <<w, inc>> here), and the reaper's _lost also lease_until < now. *)
(* Fenced = FALSE is the code before it (writes keyed on pk and status).   *)
(* Not modelled: a worker whose renew is refused stops at its next         *)
(* checkpoint (LeaseLostError); that only shortens a stall, so Succeed and *)
(* Fail stay enabled for a stalled worker here.                            *)
(* AtomicClaim = FALSE is a mutation: claim as read-then-unconditional-    *)
(* write.                                                                  *)
(* LeaseFromWrite: the lease counts from the moment the transaction holds  *)
(* its lock. FALSE is the code up to 1.7.0: the clock was read before the  *)
(* wait for the lock, so a wait longer than the lease wrote a lease that   *)
(* had run out already.                                                    *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Workers, Tasks, MaxAttempts, MaxCrashes, Cap,
          AllowStall, Fenced, AtomicClaim, LeaseFromWrite, SinglePool, NoTask, NoHolder

VARIABLES status, holder, attempts, lease, pc, cur, inc, crashes,
          reapList, ended, fired

vars == <<status, holder, attempts, lease, pc, cur, inc, crashes,
          reapList, ended, fired>>

Holders == Workers \X (0..MaxCrashes)
Me(w) == <<w, inc[w]>>
Total == Cardinality(Tasks)
Running == {t \in Tasks : status[t] = "running"}
NewLeases == IF LeaseFromWrite THEN {"fresh"} ELSE {"fresh", "expired"}
Executing(t) == {w \in Workers : pc[w] = "busy" /\ cur[w] = t}

TypeOK ==
  /\ status \in [Tasks -> {"queued", "running", "gone", "failed"}]
  /\ holder \in [Tasks -> Holders \cup {NoHolder}]
  /\ attempts \in [Tasks -> 0..(MaxAttempts + 2)]
  /\ lease \in [Tasks -> {"none", "fresh", "expired"}]
  /\ pc \in [Workers -> {"idle", "claiming", "busy", "dead"}]
  /\ cur \in [Workers -> Tasks \cup {NoTask}]
  /\ inc \in [Workers -> 0..MaxCrashes]
  /\ crashes \in 0..MaxCrashes
  /\ ended \in 0..(2 * Total + 2)
  /\ fired \in BOOLEAN

Init ==
  /\ status = [t \in Tasks |-> "queued"]
  /\ holder = [t \in Tasks |-> NoHolder]
  /\ attempts = [t \in Tasks |-> 0]
  /\ lease = [t \in Tasks |-> "none"]
  /\ pc = [w \in Workers |-> "idle"]
  /\ cur = [w \in Workers |-> NoTask]
  /\ inc = [w \in Workers |-> 0]
  /\ crashes = 0
  /\ reapList = {}
  /\ ended = 0
  /\ fired = FALSE

(* store._member_ended: ended = ended + 1, fire the follow-up once. *)
MemberEnded ==
  /\ ended' = ended + 1
  /\ fired' = (fired \/ ended + 1 >= Total)

(* store.claim: one transaction; select_for_update(skip_locked) of a queued *)
(* task, then UPDATE ... WHERE pk AND status=QUEUED. Cap is _allowed.       *)
Claim(w, t) ==
  /\ AtomicClaim
  /\ pc[w] = "idle"
  /\ status[t] = "queued"
  /\ Cardinality(Running) < Cap
  /\ status' = [status EXCEPT ![t] = "running"]
  /\ holder' = [holder EXCEPT ![t] = Me(w)]
  /\ attempts' = [attempts EXCEPT ![t] = @ + 1]
  /\ \E l \in NewLeases : lease' = [lease EXCEPT ![t] = l]
  /\ pc' = [pc EXCEPT ![w] = "busy"]
  /\ cur' = [cur EXCEPT ![w] = t]
  /\ UNCHANGED <<inc, crashes, reapList, ended, fired>>

(* Mutation only: the read and the write of the claim as two steps. *)
ClaimRead(w, t) ==
  /\ ~AtomicClaim
  /\ pc[w] = "idle"
  /\ status[t] = "queued"
  /\ pc' = [pc EXCEPT ![w] = "claiming"]
  /\ cur' = [cur EXCEPT ![w] = t]
  /\ UNCHANGED <<status, holder, attempts, lease, inc, crashes, reapList, ended, fired>>

ClaimWrite(w) ==
  /\ pc[w] = "claiming"
  /\ LET t == cur[w] IN
     /\ status' = [status EXCEPT ![t] = "running"]
     /\ holder' = [holder EXCEPT ![t] = Me(w)]
     /\ attempts' = [attempts EXCEPT ![t] = @ + 1]
     /\ lease' = [lease EXCEPT ![t] = "fresh"]
  /\ pc' = [pc EXCEPT ![w] = "busy"]
  /\ UNCHANGED <<cur, inc, crashes, reapList, ended, fired>>

Holds(w, t) == holder[t] = Me(w) /\ status[t] = "running"

Done(w) ==
  /\ pc' = [pc EXCEPT ![w] = "idle"]
  /\ cur' = [cur EXCEPT ![w] = NoTask]

(* run_task -> store.succeed: under Fenced, _still_holds locks the held   *)
(* row (SELECT FOR UPDATE / SQLite IMMEDIATE) and returns when the attempt *)
(* lost it; else _release_successors, _member_ended and the delete.        *)
Succeed(w) ==
  /\ pc[w] = "busy"
  /\ LET t == cur[w] IN
     IF Fenced /\ ~Holds(w, t)
     THEN UNCHANGED <<status, holder, lease, ended, fired>>
     ELSE /\ status' = [status EXCEPT ![t] = "gone"]
          /\ holder' = [holder EXCEPT ![t] = NoHolder]
          /\ lease' = [lease EXCEPT ![t] = "none"]
          /\ MemberEnded
  /\ Done(w)
  /\ UNCHANGED <<attempts, inc, crashes, reapList>>

(* run_task -> store.fail -> _end_rows(_held(task), FAILED): one          *)
(* conditional UPDATE; when a row changed, _member_ended.                   *)
EndFailed(t) ==
  /\ status' = [status EXCEPT ![t] = "failed"]
  /\ holder' = [holder EXCEPT ![t] = NoHolder]
  /\ lease' = [lease EXCEPT ![t] = "none"]
  /\ MemberEnded

Fail(w) ==
  /\ pc[w] = "busy"
  /\ LET t == cur[w] IN
     IF status[t] \in {"queued", "running"} /\ (~Fenced \/ Holds(w, t))
     THEN EndFailed(t)
     ELSE UNCHANGED <<status, holder, lease, ended, fired>>
  /\ Done(w)
  /\ UNCHANGED <<attempts, inc, crashes, reapList>>

(* store._lost(task, reason, rows), task read earlier (att = its attempts *)
(* then). rows is _held(task) (requeue_worker) or _held(task) with         *)
(* lease_until < now (requeue_expired); the attempt fence makes att exact. *)
LostOk(t, h) == ~Fenced \/ (holder[t] = h /\ lease[t] = "expired")
LostOkCrash(t, h) == ~Fenced \/ holder[t] = h

Lost(t, att, ok) ==
  IF att >= MaxAttempts
  THEN IF status[t] \in {"queued", "running"} /\ ok
       THEN EndFailed(t)
       ELSE UNCHANGED <<status, holder, lease, ended, fired>>
  ELSE IF status[t] = "running" /\ ok
       THEN /\ status' = [status EXCEPT ![t] = "queued"]
            /\ holder' = [holder EXCEPT ![t] = NoHolder]
            /\ lease' = [lease EXCEPT ![t] = "none"]
            /\ UNCHANGED <<ended, fired>>
       ELSE UNCHANGED <<status, holder, lease, ended, fired>>

(* A hard kill (OOM, deploy restart). *)
Crash(w) ==
  /\ pc[w] \in {"idle", "busy"}
  /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ pc' = [pc EXCEPT ![w] = "dead"]
  /\ UNCHANGED <<status, holder, attempts, lease, cur, inc, reapList, ended, fired>>

(* Pool.replace -> _requeue -> store.requeue_worker(name): the dead        *)
(* process's held task (status=RUNNING, worker=name), then _lost; the      *)
(* replacement process has a new pid, so a new name.                       *)
PoolReplace(w) ==
  /\ pc[w] = "dead"
  /\ (SinglePool => reapList = {})
  /\ LET held == {t \in Tasks : status[t] = "running" /\ holder[t] = Me(w)} IN
     IF held = {}
     THEN UNCHANGED <<status, holder, lease, ended, fired>>
     ELSE \E t \in held : Lost(t, attempts[t], LostOkCrash(t, Me(w)))
  /\ pc' = [pc EXCEPT ![w] = "idle"]
  /\ cur' = [cur EXCEPT ![w] = NoTask]
  /\ inc' = [inc EXCEPT ![w] = @ + 1]
  /\ UNCHANGED <<attempts, crashes, reapList>>

(* Ten minutes pass without a successful renew (only under AllowStall    *)
(* for a live holder; a dead holder is handled by PoolReplace anyway).    *)
Expire(t) ==
  /\ status[t] = "running"
  /\ lease[t] = "fresh"
  /\ \/ AllowStall
     \/ \E w \in Workers : holder[t] = Me(w) /\ pc[w] = "dead"
  /\ lease' = [lease EXCEPT ![t] = "expired"]
  /\ UNCHANGED <<status, holder, attempts, pc, cur, inc, crashes, reapList, ended, fired>>

(* Worker._renew -> store.renew: UPDATE WHERE pk AND worker AND status=RUNNING. *)
(* A False result marks the lease lost (Worker._lose); see Fenced above.       *)
Renew(w) ==
  /\ pc[w] = "busy"
  /\ Holds(w, cur[w])
  /\ lease[cur[w]] = "expired"
  /\ lease' = [lease EXCEPT ![cur[w]] = "fresh"]
  /\ UNCHANGED <<status, holder, attempts, pc, cur, inc, crashes, reapList, ended, fired>>

(* store.requeue_expired: list(filter(status=RUNNING, lease_until < now)). *)
(* SinglePool: Pool.tick runs it and Pool.replace in one thread, so a     *)
(* replace never falls between its read and its _lost calls.             *)
ReaperRead ==
  /\ reapList = {}
  /\ \E t \in Tasks : status[t] = "running" /\ lease[t] = "expired"
  /\ reapList' = {[task |-> t, att |-> attempts[t], h |-> holder[t]] :
                    t \in {u \in Tasks : status[u] = "running" /\ lease[u] = "expired"}}
  /\ UNCHANGED <<status, holder, attempts, lease, pc, cur, inc, crashes, ended, fired>>

(* ... then for task in expired: _lost(task, ...) in its own transaction. *)
ReaperLost ==
  /\ \E r \in reapList :
       /\ reapList' = reapList \ {r}
       /\ Lost(r.task, r.att, LostOk(r.task, r.h))
  /\ UNCHANGED <<attempts, pc, cur, inc, crashes>>

Next ==
  \/ \E w \in Workers, t \in Tasks : Claim(w, t) \/ ClaimRead(w, t)
  \/ \E w \in Workers : ClaimWrite(w) \/ Succeed(w) \/ Fail(w) \/ Crash(w)
                        \/ PoolReplace(w) \/ Renew(w)
  \/ \E t \in Tasks : Expire(t)
  \/ ReaperRead \/ ReaperLost

Fairness ==
  /\ \A w \in Workers : WF_vars(\E t \in Tasks : Claim(w, t))
  /\ \A w \in Workers : WF_vars(ClaimWrite(w))
  /\ \A w \in Workers : WF_vars(Succeed(w) \/ Fail(w))
  /\ \A w \in Workers : WF_vars(PoolReplace(w))
  /\ WF_vars(ReaperRead) /\ WF_vars(ReaperLost)

Spec == Init /\ [][Next]_vars /\ Fairness

(* ---- Promises ---- *)
(* A task is executed by at most one worker at a time. *)
NoDoubleExecution == \A t \in Tasks : Cardinality(Executing(t)) <= 1
(* The group counts each member's end once (store._member_ended). *)
EndedCountExact == ended = Cardinality({t \in Tasks : status[t] \in {"gone", "failed"}})
(* The follow-up is queued only once every member's row has ended. *)
FollowupNotEarly == fired => \A t \in Tasks : status[t] \in {"gone", "failed"}
(* A capped queue never has more than Cap tasks executing. *)
CapRespected == Cardinality({w \in Workers : pc[w] = "busy"}) <= Cap
(* Every member ends (none is lost). *)
EveryTaskEnds == <>(\A t \in Tasks : status[t] \in {"gone", "failed"})
=============================================================================
