------------------------------ MODULE UndoOrder ------------------------------
(***************************************************************************)
(* A photo flag (favorite, hidden, archived, public), its toast's Undo and *)
(* the changes made while requests are out (useBulkPhotoToggle.ts).        *)
(*                                                                         *)
(* The flag is a favorite, the richest one: the server stores a rating     *)
(* (0..Top), a photo is a favorite from Min stars on, and only a photo     *)
(* that changes gets a new rating (SetPhotosFavorite, views/photos.py).    *)
(*                                                                         *)
(* Set(v)    the user favorites or unfavorites the photo.                  *)
(* Undo(i)   the toast's Undo of change i, once its answer came and it did *)
(*           change the photo.                                             *)
(* Apply(i)  the server handles request i. InTurn: api_client/inTurn.ts    *)
(*           sends a request of the same flag only once the one before it  *)
(*           has answered; without it the server takes them in any order.  *)
(* Refuse(i) the server refuses it; the app says so and goes on.           *)
(* Answer(i) the answer reaches the app.                                   *)
(*                                                                         *)
(* Ratings: an Undo puts back the rating the server says the photo had     *)
(* (previous_ratings); without it, it sends the opposite flag, so a photo  *)
(* with five stars came back with the threshold's.                         *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS Top, Min, MaxReq, InTurn, Ratings

VARIABLES server, reqs, refused

vars == <<server, reqs, refused>>

Flagged(rating, v) ==
  IF v /\ rating < Min THEN Min ELSE IF ~v /\ rating >= Min THEN 0 ELSE rating

Init == server \in 0..Top /\ reqs = <<>> /\ refused = FALSE

Set(v) ==
  /\ Len(reqs) < MaxReq
  /\ reqs' = Append(reqs, [undoOf |-> 0, val |-> v, st |-> "sent", before |-> 0, changed |-> FALSE])
  /\ UNCHANGED <<server, refused>>

Undo(i) ==
  /\ Len(reqs) < MaxReq /\ i \in 1..Len(reqs)
  /\ reqs[i].undoOf = 0 /\ reqs[i].st = "done" /\ reqs[i].changed
  /\ \A j \in 1..Len(reqs) : reqs[j].undoOf # i
  /\ reqs' = Append(reqs, [undoOf |-> i, val |-> ~reqs[i].val, st |-> "sent", before |-> reqs[i].before, changed |-> FALSE])
  /\ UNCHANGED <<server, refused>>

Released(i) == InTurn => \A j \in 1..(i - 1) : reqs[j].st = "done"

Apply(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent" /\ Released(i)
  /\ LET r == reqs[i]
         new == IF r.undoOf # 0 /\ Ratings THEN r.before ELSE Flagged(server, r.val)
     IN /\ server' = new
        /\ reqs' = [reqs EXCEPT ![i].st = "took",
                                ![i].before = IF r.undoOf = 0 THEN server ELSE r.before,
                                ![i].changed = (new # server)]
  /\ UNCHANGED refused

Refuse(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent" /\ Released(i)
  /\ reqs' = [reqs EXCEPT ![i].st = "took"] /\ refused' = TRUE
  /\ UNCHANGED server

Answer(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "took"
  /\ reqs' = [reqs EXCEPT ![i].st = "done"]
  /\ UNCHANGED <<server, refused>>

Network == \E i \in 1..MaxReq : Apply(i) \/ Refuse(i) \/ Answer(i)

Next ==
  \/ \E v \in BOOLEAN : Set(v)
  \/ \E i \in 1..MaxReq : Undo(i)
  \/ Network

Spec == Init /\ [][Next]_vars /\ WF_vars(Network)

TypeOK == server \in 0..Top /\ refused \in BOOLEAN

Quiet == \A i \in 1..Len(reqs) : reqs[i].st = "done"
Last == reqs[Len(reqs)]

\* Once everything has answered, the photo is as the last click asked for: the flag that was set,
\* or after an Undo the rating the photo had before the change it took back.
LastClickWins ==
  (Quiet /\ Len(reqs) > 0 /\ ~refused) =>
    IF Last.undoOf # 0 THEN server = Last.before ELSE (server >= Min) = Last.val

\* Every request is sent and answered, also behind one that was refused.
AllSettle == \A i \in 1..MaxReq : (i <= Len(reqs)) ~> (i <= Len(reqs) /\ reqs[i].st = "done")
=============================================================================
