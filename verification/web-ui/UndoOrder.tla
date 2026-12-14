------------------------------ MODULE UndoOrder ------------------------------
(***************************************************************************)
(* A photo flag (favorite, hidden, archived, public), its toast's Undo and *)
(* the changes made while requests are out (useBulkPhotoToggle.ts).        *)
(*                                                                         *)
(* The flag is a favorite, the richest one: the server stores a rating, a  *)
(* photo is a favorite from Min stars on, and only a photo that changes    *)
(* gets a new rating (SetPhotosFavorite, views/photos.py): Min, 0 or one   *)
(* from its edit history, whichever the server finds there (Turned;        *)
(* metadata/FavoriteToggle.tla models the history). The star row sets      *)
(* 0..Top; a file can also hold Low, e.g. -1 for a rejected photo.         *)
(*                                                                         *)
(* Set(v)    the user favorites or unfavorites the photo.                  *)
(* Rate(r)   the user gives it r stars (useSetPhotosRatingMutation.ts).    *)
(* Undo(i)   the toast's Undo of change i, once its answer came and it did *)
(*           change the photo.                                             *)
(* Send(i)   request i goes out (api_client/inTurn.ts).                    *)
(* Apply(i)  the server handles it; requests that are out together it may  *)
(*           take in any order. Refuse(i): it refuses it, the app says so. *)
(* Answer(i) the answer reaches the app.                                   *)
(* Lose(i)   the request never reaches the server and never answers.       *)
(* Tick      a unit of time. An answer takes less than Limit units from    *)
(*           when the request was sent.                                    *)
(*                                                                         *)
(* Turn: when a request may go out.                                        *)
(*   "sent"   once the one before it has answered or was sent Limit ago    *)
(*   "queued" the same, but its own wait counts from when it was asked for *)
(*   "ever"   only once the one before it has answered                     *)
(*   "none"   at once                                                      *)
(* Restore: what an Undo does.                                             *)
(*   "guarded" RestorePhotoRatings: the rating the photo had, if it still  *)
(*             has the one the change gave it                              *)
(*   "number"  guarded, by Min or 0 in place of the rating the answer gave *)
(*   "always"  the rating it had, whatever it has now                      *)
(*   "stars"   guarded, through the star row's endpoint, which takes 0..Top*)
(*   "flag"    the opposite flag                                           *)
(***************************************************************************)
EXTENDS Integers, Sequences

CONSTANTS Top, Min, MaxReq, Limit, Turn, Restore

VARIABLES server, reqs, refused, overwrote

vars == <<server, reqs, refused, overwrote>>

Low == -1
Stored == Low..Top

Turned(rating, v) ==
  IF (rating >= Min) = v THEN {rating} ELSE {r \in Stored : (r >= Min) = v}

Request(kind, val, of) ==
  [kind |-> kind, val |-> val, of |-> of, st |-> "queued", age |-> 0,
   before |-> 0, gave |-> 0, changed |-> FALSE]

Init == server \in Stored /\ reqs = <<>> /\ refused = FALSE /\ overwrote = FALSE

Ask(r) ==
  /\ Len(reqs) < MaxReq
  /\ reqs' = Append(reqs, r)
  /\ UNCHANGED <<server, refused, overwrote>>

Set(v) == Ask(Request("flag", IF v THEN 1 ELSE 0, 0))

Rate(r) == Ask(Request("rate", r, 0))

Undo(i) ==
  /\ i \in 1..Len(reqs)
  /\ reqs[i].kind = "flag" /\ reqs[i].st = "done" /\ reqs[i].changed
  /\ \A j \in 1..Len(reqs) : reqs[j].of # i
  /\ Ask(Request("undo", 1 - reqs[i].val, i))

Waited(i) ==
  IF Turn = "sent" THEN reqs[i - 1].st # "queued" /\ reqs[i - 1].age >= Limit
  ELSE Turn = "queued" /\ reqs[i].age >= Limit

Send(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "queued"
  /\ IF Turn = "none" \/ i = 1 THEN TRUE ELSE reqs[i - 1].st = "done" \/ Waited(i)
  /\ reqs' = [reqs EXCEPT ![i].st = "sent", ![i].age = 0]
  /\ UNCHANGED <<server, refused, overwrote>>

Restored(r) ==
  LET was == reqs[r.of]
      gave == IF Restore = "number" THEN IF was.val = 1 THEN Min ELSE 0 ELSE was.gave
  IN IF Restore = "flag" THEN Turned(server, r.val = 1)
     ELSE IF Restore # "always" /\ server # gave THEN {server}
     ELSE IF Restore = "stars" /\ was.before \notin 0..Top THEN {server}
     ELSE {was.before}

After(r) ==
  IF r.kind = "flag" THEN Turned(server, r.val = 1)
  ELSE IF r.kind = "rate" THEN {r.val}
  ELSE Restored(r)

Apply(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent"
  /\ LET r == reqs[i]
     IN \E new \in After(r) :
        /\ server' = new
        /\ reqs' = [reqs EXCEPT ![i].st = "took", ![i].changed = (new # server),
                                ![i].before = IF r.kind = "flag" THEN server ELSE 0,
                                ![i].gave = IF r.kind = "flag" THEN new ELSE 0]
        /\ overwrote' = (overwrote \/ (r.kind = "undo" /\ new # server /\ server # reqs[r.of].gave))
  /\ UNCHANGED refused

Refuse(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent"
  /\ reqs' = [reqs EXCEPT ![i].st = "took"] /\ refused' = TRUE
  /\ UNCHANGED <<server, overwrote>>

Answer(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "took"
  /\ reqs' = [reqs EXCEPT ![i].st = "done", ![i].age = 0]
  /\ UNCHANGED <<server, refused, overwrote>>

Lose(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent"
  /\ reqs' = [reqs EXCEPT ![i].st = "lost"] /\ refused' = TRUE
  /\ UNCHANGED <<server, overwrote>>

Out(r) == r.st \in {"sent", "took"}
Waiting(r) == r.st \in {"queued", "lost"} /\ r.age < Limit

Tick ==
  /\ \A i \in 1..Len(reqs) : Out(reqs[i]) => reqs[i].age + 1 < Limit
  /\ \E i \in 1..Len(reqs) : Out(reqs[i]) \/ Waiting(reqs[i])
  /\ reqs' = [i \in 1..Len(reqs) |->
                IF Out(reqs[i]) \/ Waiting(reqs[i]) THEN [reqs[i] EXCEPT !.age = @ + 1] ELSE reqs[i]]
  /\ UNCHANGED <<server, refused, overwrote>>

Sends == \E i \in 1..MaxReq : Send(i)
Network == \E i \in 1..MaxReq : Apply(i) \/ Refuse(i) \/ Answer(i)

Next ==
  \/ \E v \in BOOLEAN : Set(v)
  \/ \E r \in 0..Top : Rate(r)
  \/ \E i \in 1..MaxReq : Undo(i) \/ Lose(i)
  \/ Sends \/ Network \/ Tick

Spec == Init /\ [][Next]_vars /\ WF_vars(Sends) /\ WF_vars(Network) /\ WF_vars(Tick)

TypeOK == server \in Stored /\ refused \in BOOLEAN /\ overwrote \in BOOLEAN

Quiet == \A i \in 1..Len(reqs) : reqs[i].st = "done"
Last == reqs[Len(reqs)]

\* Between change i and the last request, every other change was taken back.
TakenBack(i) ==
  \A j \in (i + 1)..(Len(reqs) - 1) :
    reqs[j].changed => reqs[j].kind = "undo" \/ \E k \in (j + 1)..(Len(reqs) - 1) : reqs[k].of = j /\ reqs[k].changed

\* Once everything has answered, the photo is as the last click asked for: the flag or the stars
\* that were set, or after an Undo exactly the rating the photo had before the change it took back.
LastClickWins ==
  (Quiet /\ Len(reqs) > 0 /\ ~refused) =>
    CASE Last.kind = "flag" -> (server >= Min) = (Last.val = 1)
      [] Last.kind = "rate" -> server = Last.val
      [] Last.kind = "undo" -> TakenBack(Last.of) => server = reqs[Last.of].before

\* An Undo leaves a rating alone that the photo got after the change it takes back.
NewerKept == ~overwrote

\* Two requests are never out together, as long as they answer in time.
OneAtATime == \A i, j \in 1..Len(reqs) : Out(reqs[i]) /\ Out(reqs[j]) => i = j

\* Every request goes out, also behind one that was refused or never answers.
AllSettle == \A i \in 1..MaxReq : (i <= Len(reqs)) ~> (i <= Len(reqs) /\ reqs[i].st \in {"done", "lost"})
=============================================================================
