-------------------------- MODULE SearchTextRebuild --------------------------
EXTENDS TLC

CONSTANT ReadAfterLock
VARIABLES phase, source, owner, captured, indexed
vars == <<phase, source, owner, captured, indexed>>
Writers == {"caption", "other"}

Init ==
  /\ phase = [w \in Writers |-> "ready"]
  /\ source = [w \in Writers |-> FALSE]
  /\ owner = "none"
  /\ captured = [w \in Writers |-> source]
  /\ indexed = source

Begin(w) ==
  /\ phase[w] = "ready"
  /\ phase' = [phase EXCEPT ![w] = "staged"]
  /\ UNCHANGED <<source, owner, captured, indexed>>

Lock(w) ==
  /\ owner = "none"
  /\ phase[w] = IF ReadAfterLock THEN "staged" ELSE "read"
  /\ owner' = w
  /\ phase' = [phase EXCEPT ![w] = IF ReadAfterLock THEN "locked" ELSE "write"]
  /\ UNCHANGED <<source, captured, indexed>>

Read(w) ==
  /\ phase[w] = IF ReadAfterLock THEN "locked" ELSE "staged"
  /\ captured' = [captured EXCEPT ![w] = [source EXCEPT ![w] = TRUE]]
  /\ phase' = [phase EXCEPT ![w] = IF ReadAfterLock THEN "write" ELSE "read"]
  /\ UNCHANGED <<source, owner, indexed>>

Commit(w) ==
  /\ phase[w] = "write"
  /\ owner = w
  /\ source' = [source EXCEPT ![w] = TRUE]
  /\ indexed' = captured[w]
  /\ owner' = "none"
  /\ phase' = [phase EXCEPT ![w] = "done"]
  /\ UNCHANGED captured

Rollback(w) ==
  /\ phase[w] \in {"staged", "locked", "read", "write"}
  /\ phase' = [phase EXCEPT ![w] = "ready"]
  /\ owner' = IF owner = w THEN "none" ELSE owner
  /\ UNCHANGED <<source, captured, indexed>>

Next == \/ \E w \in Writers: Begin(w) \/ Lock(w) \/ Read(w) \/ Commit(w) \/ Rollback(w)
        \/ /\ \A w \in Writers: phase[w] = "done"
           /\ UNCHANGED vars

Spec == Init /\ [][Next]_vars
SearchTextMatchesSources == indexed = source
=============================================================================
