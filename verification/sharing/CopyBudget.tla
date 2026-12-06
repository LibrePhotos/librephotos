---- MODULE CopyBudget ----
\* "At most N new copies an hour, and nobody under that is turned away."
\* One recipient's row, LibraryShare(copies_hour, copies_made) or
\* CopyBudget(hour, made), and the requests of all web processes counting on
\* it: _count_copy (apps/backend/api/sharing/copies.py). Every step is one
\* conditional UPDATE; PostgreSQL checks its condition again after waiting for
\* the row, SQLite writes one after the other.
\*   Start(r)   : _hour(), the hour by the request's clock.
\*   Count(r)   : one more within the current hour, below N.
\*   Renew(r)   : a new hour at one, when the row is of an earlier hour.
\*   Again(r)   : one more again, when another request started the hour in
\*                between.
\*   Tick       : the next hour begins.
\* Mode = "code" is the code. "two" is the code before this fix: no Again, and
\* Count takes the request's own hour only. "read" is a mutation that reads
\* the count first and writes it back.
EXTENDS Naturals, FiniteSets

CONSTANTS Mode, N, R, LastHour

VARIABLES clock, hour, made, pc, mine, seen, granted, needless
vars == <<clock, hour, made, pc, mine, seen, granted, needless>>

Init ==
  /\ clock = 1
  /\ hour = 0
  /\ made = N
  /\ pc = [r \in R |-> "idle"]
  /\ mine = [r \in R |-> 0]
  /\ seen = [r \in R |-> 0]
  /\ granted = [h \in 0..LastHour |-> IF h = 0 THEN N ELSE 0]
  /\ needless = FALSE

Tick ==
  /\ clock < LastHour
  /\ clock' = clock + 1
  /\ UNCHANGED <<hour, made, pc, mine, seen, granted, needless>>

Start(r) ==
  /\ pc[r] = "idle"
  /\ mine' = [mine EXCEPT ![r] = clock]
  /\ pc' = [pc EXCEPT ![r] = "count"]
  /\ UNCHANGED <<clock, hour, made, seen, granted, needless>>

Current(r) == IF Mode = "two" THEN hour = mine[r] ELSE hour >= mine[r]

Grant(r, h, m) ==
  /\ hour' = h
  /\ made' = m
  /\ granted' = [granted EXCEPT ![h] = granted[h] + 1]
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED needless

Refuse(r) ==
  /\ pc' = [pc EXCEPT ![r] = "refused"]
  /\ needless' = (needless \/ made < N)
  /\ UNCHANGED <<hour, made, granted>>

Count(r) ==
  /\ pc[r] = "count"
  /\ IF Current(r) /\ made < N
       THEN IF Mode = "read"
              THEN /\ seen' = [seen EXCEPT ![r] = made]
                   /\ pc' = [pc EXCEPT ![r] = "write"]
                   /\ UNCHANGED <<hour, made, granted, needless>>
              ELSE Grant(r, hour, made + 1) /\ UNCHANGED seen
       ELSE /\ pc' = [pc EXCEPT ![r] = "renew"]
            /\ UNCHANGED <<hour, made, seen, granted, needless>>
  /\ UNCHANGED <<clock, mine>>

WriteBack(r) ==
  /\ pc[r] = "write"
  /\ Grant(r, hour, seen[r] + 1)
  /\ UNCHANGED <<clock, mine, seen>>

Renew(r) ==
  /\ pc[r] = "renew"
  /\ IF hour < mine[r]
       THEN Grant(r, mine[r], 1)
       ELSE IF Mode = "two"
         THEN Refuse(r)
         ELSE /\ pc' = [pc EXCEPT ![r] = "again"]
              /\ UNCHANGED <<hour, made, granted, needless>>
  /\ UNCHANGED <<clock, mine, seen>>

Again(r) ==
  /\ pc[r] = "again"
  /\ IF Current(r) /\ made < N THEN Grant(r, hour, made + 1) ELSE Refuse(r)
  /\ UNCHANGED <<clock, mine, seen>>

Next ==
  Tick \/ \E r \in R :
    Start(r) \/ Count(r) \/ WriteBack(r) \/ Renew(r) \/ Again(r)

Spec == Init /\ [][Next]_vars

TypeOK == hour \in 0..LastHour /\ made \in 0..N

WithinTheBound == \A h \in 0..LastHour : granted[h] <= N

NobodyIsTurnedAwayNeedlessly == ~needless
====
