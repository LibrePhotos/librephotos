------------------------------ MODULE FlagMirror ------------------------------
(* Hide on this computer mirrored to the LibrePhotos server through the    *)
(* edit outbox, for a library photo that is backed up at some point.      *)
(* Promise: once nothing is left to do, the server copy is hidden exactly  *)
(* when the photo on this computer is (Agree). Archive works the same.    *)
(* Code (apps/desktop/src/edits/localFlags.ts, edits/serverSync.ts,       *)
(* server/backup.ts):                                                      *)
(*  Toggle   setHidden -> setLocalHidden, then queueFlagSync(changed)     *)
(*  UserRead, UserEnq   queueFlagSync: localFlagStates, then              *)
(*           queueServerEdit; with Serial the read and the enqueue run in  *)
(*           one queue (flagQueue) shared by every caller                  *)
(*  Upload   runUpload or runCheck: the server has the photo, not hidden   *)
(*  BackRead, BackEnq   with SyncAfterUpload, backup's syncFlags:          *)
(*           queueFlagSync(onlySet): only a set flag is queued             *)
(*  Send     drain -> sendEdit: setPhotosHidden when the server has the   *)
(*           photo, else the entry is completed as not on the server       *)
(* The outbox keeps one entry per photo and field: a newer enqueue         *)
(* replaces a waiting one (EditOutbox checks the accounts and the claim). *)
EXTENDS Naturals

CONSTANTS Serial, SyncAfterUpload, MaxToggles

None == "none"
Val(b) == IF b THEN "on" ELSE "off"

VARIABLES local, server, onServer, outbox, upc, uval, bpc, bval, lock, toggles
vars == <<local, server, onServer, outbox, upc, uval, bpc, bval, lock, toggles>>

TypeOK == /\ local \in BOOLEAN
          /\ server \in BOOLEAN
          /\ onServer \in BOOLEAN
          /\ outbox \in {None, "on", "off"}
          /\ upc \in {"idle", "read", "enq"}
          /\ uval \in BOOLEAN
          /\ bpc \in {"waiting", "read", "enq", "done"}
          /\ bval \in BOOLEAN
          /\ lock \in {None, "user", "backup"}
          /\ toggles \in 0..MaxToggles

Init == /\ local = FALSE
        /\ server = FALSE
        /\ onServer = FALSE
        /\ outbox = None
        /\ upc = "idle"
        /\ uval = FALSE
        /\ bpc = "waiting"
        /\ bval = FALSE
        /\ lock = None
        /\ toggles = 0

Free == Serial => lock = None
Take(who) == lock' = IF Serial THEN who ELSE None

Toggle == /\ upc = "idle" /\ toggles < MaxToggles
          /\ local' = ~local
          /\ toggles' = toggles + 1
          /\ upc' = "read"
          /\ UNCHANGED <<server, onServer, outbox, uval, bpc, bval, lock>>

UserRead == /\ upc = "read" /\ Free
            /\ uval' = local
            /\ upc' = "enq"
            /\ Take("user")
            /\ UNCHANGED <<local, server, onServer, outbox, bpc, bval, toggles>>

UserEnq == /\ upc = "enq"
           /\ outbox' = Val(uval)
           /\ upc' = "idle"
           /\ lock' = None
           /\ UNCHANGED <<local, server, onServer, uval, bpc, bval, toggles>>

Upload == /\ bpc = "waiting"
          /\ onServer' = TRUE
          /\ server' = FALSE
          /\ bpc' = IF SyncAfterUpload THEN "read" ELSE "done"
          /\ UNCHANGED <<local, outbox, upc, uval, bval, lock, toggles>>

BackRead == /\ bpc = "read" /\ Free
            /\ bval' = local
            /\ bpc' = "enq"
            /\ Take("backup")
            /\ UNCHANGED <<local, server, onServer, outbox, upc, uval, toggles>>

BackEnq == /\ bpc = "enq"
           /\ outbox' = IF bval THEN "on" ELSE outbox
           /\ bpc' = "done"
           /\ lock' = None
           /\ UNCHANGED <<local, server, onServer, upc, uval, bval, toggles>>

Send == /\ outbox # None
        /\ server' = IF onServer THEN outbox = "on" ELSE server
        /\ outbox' = None
        /\ UNCHANGED <<local, onServer, upc, uval, bpc, bval, lock, toggles>>

Next == Toggle \/ UserRead \/ UserEnq \/ Upload \/ BackRead \/ BackEnq \/ Send

Spec == Init /\ [][Next]_vars

Quiet == upc = "idle" /\ bpc = "done" /\ outbox = None
Agree == Quiet => server = local
=============================================================================
