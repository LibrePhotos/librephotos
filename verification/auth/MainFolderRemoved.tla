---- MODULE MainFolderRemoved ----
EXTENDS Naturals

CONSTANTS CheckFolders, ReadAgain

R == {"remove", "add"}

VARIABLES main, further, pc, sawMain, lock
vars == <<main, further, pc, sawMain, lock>>

Init ==
  /\ main = "photos"
  /\ further = {}
  /\ pc = [r \in R |-> "idle"]
  /\ sawMain = "none"
  /\ lock = "free"

Load(r) ==
  /\ pc[r] = "idle"
  /\ pc' = [pc EXCEPT ![r] = "loaded"]
  /\ sawMain' = IF r = "add" THEN main ELSE sawMain
  /\ UNCHANGED <<main, further, lock>>

Lock(r) ==
  /\ pc[r] = "loaded"
  /\ lock = "free"
  /\ lock' = r
  /\ pc' = [pc EXCEPT ![r] = "locked"]
  /\ sawMain' = IF r = "add" /\ ReadAgain THEN main ELSE sawMain
  /\ UNCHANGED <<main, further>>

Remove ==
  /\ pc["remove"] = "locked"
  /\ main' = IF CheckFolders /\ further # {} THEN main ELSE "none"
  /\ pc' = [pc EXCEPT !["remove"] = IF CheckFolders /\ further # {} THEN "refused" ELSE "done"]
  /\ lock' = "free"
  /\ UNCHANGED <<further, sawMain>>

Add ==
  /\ pc["add"] = "locked"
  /\ further' = IF sawMain = "none" THEN further ELSE further \cup {"disk"}
  /\ pc' = [pc EXCEPT !["add"] = IF sawMain = "none" THEN "refused" ELSE "done"]
  /\ lock' = "free"
  /\ UNCHANGED <<main, sawMain>>

Kill(r) ==
  /\ pc[r] \in {"loaded", "locked"}
  /\ pc' = [pc EXCEPT ![r] = "killed"]
  /\ lock' = IF lock = r THEN "free" ELSE lock
  /\ UNCHANGED <<main, further, sawMain>>

Next == Remove \/ Add \/ \E r \in R : Load(r) \/ Lock(r) \/ Kill(r)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ main \in {"photos", "none"}
  /\ further \subseteq {"disk"}
  /\ pc \in [R -> {"idle", "loaded", "locked", "done", "refused", "killed"}]

NoFolderWithoutMain == further # {} => main # "none"

RemovedWhenToldSo == pc["remove"] = "done" => main = "none"

RefusedOnlyForAFolder == pc["remove"] = "refused" => further # {}
====
