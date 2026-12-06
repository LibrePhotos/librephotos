---------------------------- MODULE StorageMigration ----------------------------
(***************************************************************************)
(* The move of a value from its legacy localStorage key to the versioned   *)
(* one (apps/frontend/src/util/storage.ts:54-68 readRaw), in two tabs of   *)
(* the new build. readRaw finds nothing under the new key and the value    *)
(* under the legacy one, writes it to the new key and removes the legacy   *)
(* key. writeStored (storage.ts:89-98) writes a new value and removes the  *)
(* legacy key.                                                             *)
(*                                                                         *)
(* A tab reads localStorage from its own copy of the storage area; a write *)
(* of another tab reaches that copy later (Chromium keeps one cached area  *)
(* per renderer and sends changes between processes asynchronously; the   *)
(* spec has no cross-tab lock). The storage backend applies writes in the  *)
(* order they arrive. SharedView = TRUE is a browser where every tab sees  *)
(* every write at once.                                                    *)
(*                                                                         *)
(* ReadOnlyMigration: the code since 1.8.0 -- readRaw only falls back to the legacy     *)
(* value; the first writeStored moves it.                                  *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Tabs, SharedView, ReadOnlyMigration

VARIABLES newK, legK, viewNew, viewLeg, shown, wrote, lost

vars == <<newK, legK, viewNew, viewLeg, shown, wrote, lost>>

Values == {"none", "legacy", "edit"}

TypeOK ==
  /\ newK \in Values /\ legK \in {"none", "legacy"}
  /\ viewNew \in [Tabs -> Values] /\ viewLeg \in [Tabs -> {"none", "legacy"}]
  /\ shown \in [Tabs -> Values]
  /\ wrote \in [Tabs -> BOOLEAN]
  /\ lost \in BOOLEAN

Init ==
  /\ newK = "none" /\ legK = "legacy"
  /\ viewNew = [t \in Tabs |-> "none"] /\ viewLeg = [t \in Tabs |-> "legacy"]
  /\ shown = [t \in Tabs |-> "none"]
  /\ wrote = [t \in Tabs |-> FALSE]
  /\ lost = FALSE

(* A write by tab t: its own copy and the backend now, the other copies   *)
(* later (or at once with SharedView).                                    *)
Write(t, n, l) ==
  /\ newK' = n /\ legK' = l
  /\ viewNew' = [u \in Tabs |-> IF u = t \/ SharedView THEN n ELSE viewNew[u]]
  /\ viewLeg' = [u \in Tabs |-> IF u = t \/ SharedView THEN l ELSE viewLeg[u]]

(* useStoredState mounts: readStored -> readRaw on the tab's copy. *)
ReadRaw(t) ==
  /\ shown[t] = "none" /\ ~wrote[t]
  /\ IF viewNew[t] # "none"
     THEN /\ shown' = [shown EXCEPT ![t] = viewNew[t]]
          /\ UNCHANGED <<newK, legK, viewNew, viewLeg, lost>>
     ELSE IF viewLeg[t] = "none"
     THEN UNCHANGED <<newK, legK, viewNew, viewLeg, shown, lost>>
     ELSE /\ shown' = [shown EXCEPT ![t] = "legacy"]
          /\ IF ReadOnlyMigration
             THEN UNCHANGED <<newK, legK, viewNew, viewLeg, lost>>
             ELSE /\ Write(t, "legacy", "none")
                  /\ lost' = (lost \/ newK = "edit")
  /\ UNCHANGED wrote

(* The user changes the value: writeStored. *)
WriteStored(t) ==
  /\ shown[t] # "none" /\ ~wrote[t]
  /\ Write(t, "edit", "none")
  /\ wrote' = [wrote EXCEPT ![t] = TRUE]
  /\ shown' = [shown EXCEPT ![t] = "edit"]
  /\ UNCHANGED lost

(* Another tab's writes reach tab t's copy. *)
Propagate(t) ==
  /\ <<viewNew[t], viewLeg[t]>> # <<newK, legK>>
  /\ viewNew' = [viewNew EXCEPT ![t] = newK] /\ viewLeg' = [viewLeg EXCEPT ![t] = legK]
  /\ UNCHANGED <<newK, legK, shown, wrote, lost>>

Next == \E t \in Tabs : ReadRaw(t) \/ WriteStored(t) \/ Propagate(t)

Spec == Init /\ [][Next]_vars

(* The move never overwrites a value the user saved since. *)
MigrationNeverOverwritesAnEdit == ~lost

(* The legacy value is never lost before the user replaced it. *)
LegacyValueKept == (\A t \in Tabs : ~wrote[t]) => (newK = "legacy" \/ legK = "legacy")
=============================================================================
