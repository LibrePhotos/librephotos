---- MODULE SidecarLease ----
\* Promise (api/models/sidecar_watch_lease.py, api/runtime/supervisor.py):
\* at most one watchdog run checks a sidecar at a time, and a run that dies
\* holding the lease blocks it only until expires_at.
\*
\* check_services: holder = uuid4 per run; SidecarWatchLeaseManager.take is
\* get_or_create then ONE conditional UPDATE (expired, or held by me);
\* give_back is an UPDATE where holder = me. A run may be hard-killed while it
\* works and never give the lease back. Time is a global integer clock
\* (timezone.now() on one host: watch_key includes the hostname).
\* DbError = TRUE: take raises DatabaseError and _take_watch returns True
\* (fail open on purpose, supervisor.py:262-267).
EXTENDS Naturals, FiniteSets

CONSTANTS Runs, L, MaxWork, T, DbError

VARIABLES now, holder, expires, st, since

vars == <<now, holder, expires, st, since>>

None == "none"

TypeOK ==
  /\ now \in 0..T
  /\ holder \in Runs \cup {None}
  /\ expires \in 0..(T + L)
  /\ st \in [Runs -> {"idle", "working", "done", "dead"}]
  /\ since \in [Runs -> 0..T]

Init ==
  /\ now = 0
  /\ holder = None
  /\ expires = 0
  /\ st = [r \in Runs |-> "idle"]
  /\ since = [r \in Runs |-> 0]

\* SidecarWatchLease.objects.take: the conditional UPDATE.
Take(r) ==
  /\ st[r] = "idle"
  /\ IF expires <= now \/ holder = r
     THEN /\ holder' = r
          /\ expires' = now + L
          /\ st' = [st EXCEPT ![r] = "working"]
          /\ since' = [since EXCEPT ![r] = now]
     ELSE /\ st' = [st EXCEPT ![r] = "done"]
          /\ UNCHANGED <<holder, expires, since>>
  /\ UNCHANGED now

\* _take_watch on DatabaseError: watch without a lease.
TakeFailOpen(r) ==
  /\ DbError
  /\ st[r] = "idle"
  /\ st' = [st EXCEPT ![r] = "working"]
  /\ since' = [since EXCEPT ![r] = now]
  /\ UNCHANGED <<now, holder, expires>>

\* finally: _give_back_watch.
Finish(r) ==
  /\ st[r] = "working"
  /\ IF holder = r THEN expires' = 0 ELSE UNCHANGED expires
  /\ st' = [st EXCEPT ![r] = "done"]
  /\ UNCHANGED <<now, holder, since>>

Crash(r) ==
  /\ st[r] = "working"
  /\ st' = [st EXCEPT ![r] = "dead"]
  /\ UNCHANGED <<now, holder, expires, since>>

\* A run's probe + stop + start takes at most MaxWork ticks.
Tick ==
  /\ now < T
  /\ \A r \in Runs : st[r] = "working" => now + 1 - since[r] <= MaxWork
  /\ now' = now + 1
  /\ UNCHANGED <<holder, expires, st, since>>

Finished == (\A r \in Runs : st[r] \in {"done", "dead"}) /\ UNCHANGED vars

Next ==
  \/ \E r \in Runs : Take(r) \/ TakeFailOpen(r) \/ Finish(r) \/ Crash(r)
  \/ Tick
  \/ Finished
  \/ (now = T /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars

OneWatcher == Cardinality({r \in Runs : st[r] = "working"}) <= 1

\* A dead holder blocks the sidecar for at most L ticks.
BoundedBlock == expires <= now + L
====
