----------------------------- MODULE SecretKey -----------------------------
(* librephotos/secret_key.py load_or_create_secret_key in several processes *)
(* starting at once (the web server, run_workers, management commands).     *)
(*   key = _read_published_key(path); legacy = _read_key(legacy_path)        *)
(*   key: return it (removing a legacy copy holding the same key)            *)
(*   legacy: _move_legacy_key -> _publish(path, legacy), remove legacy       *)
(*   else: _publish(path, get_random_secret_key())                           *)
(* _publish writes a temporary file and os.link()s it to path: the link      *)
(* fails when path exists, then the file is read back.                       *)
(* Publish = "link" is the code; "replace" (os.replace of the temporary      *)
(* file) is the mutation.                                                    *)
EXTENDS Naturals
CONSTANTS Procs, HadLegacy, Publish
None == "none"
L == "legacy"
Keys == {None, L} \cup Procs
VARIABLES file, legacy, pc, seenKey, seenLegacy, returned
vars == <<file, legacy, pc, seenKey, seenLegacy, returned>>

TypeOK == /\ file \in Keys /\ legacy \in {None, L}
          /\ pc \in [Procs -> {"read", "legacy", "decide", "readback", "done"}]
          /\ seenKey \in [Procs -> Keys] /\ seenLegacy \in [Procs -> {None, L}]
          /\ returned \in [Procs -> Keys]

Init == /\ file = None /\ legacy = (IF HadLegacy THEN L ELSE None)
        /\ pc = [p \in Procs |-> "read"] /\ seenKey = [p \in Procs |-> None]
        /\ seenLegacy = [p \in Procs |-> None] /\ returned = [p \in Procs |-> None]

ReadPath(p) == /\ pc[p] = "read" /\ seenKey' = [seenKey EXCEPT ![p] = file]
               /\ pc' = [pc EXCEPT ![p] = "legacy"]
               /\ UNCHANGED <<file, legacy, seenLegacy, returned>>
ReadLegacy(p) == /\ pc[p] = "legacy" /\ seenLegacy' = [seenLegacy EXCEPT ![p] = legacy]
                 /\ pc' = [pc EXCEPT ![p] = "decide"]
                 /\ UNCHANGED <<file, legacy, seenKey, returned>>

(* The key to publish: the legacy one, or this process's random key p.       *)
Candidate(p) == IF seenLegacy[p] = L THEN L ELSE p
Decide(p) ==
  /\ pc[p] = "decide"
  /\ IF seenKey[p] # None
     THEN /\ returned' = [returned EXCEPT ![p] = seenKey[p]]
          /\ legacy' = (IF seenLegacy[p] = seenKey[p] THEN None ELSE legacy)
          /\ pc' = [pc EXCEPT ![p] = "done"] /\ UNCHANGED file
     ELSE /\ file' = (IF Publish = "link" /\ file # None THEN file ELSE Candidate(p))
          /\ pc' = [pc EXCEPT ![p] = "readback"] /\ UNCHANGED <<legacy, returned>>
  /\ UNCHANGED <<seenKey, seenLegacy>>

(* _read_published_key after the link; the move removes the old file only   *)
(* when path holds the legacy key.                                           *)
ReadBack(p) == /\ pc[p] = "readback" /\ returned' = [returned EXCEPT ![p] = file]
               /\ legacy' = (IF seenLegacy[p] = L /\ file = L THEN None ELSE legacy)
               /\ pc' = [pc EXCEPT ![p] = "done"]
               /\ UNCHANGED <<file, seenKey, seenLegacy>>

Next == \E p \in Procs : ReadPath(p) \/ ReadLegacy(p) \/ Decide(p) \/ ReadBack(p)
Spec == Init /\ [][Next]_vars

(* Every process signs with the key the file keeps.                          *)
OneKey == \A p \in Procs : returned[p] # None => returned[p] = file
(* An upgrade keeps the old key: nobody is logged out.                       *)
KeepsLegacy == HadLegacy => \A p \in Procs : returned[p] \in {None, L}
=============================================================================
