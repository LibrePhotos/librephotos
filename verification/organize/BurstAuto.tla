----------------------------- MODULE BurstAuto -----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, Recheck, MarkFirst, Older

VARIABLES there, state, stacked, job, seen, batch, crashes, changes

vars == <<there, state, stacked, job, seen, batch, crashes, changes>>

Init ==
  /\ there = Older
  /\ state = [p \in Photos |-> IF p \in Older THEN "looked" ELSE "new"]
  /\ stacked = {}
  /\ job = "idle"
  /\ seen = {}
  /\ batch = {}
  /\ crashes = 0
  /\ changes = 0

Arrive(p) ==
  /\ p \notin there
  /\ there' = there \cup {p}
  /\ UNCHANGED <<state, stacked, job, seen, batch, crashes, changes>>

Fresh == {p \in there : state[p] = "new"}

Read ==
  /\ job = "idle"
  /\ Fresh # {}
  /\ batch' = Fresh
  /\ seen' = {p \in there : state[p] # "apart"}
  /\ IF MarkFirst
       THEN state' = [p \in Photos |-> IF p \in Fresh THEN "looked" ELSE state[p]]
       ELSE UNCHANGED state
  /\ job' = "read"
  /\ UNCHANGED <<there, stacked, crashes, changes>>

Free == IF Recheck THEN {p \in seen : state[p] # "apart"} ELSE seen

Join ==
  /\ job = "read"
  /\ stacked' = IF Cardinality(Free) >= 2 THEN stacked \cup Free ELSE stacked
  /\ job' = "joined"
  /\ UNCHANGED <<there, state, seen, batch, crashes, changes>>

Mark ==
  /\ job = "joined"
  /\ state' = [p \in Photos |->
       IF p \in batch /\ state[p] = "new" THEN "looked" ELSE state[p]]
  /\ job' = "idle"
  /\ seen' = {}
  /\ batch' = {}
  /\ UNCHANGED <<there, stacked, crashes, changes>>

Crash ==
  /\ job # "idle"
  /\ crashes < 1
  /\ crashes' = crashes + 1
  /\ job' = "idle"
  /\ seen' = {}
  /\ batch' = {}
  /\ UNCHANGED <<there, state, stacked, changes>>

Unstack ==
  /\ stacked # {}
  /\ changes < 1
  /\ changes' = changes + 1
  /\ state' = [p \in Photos |-> IF p \in stacked THEN "apart" ELSE state[p]]
  /\ stacked' = {}
  /\ UNCHANGED <<there, job, seen, batch, crashes>>

Next ==
  \/ \E p \in Photos : Arrive(p)
  \/ Read \/ Join \/ Mark \/ Crash \/ Unstack

Spec ==
  /\ Init
  /\ [][Next]_vars
  /\ \A p \in Photos : WF_vars(Arrive(p))
  /\ WF_vars(Read)
  /\ WF_vars(Join)
  /\ WF_vars(Mark)

ApartStaysApart == \A p \in stacked : state[p] # "apart"

Loose == {p \in there : state[p] # "apart"}

OldAlone == Photos = Older => stacked = {}

BurstIsStacked ==
  <>[](Loose = {} \/ Cardinality(Loose) < 2 \/ Loose \subseteq stacked \/ Photos = Older)
=============================================================================
