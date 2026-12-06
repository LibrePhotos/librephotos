---------------------------- MODULE SwitchCache -----------------------------
(* One process's copy of the feature switches (the site settings read by     *)
(* feature_enabled), used by several request threads.                        *)
(* apps/backend/api/runtime/features.py _SiteSwitches                        *)
(*  Read   : fresh() found nothing to answer from; _read_site_switches reads *)
(*           the rows and fresh() returned the number of changes so far.     *)
(*  Keep   : keep(): stores the values, with Counted only when no change was *)
(*           saved since Read.                                               *)
(*  Save   : this process saves a switch (POST /api/sitesettings/): constance *)
(*           commits the row and then sends config_updated.                  *)
(*  Drop   : forget_site_switches -> drop(): empties the copy and counts the *)
(*           change.                                                         *)
(*  Elsewhere : another process saves; its signal does not reach this one,   *)
(*           which is why a copy is only kept for CACHE_SECONDS (Expire).    *)
(* Counted = FALSE is the code before 1.8.0.                                 *)
EXTENDS Naturals
CONSTANTS Readers, MaxSaves, MaxElsewhere, Counted
VARIABLES db, copy, changes, pc, value, seen, pending, elsewhere
vars == <<db, copy, changes, pc, value, seen, pending, elsewhere>>
Nothing == 99

TypeOK == /\ db \in 0..(MaxSaves + MaxElsewhere) /\ changes \in 0..MaxSaves
          /\ copy \in (0..(MaxSaves + MaxElsewhere)) \cup {Nothing}
          /\ pc \in [Readers -> {"idle", "keep"}]
          /\ value \in [Readers -> 0..(MaxSaves + MaxElsewhere)]
          /\ seen \in [Readers -> 0..MaxSaves] /\ pending \in BOOLEAN
          /\ elsewhere \in 0..MaxElsewhere

Init == /\ db = 0 /\ copy = Nothing /\ changes = 0
        /\ pc = [r \in Readers |-> "idle"] /\ value = [r \in Readers |-> 0]
        /\ seen = [r \in Readers |-> 0] /\ pending = FALSE /\ elsewhere = 0

(* db counts the saves, so the newest value is the highest number.           *)
Read(r) == /\ pc[r] = "idle" /\ copy = Nothing
           /\ pc' = [pc EXCEPT ![r] = "keep"]
           /\ value' = [value EXCEPT ![r] = db]
           /\ seen' = [seen EXCEPT ![r] = changes]
           /\ UNCHANGED <<db, copy, changes, pending, elsewhere>>
Keep(r) == /\ pc[r] = "keep" /\ pc' = [pc EXCEPT ![r] = "idle"]
           /\ copy' = IF Counted /\ seen[r] # changes THEN copy ELSE value[r]
           /\ UNCHANGED <<db, changes, value, seen, pending, elsewhere>>
Save == /\ ~pending /\ changes < MaxSaves /\ db' = db + 1 /\ pending' = TRUE
        /\ UNCHANGED <<copy, changes, pc, value, seen, elsewhere>>
Drop == /\ pending /\ pending' = FALSE /\ copy' = Nothing
        /\ changes' = changes + 1
        /\ UNCHANGED <<db, pc, value, seen, elsewhere>>
Elsewhere == /\ elsewhere < MaxElsewhere /\ elsewhere' = elsewhere + 1 /\ db' = db + 1
             /\ UNCHANGED <<copy, changes, pc, value, seen, pending>>
Expire == /\ copy # Nothing /\ copy' = Nothing
          /\ UNCHANGED <<db, changes, pc, value, seen, pending, elsewhere>>

Next == \/ \E r \in Readers : Read(r) \/ Keep(r)
        \/ Save \/ Drop \/ Elsewhere \/ Expire
Spec == Init /\ [][Next]_vars /\ WF_vars(Drop) /\ WF_vars(Expire)
        /\ \A r \in Readers : WF_vars(Keep(r))

(* Once a save in this process returned, its threads answer with it: only    *)
(* saves elsewhere may still be missing from the copy.                       *)
OwnSaveSeen == ~pending /\ copy # Nothing => db - copy <= elsewhere
(* A save elsewhere is seen in the end.                                      *)
NewestSeen == []<>(copy = Nothing \/ copy = db)
=============================================================================
