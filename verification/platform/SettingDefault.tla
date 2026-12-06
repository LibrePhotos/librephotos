--------------------------- MODULE SettingDefault ---------------------------
(* The first save of a site setting whose row does not exist yet, while      *)
(* other processes read it (a new install, or a setting a release added).    *)
(*  Look  : config.X: constance's DatabaseBackend.get finds no row.          *)
(*  Fill  : the default is written. Keeps = TRUE: SiteSettingsBackend.get    *)
(*          (apps/backend/api/runtime/site_settings_backend.py), an INSERT   *)
(*          that does nothing when the row is there (ON CONFLICT DO NOTHING, *)
(*          INSERT OR IGNORE), then the value is read again. FALSE, the code *)
(*          before 1.8.0: constance's Config writes it with set(), which     *)
(*          updates a row it finds.                                          *)
(*  Save  : an admin saves a value (POST /api/sitesettings/).                *)
EXTENDS Naturals
CONSTANTS Readers, MaxSaves, Keeps
VARIABLES row, saves, pc, answer
vars == <<row, saves, pc, answer>>
None == 99
Default == 0
TypeOK == /\ row \in 0..MaxSaves \cup {None} /\ saves \in 0..MaxSaves
          /\ pc \in [Readers -> {"look", "fill", "done"}]
          /\ answer \in [Readers -> 0..MaxSaves \cup {None}]
Init == /\ row = None /\ saves = 0 /\ pc = [r \in Readers |-> "look"]
        /\ answer = [r \in Readers |-> None]
Look(r) == /\ pc[r] = "look"
           /\ pc' = [pc EXCEPT ![r] = IF row = None THEN "fill" ELSE "done"]
           /\ answer' = [answer EXCEPT ![r] = row]
           /\ UNCHANGED <<row, saves>>
Fill(r) == /\ pc[r] = "fill" /\ pc' = [pc EXCEPT ![r] = "done"]
           /\ row' = IF Keeps /\ row # None THEN row ELSE Default
           /\ answer' = [answer EXCEPT ![r] = row']
           /\ UNCHANGED saves
Save == /\ saves < MaxSaves /\ saves' = saves + 1 /\ row' = saves + 1
        /\ UNCHANGED <<pc, answer>>
Next == Save \/ \E r \in Readers : Look(r) \/ Fill(r)
Spec == Init /\ [][Next]_vars /\ \A r \in Readers : WF_vars(Look(r) \/ Fill(r))
(* What an admin saved stays until the next save.                            *)
SavedStays == saves > 0 => row = saves
(* Every read answers.                                                       *)
ReadsAnswer == <>(\A r \in Readers : answer[r] # None)
=============================================================================
