--------------------------- MODULE TempAlbumRemap ---------------------------
(***************************************************************************)
(* An album made on the phone with a large selection: the outbox holds an *)
(* album_create row with the first 5,000 photos and album_add rows for    *)
(* the rest, all on the album's temporary id (mutations/actions.ts        *)
(* createAlbum). The replay (sync/outbox/replay.ts) sends the create,     *)
(* moves the temporary album to the server's id, rewrites the queued rows *)
(* to that id and deletes the create row (reconcileTempAlbumSql and       *)
(* deleteOutboxRow). A refused create is dropped (mutations/outbox.ts     *)
(* dropOutboxRow).                                                         *)
(*                                                                         *)
(* SendCreate  the create is answered with a new server album.            *)
(* Settle      OneTx: the move, the rewrite and the delete in one batch.  *)
(* Remap, DeleteCreate  OneTx = FALSE: the rewrite, then the delete.      *)
(* Crash       the app dies after the answer, before the row is deleted; *)
(*             the row is sent again later.                               *)
(* Refuse      the server refuses the create (a 4xx).                     *)
(* SendAdd(c)  the album_add row of chunk c is sent to the id it holds.   *)
(*                                                                         *)
(* OneTx: the code is TRUE. DropDependents: a refused create takes the    *)
(* rows on its temporary id with it; the code is TRUE.                    *)
(***************************************************************************)
EXTENDS Integers

CONSTANTS Chunks, OneTx, DropDependents, MaxCrashes

VARIABLES create, created, phase, target, queued, sentTo, crashes
vars == <<create, created, phase, target, queued, sentTo, crashes>>

Albums == 0..(MaxCrashes + 1)

TypeOK ==
  /\ create \in BOOLEAN /\ created \in Albums
  /\ phase \in {"idle", "answered", "remapped"}
  /\ target \in [Chunks -> Albums] /\ queued \in [Chunks -> BOOLEAN]
  /\ sentTo \in [Chunks -> Albums \cup {-1}]
  /\ crashes \in 0..MaxCrashes

Init ==
  /\ create = TRUE /\ created = 0 /\ phase = "idle"
  /\ target = [c \in Chunks |-> 0] /\ queued = [c \in Chunks |-> TRUE]
  /\ sentTo = [c \in Chunks |-> -1] /\ crashes = 0

Remapped == [c \in Chunks |-> IF target[c] = 0 THEN created ELSE target[c]]

SendCreate ==
  /\ create /\ phase = "idle" /\ created < MaxCrashes + 1
  /\ created' = created + 1 /\ phase' = "answered"
  /\ UNCHANGED <<create, target, queued, sentTo, crashes>>

Settle ==
  /\ OneTx /\ phase = "answered"
  /\ target' = Remapped /\ create' = FALSE /\ phase' = "idle"
  /\ UNCHANGED <<created, queued, sentTo, crashes>>

Remap ==
  /\ ~OneTx /\ phase = "answered"
  /\ target' = Remapped /\ phase' = "remapped"
  /\ UNCHANGED <<create, created, queued, sentTo, crashes>>

DeleteCreate ==
  /\ phase = "remapped"
  /\ create' = FALSE /\ phase' = "idle"
  /\ UNCHANGED <<created, target, queued, sentTo, crashes>>

Crash ==
  /\ phase # "idle" /\ crashes < MaxCrashes
  /\ phase' = "idle" /\ crashes' = crashes + 1
  /\ UNCHANGED <<create, created, target, queued, sentTo>>

Refuse ==
  /\ create /\ phase = "idle"
  /\ create' = FALSE
  /\ queued' = IF DropDependents
                 THEN [c \in Chunks |-> queued[c] /\ target[c] # 0]
                 ELSE queued
  /\ UNCHANGED <<created, phase, target, sentTo, crashes>>

SendAdd(c) ==
  /\ ~create /\ phase = "idle" /\ queued[c]
  /\ sentTo' = [sentTo EXCEPT ![c] = target[c]]
  /\ queued' = [queued EXCEPT ![c] = FALSE]
  /\ UNCHANGED <<create, created, phase, target, crashes>>

Next ==
  \/ SendCreate \/ Settle \/ Remap \/ DeleteCreate \/ Crash \/ Refuse
  \/ \E c \in Chunks : SendAdd(c)

Spec == Init /\ [][Next]_vars

(* every chunk goes to the album the last create made: the photos are not *)
(* split over two server albums                                           *)
NotSplit == \A c \in Chunks : sentTo[c] \in {-1, created}

(* no row is sent with the temporary id                                   *)
NoTempSent == \A c \in Chunks : sentTo[c] # 0
=============================================================================
