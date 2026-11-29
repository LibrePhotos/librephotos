---------------------------- MODULE SyncFeed ----------------------------
(* The mobile delta feed (apps/backend/api/views/sync.py BaseSyncView.get,
   SyncCursor) and the writers that move last_modified (auto_now or
   timezone.now() in edits._record, set_rating, renditions._touch,
   sync_signals._bump_photo_ids) and DeletionLog.deleted_at (auto_now_add).

   A writer takes its timestamp in Python (Stamp) and its row becomes visible
   only when its transaction commits (Commit). Time passes in Tick. Lag bounds
   how far the server clock may run past a stamp that is not committed yet:
   the time from stamp to commit plus the clock skew between pods. Skew lets
   a stamp lag the server clock already when it is taken. DistinctStamps
   forbids two writers the same timestamp (microsecond clocks of writers
   that the SQLite write lock serializes).

   Writers in Deleters write a tombstone instead of a row.

   Writers in BatchWriters work over many rows before they write (Classify
   Media, resetting a category to auto over a selection): Stage is the work,
   Stamp the bulk_update. With StampAtWrite = FALSE the stamp is taken in
   Stage, on the in-memory row, and the work between Stage and Stamp has no
   bound, so Tick does not wait for it. With StampAtWrite = TRUE
   (OwnedQuerySet.bulk_update) the stamp is taken in Stamp, right before
   the write.

   Mode = "pg":     no ordering between Stamp and other writers' commits.
   Mode = "sqlite": one writer at a time (transaction_mode IMMEDIATE).
       Kind "txn":  BEGIN IMMEDIATE takes the lock, then Stamp, then Commit.
       Kind "auto": a queryset .update(last_modified=timezone.now()) in
                    autocommit: Stamp is taken before the statement waits
                    for the lock.

   Design = "strict": the feed before 1.8.0. Every page serves the committed
   rows after the cursor (last_modified, pk) and the tombstones with
   deleted_at > the cursor's last_modified; the client stores the last
   row's key (apps/mobile/src/sync/remote/applier.ts).
   Design = "overlap": the 1.8.0 cursor. A page serves PageSize rows after the
   cursor. A full page continues the pass and carries its anchor (the server
   time of the pass's first page). A short page ends it: the resume cursor
   is the last row's key or, if that is newer, the anchor minus Overlap,
   from which the next pass serves rows again (last_modified >= floor). The
   first page of a pass serves the tombstones with deleted_at >= the previous
   anchor minus Overlap. AnchorPerPage is a mutation: the anchor is taken on
   every page instead of once per pass. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Writers, TxnWriters, Deleters, BatchWriters, StampAtWrite, Mode, Design, PageSize, Lag, Skew,
          Overlap, AnchorPerPage, DistinctStamps, MaxPulls, MaxTime

Kind == [w \in Writers |-> IF w \in TxnWriters THEN "txn" ELSE "auto"]

VARIABLES pc, ts, clock, committed, lock, pulls, seen, pos, anchor, inPass, passBase

vars == <<pc, ts, clock, committed, lock, pulls, seen, pos, anchor, inPass, passBase>>

Sub(a, b) == IF a > b THEN a - b ELSE 0
Key(w) == <<ts[w], w>>
Before(a, b) == a[1] < b[1] \/ (a[1] = b[1] /\ a[2] < b[2])

TypeOK ==
  /\ pc \in [Writers -> {"idle", "staged", "locked", "stamped", "done"}]
  /\ ts \in [Writers -> 0..MaxTime]
  /\ clock \in 1..MaxTime
  /\ committed \subseteq Writers
  /\ lock \in Writers \cup {0}
  /\ seen \subseteq Writers
  /\ pos \in (0..MaxTime) \X (0..Cardinality(Writers))
  /\ anchor \in 0..MaxTime
  /\ inPass \in BOOLEAN
  /\ passBase \subseteq Writers

Init ==
  /\ pc = [w \in Writers |-> "idle"]
  /\ ts = [w \in Writers |-> 0]
  /\ clock = 1
  /\ committed = {}
  /\ lock = 0
  /\ pulls = 0
  /\ seen = {}
  /\ pos = <<0, 0>>
  /\ anchor = 0
  /\ inPass = FALSE
  /\ passBase = {}

Begin(w) ==
  /\ Mode = "sqlite" /\ Kind[w] = "txn"
  /\ pc[w] = "idle" /\ lock = 0
  /\ lock' = w /\ pc' = [pc EXCEPT ![w] = "locked"]
  /\ UNCHANGED <<ts, clock, committed, pulls, seen, pos, anchor, inPass, passBase>>

TakeStamp(w) ==
  \E d \in 0..Skew :
    /\ d < clock
    /\ DistinctStamps => \A x \in Writers : x # w => ts[x] # clock - d
    /\ ts' = [ts EXCEPT ![w] = clock - d]

Stage(w) ==
  /\ w \in BatchWriters /\ pc[w] = "idle"
  /\ IF StampAtWrite THEN UNCHANGED ts ELSE TakeStamp(w)
  /\ pc' = [pc EXCEPT ![w] = "staged"]
  /\ UNCHANGED <<clock, committed, lock, pulls, seen, pos, anchor, inPass, passBase>>

Stamp(w) ==
  /\ IF w \in BatchWriters THEN pc[w] = "staged"
     ELSE IF Mode = "sqlite" /\ Kind[w] = "txn" THEN pc[w] = "locked" ELSE pc[w] = "idle"
  /\ IF w \in BatchWriters /\ ~StampAtWrite THEN UNCHANGED ts ELSE TakeStamp(w)
  /\ pc' = [pc EXCEPT ![w] = "stamped"]
  /\ UNCHANGED <<clock, committed, lock, pulls, seen, pos, anchor, inPass, passBase>>

Commit(w) ==
  /\ pc[w] = "stamped"
  /\ IF Mode = "sqlite"
       THEN IF Kind[w] = "txn" THEN lock = w ELSE lock = 0
       ELSE TRUE
  /\ committed' = committed \cup {w}
  /\ pc' = [pc EXCEPT ![w] = "done"]
  /\ lock' = 0
  /\ UNCHANGED <<ts, clock, pulls, seen, pos, anchor, inPass, passBase>>

Tick ==
  /\ clock < MaxTime
  /\ \A w \in Writers : pc[w] = "stamped" => clock + 1 - ts[w] <= Lag
  /\ clock' = clock + 1
  /\ UNCHANGED <<pc, ts, committed, lock, pulls, seen, pos, anchor, inPass, passBase>>

Rows == {w \in committed \ Deleters : Before(pos, Key(w))}
Page == {w \in Rows : Cardinality({x \in Rows : Before(Key(x), Key(w))}) < PageSize}
LastKey(S) == Key(CHOOSE w \in S : \A x \in S : ~Before(Key(w), Key(x)))
Full == Cardinality(Page) = PageSize
PassAnchor == IF inPass /\ ~AnchorPerPage THEN anchor ELSE clock
Since == IF Design = "strict" THEN pos[1] + 1 ELSE Sub(anchor, Overlap)
Tombs ==
  IF Design = "overlap" /\ inPass
    THEN {}
    ELSE {w \in committed \cap Deleters : ts[w] >= Since}

Pull ==
  /\ pulls < MaxPulls
  /\ pulls' = pulls + 1
  /\ seen' = seen \cup Page \cup Tombs
  /\ passBase' = IF inPass THEN passBase ELSE committed
  /\ IF Design = "strict"
       THEN /\ pos' = IF Page = {} THEN pos ELSE LastKey(Page)
            /\ inPass' = (Page # {})
            /\ UNCHANGED anchor
       ELSE LET end == IF Page = {} THEN pos ELSE LastKey(Page)
                floor == <<Sub(PassAnchor, Overlap), 0>>
            IN /\ pos' = IF Full \/ Before(end, floor) THEN end ELSE floor
               /\ inPass' = Full
               /\ anchor' = PassAnchor
  /\ UNCHANGED <<pc, ts, clock, committed, lock>>

Next ==
  \/ \E w \in Writers : Begin(w) \/ Stage(w) \/ Stamp(w) \/ Commit(w)
  \/ Tick
  \/ Pull

Spec == Init /\ [][Next]_vars

Ahead(w) ==
  \/ Before(pos, Key(w))
  \/ Design = "overlap" /\ inPass /\ ts[w] >= Sub(anchor, Overlap)

NoMissedChange ==
  \A w \in committed \ Deleters : w \notin seen => Ahead(w)

NoMissedTombstone ==
  \A w \in committed \cap Deleters : w \notin seen => ts[w] >= Since

PassDelivers == (pulls > 0 /\ ~inPass) => passBase \subseteq seen
=============================================================================
