----------------------------- MODULE BurstAuto -----------------------------
(***************************************************************************)
(* Bursts among new photos are stacked after a scan or an upload.          *)
(* Photos are numbered; 1 to 3 are frames of one burst, 4 and 5 of another *)
(* one right after it, so each photo is a neighbour of all.                *)
(*                                                                         *)
(* Arrive   a scan or an upload adds a photo: burst_state NEW.             *)
(* Read     stack_new_bursts: the new photos and their neighbours.         *)
(* Join     _join for each burst with a photo of the batch.                *)
(* Mark     burst_state null, "looked", for photos still NEW.              *)
(* Crash    the worker dies; the next scan or upload starts over.          *)
(* Unstack  the user takes a stack apart: KEPT_APART.                      *)
(* Hide     the user hides, archives or trashes a photo.                   *)
(*                                                                         *)
(* Recheck = FALSE: Join trusts what Read saw.                             *)
(* MarkFirst = TRUE: photos are marked before they are stacked.            *)
(* NeedsNew = FALSE: bursts without a photo of the batch are stacked too.  *)
(* KeepCover: "shown" a cover stays while it is shown, "always" it stays.  *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Older, Recheck, MarkFirst, NeedsNew, KeepCover

Photos == 1..5
Bursts == {{1, 2, 3}, {4, 5}}

VARIABLES there, state, shown, stack, cover, job, seen, batch, faults

vars == <<there, state, shown, stack, cover, job, seen, batch, faults>>

Init ==
  /\ there = Older
  /\ shown = Photos
  /\ state = [p \in Photos |-> IF p \in Older THEN "looked" ELSE "new"]
  /\ stack = [b \in Bursts |-> {}]
  /\ cover = [b \in Bursts |-> 0]
  /\ job = "idle" /\ seen = {} /\ batch = {} /\ faults = 0

Arrive(p) ==
  /\ p \notin there /\ there' = there \cup {p}
  /\ UNCHANGED <<state, shown, stack, cover, job, seen, batch, faults>>

Fresh == {p \in there \cap shown : state[p] = "new"}

Read ==
  /\ job = "idle" /\ Fresh # {}
  /\ batch' = Fresh
  /\ seen' = {p \in there \cap shown : state[p] # "apart"}
  /\ state' = [p \in Photos |->
       IF MarkFirst /\ p \in Fresh THEN "looked" ELSE state[p]]
  /\ job' = "read"
  /\ UNCHANGED <<there, shown, stack, cover, faults>>

Frames(b) ==
  {p \in b \cap seen : Recheck => (p \in shown /\ state[p] # "apart")}

Joined(b) ==
  /\ Cardinality(Frames(b)) >= 2
  /\ NeedsNew => Frames(b) \cap batch # {}

Join ==
  /\ job = "read" /\ job' = "joined"
  /\ stack' = [b \in Bursts |->
       IF Joined(b) THEN stack[b] \cup Frames(b) ELSE stack[b]]
  /\ \E pick \in [Bursts -> Photos] :
       /\ \A b \in Bursts : Joined(b) => pick[b] \in Frames(b)
       /\ cover' = [b \in Bursts |->
            IF ~Joined(b) THEN cover[b]
            ELSE IF cover[b] # 0 /\ (KeepCover = "always" \/ cover[b] \in shown)
              THEN cover[b] ELSE pick[b]]
  /\ UNCHANGED <<there, state, shown, seen, batch, faults>>

Idle == job' = "idle" /\ seen' = {} /\ batch' = {}

Mark ==
  /\ job = "joined" /\ Idle
  /\ state' = [p \in Photos |->
       IF p \in batch /\ state[p] = "new" THEN "looked" ELSE state[p]]
  /\ UNCHANGED <<there, shown, stack, cover, faults>>

Fault == faults < 2 /\ faults' = faults + 1

Crash ==
  /\ job # "idle" /\ Idle /\ Fault
  /\ UNCHANGED <<there, state, shown, stack, cover>>

Unstack(b) ==
  /\ stack[b] # {} /\ Fault
  /\ state' = [p \in Photos |-> IF p \in stack[b] THEN "apart" ELSE state[p]]
  /\ stack' = [stack EXCEPT ![b] = {}]
  /\ cover' = [cover EXCEPT ![b] = 0]
  /\ UNCHANGED <<there, shown, job, seen, batch>>

Hide(p) ==
  /\ p \in there \cap shown /\ Fault
  /\ shown' = shown \ {p}
  /\ UNCHANGED <<there, state, stack, cover, job, seen, batch>>

Next ==
  \/ \E p \in Photos : Arrive(p) \/ Hide(p)
  \/ \E b \in Bursts : Unstack(b)
  \/ Read \/ Join \/ Mark \/ Crash

Spec ==
  /\ Init /\ [][Next]_vars
  /\ \A p \in Photos : WF_vars(Arrive(p))
  /\ WF_vars(Read) /\ WF_vars(Join) /\ WF_vars(Mark)

(* What the user took apart is not stacked again.                          *)
ApartStaysApart == \A b \in Bursts : \A p \in stack[b] : state[p] # "apart"

(* Older photos are stacked only together with a new one.                  *)
OldAlone == \A b \in Bursts : stack[b] # {} => ~(stack[b] \subseteq Older)

(* A stack the run touched has a cover that is shown.                      *)
CoverShown ==
  [][job = "read" /\ job' = "joined" =>
       \A b \in Bursts : Joined(b) => cover'[b] \in shown]_vars

Loose(b) == {p \in b \cap shown : state[p] # "apart"}

(* A burst with a new photo ends in one stack.                             *)
BurstIsStacked ==
  <>[](\A b \in Bursts :
         \/ Cardinality(Loose(b)) < 2
         \/ Loose(b) \subseteq stack[b]
         \/ b \subseteq Older)
=============================================================================
