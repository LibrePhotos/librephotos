----------------------------- MODULE BulkChunks -----------------------------
(***************************************************************************)
(* Restore all and Empty trash on the phone (apps/mobile/src): the local   *)
(* edit and its outbox rows (mutations/actions.ts trashPhotos, chunks.ts), *)
(* the replay of the rows, the pull that overwrites the mirror, and the    *)
(* Empty trash job on the server (features/photos/useTrashActions.ts).    *)
(* A large selection is written as one SQL statement over json_each and   *)
(* rows of at most 5,000 hashes; the row size is a resource limit and is  *)
(* left to the tests, the model keeps which photos have a queued row.     *)
(*                                                                         *)
(* RestoreAll  Restore all: the trashed photos leave the local trash and  *)
(*             get a queued restore row.                                  *)
(* QueueRows   SplitTx only: the rows are written after the local edit,  *)
(*             in a transaction of their own.                             *)
(* Crash       the app dies between the two transactions.                 *)
(* TrashOne(p) the user moves p to the trash on the phone.                *)
(* Replay(p)   the outbox sends the row of p; a purged photo stays gone.  *)
(* WebTrash(p) p is moved to the trash on the web.                        *)
(* EmptyTrash  the Empty trash job deletes the server's trash for good.  *)
(* Sync        the pull, which runs once the outbox is empty, copies the *)
(*             server's trash into the mirror.                            *)
(*                                                                         *)
(* Guard: Empty trash is refused while a trash row waits to be sent.      *)
(* OneTx: the local edit and its rows are one transaction (db.batch).     *)
(* The code is TRUE, TRUE.                                                 *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Photos, Guard, OneTx, MaxCrashes

VARIABLES local, server, queued, written, purged, kept, lost, crashes
vars == <<local, server, queued, written, purged, kept, lost, crashes>>

Dirs == {"none", "trash", "restore"}

TypeOK ==
  /\ local \subseteq Photos /\ server \subseteq Photos
  /\ queued \in [Photos -> Dirs]
  /\ written \subseteq Photos /\ purged \subseteq Photos
  /\ kept \subseteq Photos /\ lost \subseteq Photos
  /\ crashes \in 0..MaxCrashes

Init ==
  /\ \E start \in SUBSET Photos : local = start /\ server = start
  /\ queued = [p \in Photos |-> "none"]
  /\ written = {} /\ purged = {} /\ kept = {} /\ lost = {} /\ crashes = 0

Quiet == written = {} /\ \A p \in Photos : queued[p] = "none"

RestoreAll ==
  /\ written = {} /\ local # {}
  /\ local' = {} /\ kept' = kept \cup local
  /\ IF OneTx
       THEN queued' = [p \in Photos |-> IF p \in local THEN "restore" ELSE queued[p]] /\ written' = {}
       ELSE written' = local /\ UNCHANGED queued
  /\ UNCHANGED <<server, purged, lost, crashes>>

QueueRows ==
  /\ written # {}
  /\ queued' = [p \in Photos |-> IF p \in written THEN "restore" ELSE queued[p]]
  /\ written' = {}
  /\ UNCHANGED <<local, server, purged, kept, lost, crashes>>

Crash ==
  /\ written # {} /\ crashes < MaxCrashes
  /\ written' = {} /\ crashes' = crashes + 1
  /\ UNCHANGED <<local, server, queued, purged, kept, lost>>

TrashOne(p) ==
  /\ written = {} /\ p \notin local /\ p \notin purged
  /\ local' = local \cup {p} /\ kept' = kept \ {p}
  /\ queued' = [queued EXCEPT ![p] = "trash"]
  /\ UNCHANGED <<server, written, purged, lost, crashes>>

Replay(p) ==
  /\ queued[p] # "none"
  /\ server' = IF p \in purged THEN server
               ELSE IF queued[p] = "trash" THEN server \cup {p} ELSE server \ {p}
  /\ queued' = [queued EXCEPT ![p] = "none"]
  /\ UNCHANGED <<local, written, purged, kept, lost, crashes>>

WebTrash(p) ==
  /\ p \notin server /\ p \notin purged
  /\ server' = server \cup {p} /\ kept' = kept \ {p}
  /\ UNCHANGED <<local, queued, written, purged, lost, crashes>>

EmptyTrash ==
  /\ server # {}
  /\ Guard => \A p \in Photos : queued[p] = "none"
  /\ purged' = purged \cup server /\ server' = {}
  /\ lost' = lost \cup (server \cap kept)
  /\ UNCHANGED <<local, queued, written, kept, crashes>>

Sync ==
  /\ Quiet /\ local # server
  /\ local' = server
  /\ UNCHANGED <<server, queued, written, purged, kept, lost, crashes>>

Next ==
  \/ RestoreAll \/ QueueRows \/ Crash \/ EmptyTrash \/ Sync
  \/ \E p \in Photos : TrashOne(p) \/ Replay(p) \/ WebTrash(p)

Spec == Init /\ [][Next]_vars

(* a photo the user restored is never deleted for good by Empty trash     *)
NoRestoredPurged == lost = {}

(* a photo the user restored, still in the server's trash, has its row    *)
NoUnqueuedChange ==
  \A p \in kept \ purged : p \in server => (queued[p] = "restore" \/ p \in written)
=============================================================================
