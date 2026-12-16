-------------------------- MODULE SearchTextRebuild --------------------------
EXTENDS TLC

CONSTANTS ReadAfterLock, LocationLocks
VARIABLES phase, source, owner, captured, indexed, seen, placed
vars == <<phase, source, owner, captured, indexed, seen, placed>>
Writers == {"caption", "other"}
Actors == Writers \cup {"place"}

Init ==
  /\ phase = [a \in Actors |-> "ready"]
  /\ source = [w \in Writers |-> FALSE]
  /\ owner = "none"
  /\ captured = [w \in Writers |-> source]
  /\ indexed = source
  /\ seen = indexed
  /\ placed = FALSE

Begin(w) ==
  /\ phase[w] = "ready"
  /\ phase' = [phase EXCEPT ![w] = "staged"]
  /\ UNCHANGED <<source, owner, captured, indexed, seen, placed>>

Lock(w) ==
  /\ owner = "none"
  /\ phase[w] = IF ReadAfterLock THEN "staged" ELSE "read"
  /\ owner' = w
  /\ phase' = [phase EXCEPT ![w] = IF ReadAfterLock THEN "locked" ELSE "write"]
  /\ UNCHANGED <<source, captured, indexed, seen, placed>>

Read(w) ==
  /\ phase[w] = IF ReadAfterLock THEN "locked" ELSE "staged"
  /\ captured' = [captured EXCEPT ![w] = [source EXCEPT ![w] = TRUE]]
  /\ phase' = [phase EXCEPT ![w] = IF ReadAfterLock THEN "write" ELSE "read"]
  /\ UNCHANGED <<source, owner, indexed, seen, placed>>

Commit(w) ==
  /\ phase[w] = "write"
  /\ owner = w
  /\ source' = [source EXCEPT ![w] = TRUE]
  /\ indexed' = captured[w]
  /\ owner' = "none"
  /\ phase' = [phase EXCEPT ![w] = "done"]
  /\ UNCHANGED <<captured, seen, placed>>

Rollback(w) ==
  /\ phase[w] \in {"staged", "locked", "read", "write"}
  /\ phase' = [phase EXCEPT ![w] = "ready"]
  /\ owner' = IF owner = w THEN "none" ELSE owner
  /\ UNCHANGED <<source, captured, indexed, seen, placed>>

PlaceLock ==
  /\ LocationLocks
  /\ owner = "none"
  /\ phase["place"] = "ready"
  /\ owner' = "place"
  /\ phase' = [phase EXCEPT !["place"] = "locked"]
  /\ UNCHANGED <<source, captured, indexed, seen, placed>>

PlaceRead ==
  /\ phase["place"] = IF LocationLocks THEN "locked" ELSE "ready"
  /\ seen' = indexed
  /\ phase' = [phase EXCEPT !["place"] = "write"]
  /\ UNCHANGED <<source, owner, captured, indexed, placed>>

PlaceCommit ==
  /\ phase["place"] = "write"
  /\ owner \in {"none", "place"}
  /\ indexed' = seen
  /\ placed' = TRUE
  /\ owner' = "none"
  /\ phase' = [phase EXCEPT !["place"] = "done"]
  /\ UNCHANGED <<source, captured, seen>>

PlaceRollback ==
  /\ phase["place"] \in {"locked", "write"}
  /\ phase' = [phase EXCEPT !["place"] = "ready"]
  /\ owner' = IF owner = "place" THEN "none" ELSE owner
  /\ UNCHANGED <<source, captured, indexed, seen, placed>>

Next == \/ \E w \in Writers: Begin(w) \/ Lock(w) \/ Read(w) \/ Commit(w) \/ Rollback(w)
        \/ PlaceLock \/ PlaceRead \/ PlaceCommit \/ PlaceRollback
        \/ /\ \A a \in Actors: phase[a] = "done"
           /\ UNCHANGED vars

Spec == Init /\ [][Next]_vars
SearchTextMatchesSources == indexed = source
PlaceIndexed == phase["place"] = "done" => placed
=============================================================================
