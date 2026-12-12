----------------------------- MODULE StaleRead -----------------------------
(* One photo row against its file, while the metadata pass (or the           *)
(* fingerprint pass)                                                          *)
(* reads the file and an external app keeps changing it.                      *)
(* Code (apps/desktop/src/library/indexer.ts, packages/local-db library.ts):  *)
(*  Claim  metadataPass: pendingMetadata (meta_state = 'pending')   :110      *)
(*         fingerprintPass: pendingFingerprints (md5/phash NULL)            *)
(*  Read   readMetadata(paths) / fingerprintFile(path), Tauri IPC            *)
(*  Apply  applyFileMetadata: UPDATE ... SET meta_state = 'done' WHERE uri =  *)
(*         setFingerprints:   UPDATE ... SET md5, phash = ...     WHERE uri = *)
(*         (library.ts:316-321, :348-349): no check that the row still is the *)
(*         version that was claimed                                           *)
(*  Upsert applyChanges -> upsertWalkedFiles: size/mtime changed -> pending,  *)
(*         hash NULL (library.ts:147-160)                                     *)
(* Guard = TRUE is the fix: Apply only WHERE size_bytes/modified_at are still *)
(* the claimed ones; otherwise the row stays pending for the next pass.       *)
EXTENDS Naturals
CONSTANTS MaxVer, Guard

VARIABLES ver, evt, dbVer, pending, stored, pc, claimed, readv
vars == <<ver, evt, dbVer, pending, stored, pc, claimed, readv>>

TypeOK == /\ ver \in 0..MaxVer /\ evt \in BOOLEAN /\ dbVer \in 0..MaxVer
          /\ pending \in BOOLEAN /\ stored \in 0..MaxVer
          /\ pc \in {"idle", "claimed", "read"} /\ claimed \in 0..MaxVer /\ readv \in 0..MaxVer

Init == /\ ver = 0 /\ evt = FALSE /\ dbVer = 0 /\ pending = TRUE /\ stored = 0
        /\ pc = "idle" /\ claimed = 0 /\ readv = 0

(* an external app saves the file; the watcher queues a modify *)
Modify == /\ ver < MaxVer /\ ver' = ver + 1 /\ evt' = TRUE
          /\ UNCHANGED <<dbVer, pending, stored, pc, claimed, readv>>
(* fs://changed -> applyChanges -> upsertWalkedFiles (stat taken at emit) *)
Upsert == /\ evt /\ evt' = FALSE /\ dbVer' = ver /\ pending' = TRUE
          /\ UNCHANGED <<ver, stored, pc, claimed, readv>>
Claim == /\ pc = "idle" /\ pending /\ pc' = "claimed" /\ claimed' = dbVer
         /\ UNCHANGED <<ver, evt, dbVer, pending, stored, readv>>
Read == /\ pc = "claimed" /\ pc' = "read" /\ readv' = ver
        /\ UNCHANGED <<ver, evt, dbVer, pending, stored, claimed>>
Apply == /\ pc = "read" /\ pc' = "idle"
         /\ IF ~Guard \/ dbVer = claimed
            THEN pending' = FALSE /\ stored' = readv
            ELSE UNCHANGED <<pending, stored>>
         /\ UNCHANGED <<ver, evt, dbVer, claimed, readv>>

Next == Modify \/ Upsert \/ Claim \/ Read \/ Apply
Spec == Init /\ [][Next]_vars

Quiet == ~evt /\ pc = "idle" /\ ~pending
StoredIsCurrent == Quiet => stored = ver
=============================================================================
