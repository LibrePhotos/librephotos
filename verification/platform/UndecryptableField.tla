-------------------------- MODULE UndecryptableField --------------------------
(* A stored secret (User.nextcloud_app_password, EmailConfig.secret) that    *)
(* SECRET_KEY no longer decrypts. apps/backend/api/models/encrypted_fields.py *)
(*  ChangeKey : LibrePhotos restarts with another SECRET_KEY (a lost          *)
(*              secret.key, a new SECRET_KEY variable), or the old one again. *)
(*  Load      : a request or task loads the row (sign-in loads the user):     *)
(*              EncryptedCharField.from_db_value -> _from_database.           *)
(*  Save      : it saves the row without assigning the field (a full save):   *)
(*              get_db_prep_value -> _to_database.                            *)
(*  Drop      : it ends without saving.                                       *)
(*  Assign    : someone enters a new value and saves it.                      *)
(* Switches, the code being RaisesOnRead = FALSE, KeepsStored = TRUE.         *)
EXTENDS Naturals
CONSTANTS Keys, RaisesOnRead, KeepsStored, MaxChanges
VARIABLES secret, stored, loaded, failed, assigned, changes
vars == <<secret, stored, loaded, failed, assigned, changes>>

Vals == {"orig", "empty", "new"}
Kinds == {"none", "plain", "opaque"}
Nothing == [kind |-> "none", val |-> "empty", key |-> CHOOSE k \in Keys : TRUE]

TypeOK ==
  /\ secret \in Keys
  /\ stored \in [val : Vals, key : Keys]
  /\ loaded \in [kind : Kinds, val : Vals, key : Keys]
  /\ failed \in BOOLEAN /\ assigned \in BOOLEAN /\ changes \in 0..MaxChanges

Init ==
  /\ secret \in Keys
  /\ stored = [val |-> "orig", key |-> secret]
  /\ loaded = Nothing /\ failed = FALSE /\ assigned = FALSE /\ changes = 0

ChangeKey(k) ==
  /\ changes < MaxChanges /\ k # secret /\ loaded.kind = "none"
  /\ secret' = k /\ changes' = changes + 1
  /\ UNCHANGED <<stored, loaded, failed, assigned>>

Load ==
  /\ loaded.kind = "none"
  /\ IF stored.key = secret
       THEN /\ loaded' = [kind |-> "plain", val |-> stored.val, key |-> secret]
            /\ UNCHANGED failed
       ELSE IF RaisesOnRead
              THEN /\ failed' = TRUE /\ UNCHANGED loaded
              ELSE /\ loaded' = [kind |-> "opaque", val |-> stored.val,
                                 key |-> stored.key]
                   /\ UNCHANGED failed
  /\ UNCHANGED <<secret, stored, assigned, changes>>

Save ==
  /\ loaded.kind # "none"
  /\ stored' = CASE loaded.kind = "plain" -> [val |-> loaded.val, key |-> secret]
                 [] KeepsStored -> [val |-> loaded.val, key |-> loaded.key]
                 [] OTHER -> [val |-> "empty", key |-> secret]
  /\ loaded' = Nothing
  /\ UNCHANGED <<secret, failed, assigned, changes>>

Drop ==
  /\ loaded.kind # "none" /\ loaded' = Nothing
  /\ UNCHANGED <<secret, stored, failed, assigned, changes>>

Assign ==
  /\ loaded.kind = "none"
  /\ stored' = [val |-> "new", key |-> secret] /\ assigned' = TRUE
  /\ UNCHANGED <<secret, loaded, failed, changes>>

Next == \/ \E k \in Keys : ChangeKey(k)
        \/ Load \/ Save \/ Drop \/ Assign

Spec == Init /\ [][Next]_vars

(* Loading a row never fails, so sign-in and lists keep working.           *)
LoadsNeverFail == ~failed
(* Until someone enters a new value the stored secret is the one saved,    *)
(* so starting with the key it was saved with brings it back.              *)
NoSilentLoss == ~assigned => stored.val = "orig"
=============================================================================
