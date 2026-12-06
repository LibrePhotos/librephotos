------------------------- MODULE EncryptedFieldFormat -------------------------
(* The stored SMTP password and Nextcloud app passwords across releases.     *)
(* apps/backend/api/models/encrypted_fields.py and                          *)
(* apps/backend/api/migrations/0277_encrypted_fields_fernet.py.              *)
(*  Upgrade  : the next release of Path (Route) starts next to the running one       *)
(*             (Coolify, Kubernetes); 1.8.0 runs migration 0277 first        *)
(*             (deploy/docker/backend/entrypoint.sh), which turns every      *)
(*             django-cryptography value into a Fernet token under           *)
(*             SECRET_KEY, decrypting with SECRET_KEY and then               *)
(*             SECRET_KEY_FALLBACKS, and stops on a value it cannot read.    *)
(*  Stop     : one of two running releases ends.                             *)
(*  Write    : a running release saves a value: 1.8.0 a Fernet token         *)
(*             (encrypt_text), 1.7.0 and older django-cryptography's format. *)
(*  Rotate   : the admin sets a new SECRET_KEY and moves the old one to      *)
(*             SECRET_KEY_FALLBACKS.                                         *)
(*  StepBack : 1.7.0 starts next to 1.8.0 again, without a reverse migration *)
(*             (it reads Fernet).                                            *)
(*  Reverse  : with LibrePhotos stopped, migrate api 0276 writes every       *)
(*             value in django-cryptography's format again                   *)
(*             (restore_legacy_format), then 1.6.0 starts.                   *)
(* Switches, TRUE being the code: ReadsLegacy (1.8.0 still reads             *)
(* django-cryptography's format), MigrateFallbacks (0277 also tries          *)
(* SECRET_KEY_FALLBACKS), ReverseConverts (the reverse migration rewrites    *)
(* every Fernet token).                                                      *)
EXTENDS Naturals, Sequences, FiniteSets
CONSTANTS R, Route, ReadsLegacy, MigrateFallbacks, ReverseConverts,
          MaxWrites, MaxRotations
VARIABLES running, at, migrated, rows, stuck, writes, rotations, back
vars == <<running, at, migrated, rows, stuck, writes, rotations, back>>

Versions == {16, 17, 18}
Path == CASE Route = "from17" -> <<17, 18>>
          [] Route = "from16" -> <<16, 17, 18>>
          [] Route = "skip17" -> <<16, 18>>
Row == [fmt : {"legacy", "fernet"}, key : {"current", "fallback"}]

TypeOK ==
  /\ running \subseteq Versions /\ at \in 1..Len(Path)
  /\ migrated \in BOOLEAN /\ rows \in [R -> Row] /\ stuck \in BOOLEAN
  /\ writes \in 0..MaxWrites /\ rotations \in 0..MaxRotations
  /\ back \in BOOLEAN

Init ==
  /\ running = {Path[1]} /\ at = 1 /\ migrated = FALSE
  /\ rows = [r \in R |-> [fmt |-> "legacy", key |-> "current"]]
  /\ stuck = FALSE /\ writes = 0 /\ rotations = 0 /\ back = FALSE

Converted(row) ==
  IF row.fmt = "legacy" THEN [fmt |-> "fernet", key |-> "current"] ELSE row

MigrationReads == \A r \in R :
  rows[r].fmt = "legacy" /\ rows[r].key = "fallback" => MigrateFallbacks

Upgrade ==
  /\ ~stuck /\ at < Len(Path) /\ running = {Path[at]}
  /\ IF Path[at + 1] = 18 /\ ~migrated
       THEN IF MigrationReads
              THEN /\ rows' = [r \in R |-> Converted(rows[r])]
                   /\ migrated' = TRUE
                   /\ running' = running \cup {18} /\ at' = at + 1
                   /\ UNCHANGED stuck
              ELSE /\ stuck' = TRUE
                   /\ UNCHANGED <<rows, migrated, running, at>>
       ELSE /\ running' = running \cup {Path[at + 1]} /\ at' = at + 1
            /\ UNCHANGED <<rows, migrated, stuck>>
  /\ UNCHANGED <<writes, rotations, back>>

Stop(v) ==
  /\ v \in running /\ Cardinality(running) = 2
  /\ running' = running \ {v}
  /\ UNCHANGED <<at, migrated, rows, stuck, writes, rotations, back>>

Write(v, r) ==
  /\ v \in running /\ writes < MaxWrites /\ writes' = writes + 1
  /\ rows' = [rows EXCEPT ![r] =
       [fmt |-> IF v = 18 THEN "fernet" ELSE "legacy", key |-> "current"]]
  /\ UNCHANGED <<running, at, migrated, stuck, rotations, back>>

Rotate ==
  /\ rotations < MaxRotations /\ Cardinality(running) = 1
  /\ running \cap {16} = {}
  /\ rotations' = rotations + 1
  /\ rows' = [r \in R |-> [rows[r] EXCEPT !.key = "fallback"]]
  /\ UNCHANGED <<running, at, migrated, stuck, writes, back>>

StepBack ==
  /\ ~back /\ running = {18} /\ back' = TRUE
  /\ running' = {17, 18}
  /\ UNCHANGED <<at, migrated, rows, stuck, writes, rotations>>

Reverse ==
  /\ ~back /\ running = {18} /\ back' = TRUE
  /\ rows' = [r \in R |->
       IF ReverseConverts THEN [rows[r] EXCEPT !.fmt = "legacy"] ELSE rows[r]]
  /\ migrated' = FALSE /\ running' = {16}
  /\ UNCHANGED <<at, stuck, writes, rotations>>

Next ==
  \/ Upgrade \/ Rotate \/ StepBack \/ Reverse
  \/ \E v \in Versions : Stop(v) \/ \E r \in R : Write(v, r)

Spec == Init /\ [][Next]_vars

CanRead(v, row) ==
  IF row.fmt = "legacy" THEN v < 18 \/ ReadsLegacy ELSE v >= 17

(* Every running release reads every stored value.                          *)
NoUnreadable == \A v \in running : \A r \in R : CanRead(v, rows[r])
(* The migration never stops on a value a configured key decrypts.         *)
NeverStuck == ~stuck
=============================================================================
