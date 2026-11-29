---------------------------- MODULE SyncFeed ----------------------------
(* The mobile/desktop delta feed (api/views/sync.py BaseSyncView.get) and the
   writers that move Photo.last_modified (auto_now / timezone.now() in
   edits._record, set_rating, renditions._touch, sync_signals._bump_photo_ids,
   and DeletionLog.deleted_at auto_now_add for tombstones).

   A writer takes its timestamp in Python (Stamp) and its row becomes visible
   only when its transaction commits (Commit). The client pulls every
   committed row with last_modified > cursor and stores the last row's
   last_modified as its durable cursor (mobile src/sync/remote/applier.ts).

   Mode = "pg":     no ordering between Stamp and other writers' commits.
   Mode = "sqlite": one writer at a time (transaction_mode IMMEDIATE).
       Kind "txn":  BEGIN IMMEDIATE takes the lock, then Stamp, then Commit
                    (e.g. set_capture_times batch, _store, render_rendition).
       Kind "auto": a queryset .update(last_modified=timezone.now()) in
                    autocommit: Stamp is evaluated before the statement waits
                    for the lock (set_rating, _touch outside atomic).
   HorizonFix = TRUE: the feed serves only rows below the oldest in-flight
   stamp (a pg_snapshot_xmin-style horizon). FALSE is the code. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Writers, TxnWriters, Mode, HorizonFix, MaxPulls

Kind == [w \in Writers |-> IF w \in TxnWriters THEN "txn" ELSE "auto"]

VARIABLES pc, ts, clock, committed, cursor, seen, lock, pulls

vars == <<pc, ts, clock, committed, cursor, seen, lock, pulls>>

TypeOK ==
  /\ pc \in [Writers -> {"idle", "locked", "stamped", "done"}]
  /\ ts \in [Writers -> Nat]
  /\ committed \subseteq Writers
  /\ cursor \in Nat
  /\ seen \subseteq Writers
  /\ lock \in Writers \cup {"none"}

Init ==
  /\ pc = [w \in Writers |-> "idle"]
  /\ ts = [w \in Writers |-> 0]
  /\ clock = 1
  /\ committed = {}
  /\ cursor = 0
  /\ seen = {}
  /\ lock = "none"
  /\ pulls = 0

\* SQLite txn writer: BEGIN IMMEDIATE.
Begin(w) ==
  /\ Mode = "sqlite" /\ Kind[w] = "txn"
  /\ pc[w] = "idle" /\ lock = "none"
  /\ lock' = w /\ pc' = [pc EXCEPT ![w] = "locked"]
  /\ UNCHANGED <<ts, clock, committed, cursor, seen, pulls>>

\* timezone.now() for last_modified (auto_now pre_save, or the .update() kwarg).
Stamp(w) ==
  /\ IF Mode = "sqlite" /\ Kind[w] = "txn" THEN pc[w] = "locked" ELSE pc[w] = "idle"
  /\ ts' = [ts EXCEPT ![w] = clock]
  /\ clock' = clock + 1
  /\ pc' = [pc EXCEPT ![w] = "stamped"]
  /\ UNCHANGED <<committed, cursor, seen, lock, pulls>>

\* COMMIT (autocommit statement or the end of transaction.atomic()).
Commit(w) ==
  /\ pc[w] = "stamped"
  /\ IF Mode = "sqlite"
       THEN IF Kind[w] = "txn" THEN lock = w ELSE lock = "none"
       ELSE TRUE
  /\ committed' = committed \cup {w}
  /\ pc' = [pc EXCEPT ![w] = "done"]
  /\ lock' = "none"
  /\ UNCHANGED <<ts, clock, cursor, seen, pulls>>

InFlight == {w \in Writers : pc[w] = "stamped" \/ pc[w] = "locked"}
Horizon == IF \E w \in InFlight : pc[w] = "stamped"
             THEN CHOOSE t \in {ts[w] : w \in {x \in InFlight : pc[x] = "stamped"}} :
                    \A x \in {y \in InFlight : pc[y] = "stamped"} : t <= ts[x]
             ELSE clock

Max(S) == CHOOSE m \in S : \A x \in S : x <= m

\* BaseSyncView.get: one READ COMMITTED snapshot, last_modified > cursor;
\* the client applies the page and stores next_cursor (the last row's stamp).
Pull ==
  /\ pulls < MaxPulls
  /\ LET page == {w \in committed : ts[w] > cursor /\ (~HorizonFix \/ ts[w] < Horizon)}
     IN /\ page # {}
        /\ seen' = seen \cup page
        /\ cursor' = Max({ts[w] : w \in page})
  /\ pulls' = pulls + 1
  /\ UNCHANGED <<pc, ts, clock, committed, lock>>

Next ==
  \/ \E w \in Writers : Begin(w) \/ Stamp(w) \/ Commit(w)
  \/ Pull

Spec == Init /\ [][Next]_vars

\* The promise: a committed change at or below the client's cursor was delivered.
NoMissedChange == \A w \in committed : ts[w] <= cursor => w \in seen
=============================================================================
