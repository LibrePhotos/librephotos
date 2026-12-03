----------------------------- MODULE CategoryUndo -----------------------------
(***************************************************************************)
(* The viewer's category badge (CategoryBadge.tsx): a change shows at once *)
(* and, once the server took it, one toast with an Undo, which replaces    *)
(* the one before it.                                                      *)
(*                                                                         *)
(* Pick      Photo / Screenshot / Document for the photo the viewer shows; *)
(*           the menu stays shut while the newest request runs.            *)
(* Close     the viewer closes and the badge unmounts.                     *)
(* Open(p)   the viewer shows photo p.                                     *)
(* Server(i) the server takes or refuses request i.                        *)
(* Answer(i) the answer reaches the app. PerCall: the toast was shown from *)
(*           mutate()'s own onSuccess, which runs only for the newest call *)
(*           and only while the badge is mounted; since 1.8.0 from the     *)
(*           request's promise. HideFirst: the answer of an Undo hid       *)
(*           whatever category toast was up.                               *)
(* Click     the toast's Undo: the toast goes and a request is sent.       *)
(* Expire    the toast's ten seconds are over.                             *)
(***************************************************************************)
EXTENDS Naturals, Sequences

CONSTANTS Photos, MaxReq, PerCall, HideFirst

VARIABLES open, photo, reqs, toast, offered, taken

vars == <<open, photo, reqs, toast, offered, taken>>

Init == open = TRUE /\ photo \in Photos /\ reqs = <<>> /\ toast = 0 /\ offered = {} /\ taken = FALSE

Pending == reqs # <<>> /\ reqs[Len(reqs)].st # "done"

Pick ==
  /\ open /\ ~Pending /\ Len(reqs) < MaxReq
  /\ reqs' = Append(reqs, [photo |-> photo, undo |-> FALSE, st |-> "sent", ok |-> FALSE])
  /\ UNCHANGED <<open, photo, toast, offered, taken>>

Close == open /\ open' = FALSE /\ UNCHANGED <<photo, reqs, toast, offered, taken>>

Open(p) == open' = TRUE /\ photo' = p /\ UNCHANGED <<reqs, toast, offered, taken>>

Server(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "sent"
  /\ \E ok \in BOOLEAN : reqs' = [reqs EXCEPT ![i].st = "answered", ![i].ok = ok]
  /\ UNCHANGED <<open, photo, toast, offered, taken>>

Answer(i) ==
  /\ i \in 1..Len(reqs) /\ reqs[i].st = "answered"
  /\ reqs' = [reqs EXCEPT ![i].st = "done"]
  /\ LET runs == reqs[i].ok /\ (PerCall => (open /\ i = Len(reqs)))
     IN IF runs /\ ~reqs[i].undo
          THEN toast' = i /\ offered' = offered \cup {i} /\ UNCHANGED taken
          ELSE IF runs /\ HideFirst
            THEN toast' = 0 /\ taken' = (taken \/ toast # 0) /\ UNCHANGED offered
            ELSE UNCHANGED <<toast, offered, taken>>
  /\ UNCHANGED <<open, photo>>

Click ==
  /\ toast # 0 /\ Len(reqs) < MaxReq
  /\ reqs' = Append(reqs, [photo |-> reqs[toast].photo, undo |-> TRUE, st |-> "sent", ok |-> FALSE])
  /\ toast' = 0
  /\ UNCHANGED <<open, photo, offered, taken>>

Expire == toast # 0 /\ toast' = 0 /\ UNCHANGED <<open, photo, reqs, offered, taken>>

Next ==
  \/ Pick \/ Close \/ Click \/ Expire
  \/ \E p \in Photos : Open(p)
  \/ \E i \in 1..MaxReq : Server(i) \/ Answer(i)

Spec == Init /\ [][Next]_vars /\ WF_vars(\E i \in 1..MaxReq : Server(i) \/ Answer(i))

TypeOK == open \in BOOLEAN /\ photo \in Photos /\ toast \in 0..MaxReq

\* A change the server took gets its Undo, wherever the user is by then.
ChangeOffersUndo == \A i \in 1..Len(reqs) : (reqs[i].st = "done" /\ reqs[i].ok /\ ~reqs[i].undo) => i \in offered

\* The answer of one Undo does not take the toast of another change away.
ToastNotTaken == ~taken

AllAnswered == \A i \in 1..MaxReq : (i <= Len(reqs)) ~> (i <= Len(reqs) /\ reqs[i].st = "done")
=============================================================================
