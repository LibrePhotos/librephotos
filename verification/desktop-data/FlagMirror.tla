------------------------------ MODULE FlagMirror ------------------------------
(* Hide on this computer mirrored to the LibrePhotos server through the    *)
(* edit outbox. Promise: once nothing is left to do and the account is    *)
(* signed in, a photo the server has is hidden there exactly when it is   *)
(* hidden on this computer (Agree). Archive works the same.               *)
(* Code (apps/desktop/src/edits/localFlags.ts, edits/serverSync.ts,       *)
(* server/backup.ts, library/indexer.ts, packages/local-db                *)
(* src/queries/local-flags.ts):                                            *)
(*  Toggle   setLocalHidden: the flag and flag_sync's bit in one UPDATE,  *)
(*           then syncLocalFlags                                           *)
(*  Read     syncLocalFlags -> flagsToSync: signed out, nothing; without  *)
(*           an MD5 (not hashed yet), the row stays marked                 *)
(*  Enqueue  queueServerEdit, then flagsQueued: with CondClear the bit is *)
(*           cleared only while the flag still has the value read          *)
(*  SignIn   onSessionChange -> syncLocalFlags (SignInSync)               *)
(*  Hash     setFileHashes in the indexer -> syncLocalFlags (HashSync)    *)
(*  Upload, Mark   runUpload or runCheck: the server has the photo, not   *)
(*           hidden; with MarkOnUpload markSetFlagsForSync marks the set   *)
(*           flags and syncLocalFlags runs                                 *)
(*  Send     drain -> sendEdit: hidden on the server when it has the      *)
(*           photo, else completed as not on the server                    *)
(* One outbox entry per photo and field: a newer enqueue replaces a        *)
(* waiting one (EditOutbox checks the accounts and the claim).            *)
EXTENDS Naturals

CONSTANTS CondClear, SignInSync, HashSync, MarkOnUpload, MaxToggles, MaxSwitches

None == "none"
Val(b) == IF b THEN "on" ELSE "off"

VARIABLES local, dirty, kick, signedIn, hashed, onServer, server, outbox,
          bpc, fpc, fval, toggles, switches
vars == <<local, dirty, kick, signedIn, hashed, onServer, server, outbox,
          bpc, fpc, fval, toggles, switches>>

TypeOK == /\ local \in BOOLEAN
          /\ dirty \in BOOLEAN
          /\ kick \in BOOLEAN
          /\ signedIn \in BOOLEAN
          /\ hashed \in BOOLEAN
          /\ onServer \in BOOLEAN
          /\ server \in BOOLEAN
          /\ outbox \in {None, "on", "off"}
          /\ bpc \in {"off", "waiting", "marking", "done"}
          /\ fpc \in {"idle", "enq"}
          /\ fval \in BOOLEAN
          /\ toggles \in 0..MaxToggles
          /\ switches \in 0..MaxSwitches

Init == /\ local = FALSE
        /\ dirty = FALSE
        /\ kick = FALSE
        /\ signedIn \in BOOLEAN
        /\ hashed = FALSE
        /\ onServer \in BOOLEAN
        /\ server = FALSE
        /\ outbox = None
        /\ bpc = IF onServer THEN "off" ELSE "waiting"
        /\ fpc = "idle"
        /\ fval = FALSE
        /\ toggles = 0
        /\ switches = 0

Toggle == /\ toggles < MaxToggles
          /\ local' = ~local
          /\ dirty' = TRUE
          /\ kick' = TRUE
          /\ toggles' = toggles + 1
          /\ UNCHANGED <<signedIn, hashed, onServer, server, outbox, bpc, fpc, fval, switches>>

SignOut == /\ signedIn /\ switches < MaxSwitches
           /\ signedIn' = FALSE
           /\ switches' = switches + 1
           /\ UNCHANGED <<local, dirty, kick, hashed, onServer, server, outbox, bpc, fpc, fval, toggles>>

SignIn == /\ ~signedIn
          /\ signedIn' = TRUE
          /\ kick' = (kick \/ SignInSync)
          /\ UNCHANGED <<local, dirty, hashed, onServer, server, outbox, bpc, fpc, fval, toggles, switches>>

Hash == /\ ~hashed /\ signedIn
        /\ hashed' = TRUE
        /\ kick' = (kick \/ HashSync)
        /\ UNCHANGED <<local, dirty, signedIn, onServer, server, outbox, bpc, fpc, fval, toggles, switches>>

Read == /\ fpc = "idle" /\ kick
        /\ kick' = FALSE
        /\ IF signedIn /\ hashed /\ dirty
             THEN /\ fpc' = "enq"
                  /\ fval' = local
             ELSE UNCHANGED <<fpc, fval>>
        /\ UNCHANGED <<local, dirty, signedIn, hashed, onServer, server, outbox, bpc, toggles, switches>>

Enqueue == /\ fpc = "enq"
           /\ outbox' = Val(fval)
           /\ dirty' = IF CondClear THEN (dirty /\ local # fval) ELSE FALSE
           /\ fpc' = "idle"
           /\ UNCHANGED <<local, kick, signedIn, hashed, onServer, server, bpc, fval, toggles, switches>>

Upload == /\ bpc = "waiting" /\ signedIn /\ hashed
          /\ onServer' = TRUE
          /\ server' = FALSE
          /\ bpc' = "marking"
          /\ UNCHANGED <<local, dirty, kick, signedIn, hashed, outbox, fpc, fval, toggles, switches>>

Mark == /\ bpc = "marking"
        /\ dirty' = (dirty \/ (MarkOnUpload /\ local))
        /\ kick' = (kick \/ MarkOnUpload)
        /\ bpc' = "done"
        /\ UNCHANGED <<local, signedIn, hashed, onServer, server, outbox, fpc, fval, toggles, switches>>

Send == /\ signedIn /\ outbox # None
        /\ server' = IF onServer THEN outbox = "on" ELSE server
        /\ outbox' = None
        /\ UNCHANGED <<local, dirty, kick, signedIn, hashed, onServer, bpc, fpc, fval, toggles, switches>>

Next == Toggle \/ SignOut \/ SignIn \/ Hash \/ Read \/ Enqueue \/ Upload \/ Mark \/ Send

Spec == Init /\ [][Next]_vars

Quiet == signedIn /\ hashed /\ ~kick /\ fpc = "idle" /\ outbox = None /\ bpc \in {"off", "done"}
Agree == (Quiet /\ onServer) => server = local
=============================================================================
