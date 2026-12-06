----------------------------- MODULE Throttle -----------------------------
(* api/jobs/throttle.take(key, seconds): UPDATE Throttle SET next_at = now+s *)
(* WHERE key AND next_at <= now; else INSERT (primary key) ; on             *)
(* IntegrityError read next_at and wait. Callers in several processes.      *)
(* AtomicUpdate = FALSE is the mutation: read next_at, then write it.       *)
EXTENDS Naturals
CONSTANTS Procs, Seconds, MaxTime, AtomicUpdate
VARIABLES now, row, pc, seen, grants
vars == <<now, row, pc, seen, grants>>
None == MaxTime + Seconds + 1
TypeOK == /\ now \in 0..MaxTime /\ row \in 0..None
          /\ pc \in [Procs -> {"start", "read", "insert", "done"}]
          /\ grants \in [0..MaxTime -> 0..10]
Init == /\ now = 0 /\ row = None /\ pc = [p \in Procs |-> "start"]
        /\ seen = [p \in Procs |-> 0] /\ grants = [t \in 0..MaxTime |-> 0]
Grant(p) == /\ grants' = [grants EXCEPT ![now] = @ + 1] /\ pc' = [pc EXCEPT ![p] = "done"]
Tick == /\ now < MaxTime /\ now' = now + 1 /\ UNCHANGED <<row, pc, seen, grants>>
Update(p) ==
  /\ pc[p] = "start" /\ AtomicUpdate
  /\ IF row # None /\ row <= now
     THEN /\ row' = now + Seconds /\ Grant(p)
     ELSE /\ pc' = [pc EXCEPT ![p] = "insert"] /\ UNCHANGED <<row, grants>>
  /\ UNCHANGED <<now, seen>>
ReadRow(p) ==
  /\ pc[p] = "start" /\ ~AtomicUpdate
  /\ seen' = [seen EXCEPT ![p] = row] /\ pc' = [pc EXCEPT ![p] = "read"]
  /\ UNCHANGED <<now, row, grants>>
WriteRow(p) ==
  /\ pc[p] = "read"
  /\ IF seen[p] # None /\ seen[p] <= now
     THEN /\ row' = now + Seconds /\ Grant(p)
     ELSE /\ pc' = [pc EXCEPT ![p] = "insert"] /\ UNCHANGED <<row, grants>>
  /\ UNCHANGED <<now, seen>>
Insert(p) ==
  /\ pc[p] = "insert"
  /\ IF row = None
     THEN /\ row' = now + Seconds /\ Grant(p)
     ELSE /\ pc' = [pc EXCEPT ![p] = "start"] /\ UNCHANGED <<row, grants>>
  /\ UNCHANGED <<now, seen>>
Next == Tick \/ \E p \in Procs : Update(p) \/ ReadRow(p) \/ WriteRow(p) \/ Insert(p)
Spec == Init /\ [][Next]_vars
AtMostOnePerWindow ==
  \A t \in 0..MaxTime : \A u \in t..MaxTime :
    (u < t + Seconds) => (IF t = u THEN grants[t] ELSE grants[t] + grants[u]) <= 1
=============================================================================
