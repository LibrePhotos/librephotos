--------------------------- MODULE ServerHashFill ---------------------------
(* One fingerprinted file and the server hash (md5 || user id) the upload   *)
(* queue dedupes by, while the user signs in, switches account or signs out. *)
(* Code (apps/desktop/src/library/indexer.ts):                               *)
(*  Hash      fingerprintPass stores the MD5 without a user, then           *)
(*            backUpHashed(paths)                                            *)
(*  Account   setLibraryAccount: switchFolderAccount, hashUser = id, then   *)
(*            backUpHashed() for every row                                   *)
(*  FillRead  backUpHashed reads hashUser                                    *)
(*  FillWrite fillServerHashes: hash = md5 || user                          *)
(* Lane = TRUE is inAccountLane: account changes and fills run one at a     *)
(* time, in order.                                                           *)
EXTENDS Naturals
CONSTANTS Users, Slots, MaxSwitches, Lane

None == 0
VARIABLES user, md5, hash, want, fillPc, fillUser, switches
vars == <<user, md5, hash, want, fillPc, fillUser, switches>>

TypeOK == /\ user \in Users \cup {None} /\ md5 \in BOOLEAN /\ hash \in Users \cup {None}
          /\ want \in BOOLEAN /\ fillPc \in [Slots -> {"idle", "read"}]
          /\ fillUser \in [Slots -> Users \cup {None}] /\ switches \in 0..MaxSwitches

Init == /\ user = None /\ md5 = FALSE /\ hash = None /\ want = FALSE
        /\ fillPc = [s \in Slots |-> "idle"] /\ fillUser = [s \in Slots |-> None]
        /\ switches = 0

Idle == \A s \in Slots : fillPc[s] = "idle"

Hash == /\ ~md5 /\ md5' = TRUE /\ want' = TRUE
        /\ UNCHANGED <<user, hash, fillPc, fillUser, switches>>

Account(u) == /\ switches < MaxSwitches /\ u # user /\ (~Lane \/ Idle)
              /\ user' = u /\ switches' = switches + 1 /\ want' = (u # None \/ want)
              /\ UNCHANGED <<md5, hash, fillPc, fillUser>>

FillRead(s) == /\ want /\ fillPc[s] = "idle" /\ (~Lane \/ Idle)
               /\ want' = FALSE /\ fillPc' = [fillPc EXCEPT ![s] = "read"]
               /\ fillUser' = [fillUser EXCEPT ![s] = user]
               /\ UNCHANGED <<user, md5, hash, switches>>

FillWrite(s) == /\ fillPc[s] = "read" /\ fillPc' = [fillPc EXCEPT ![s] = "idle"]
                /\ hash' = IF fillUser[s] # None /\ md5 THEN fillUser[s] ELSE hash
                /\ UNCHANGED <<user, md5, want, fillUser, switches>>

Next == Hash \/ (\E u \in Users \cup {None} : Account(u)) \/ (\E s \in Slots : FillRead(s) \/ FillWrite(s))
Spec == Init /\ [][Next]_vars

Quiet == ~want /\ Idle
HashIsTheUsers == (Quiet /\ md5 /\ user # None) => hash = user
=============================================================================
