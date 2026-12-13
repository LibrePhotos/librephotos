---------------------------- MODULE EditSource -----------------------------
(* Loading a photo into the editor                                           *)
(* (apps/desktop/src-tauri/src/editing/sources.rs). One thread decodes; one  *)
(* request can wait. Requests are numbered; an editor that closes sends the  *)
(* last number it asked with, and that message can arrive after the next     *)
(* editor's request.                                                         *)
(* asked: how many requests were sent. open: the request an open editor      *)
(* waits for, 0 for none. slot: the request that waits. running: the one     *)
(* that is decoded. reply: what each request got. closing: numbers on their  *)
(* way to the app. alive: the thread runs.                                   *)
(* Code:                                                                     *)
(*  Ask      EditSources::ask; a request that waited before is refused       *)
(*  Close    PhotoEditor unmounts: edit_source_give_up with the last number  *)
(*  GiveUp   EditSources::give_up, only for that number and earlier ones     *)
(*  Start, Finish, Panic  Inner::run; a decoder that panics is caught and    *)
(*           answered                                                        *)
EXTENDS Integers
CONSTANTS Requests, NumberCheck, Catch

VARIABLES asked, open, slot, running, reply, closing, alive
vars == <<asked, open, slot, running, reply, closing, alive>>

TypeOK == /\ asked \in 0..Requests /\ open \in 0..Requests /\ slot \in 0..Requests /\ running \in 0..Requests
          /\ reply \in [1..Requests -> {"none", "source", "error", "refused"}]
          /\ closing \subseteq 1..Requests /\ alive \in BOOLEAN
Init == /\ asked = 0 /\ open = 0 /\ slot = 0 /\ running = 0 /\ closing = {} /\ alive = TRUE
        /\ reply = [r \in 1..Requests |-> "none"]

Told(r, with) == IF r = 0 THEN reply ELSE [reply EXCEPT ![r] = with]
Ask == /\ open = 0 /\ asked < Requests
       /\ asked' = asked + 1 /\ open' = asked + 1 /\ slot' = asked + 1
       /\ reply' = Told(slot, "refused")
       /\ UNCHANGED <<running, closing, alive>>
Close == /\ open # 0 /\ open' = 0 /\ closing' = closing \cup {asked}
         /\ UNCHANGED <<asked, slot, running, reply, alive>>
GiveUp(n) == /\ n \in closing /\ closing' = closing \ {n}
             /\ IF slot # 0 /\ (NumberCheck => slot <= n)
                THEN slot' = 0 /\ reply' = Told(slot, "refused")
                ELSE UNCHANGED <<slot, reply>>
             /\ UNCHANGED <<asked, open, running, alive>>
Start == /\ alive /\ running = 0 /\ slot # 0 /\ running' = slot /\ slot' = 0
         /\ UNCHANGED <<asked, open, reply, closing, alive>>
Finish == /\ running # 0 /\ alive /\ reply' = Told(running, "source") /\ running' = 0
          /\ UNCHANGED <<asked, open, slot, closing, alive>>
Panic == /\ running # 0 /\ alive
         /\ IF Catch THEN reply' = Told(running, "error") /\ running' = 0 /\ UNCHANGED alive
                     ELSE alive' = FALSE /\ UNCHANGED <<reply, running>>
         /\ UNCHANGED <<asked, open, slot, closing>>

Next == Ask \/ Close \/ Start \/ Finish \/ Panic \/ \E n \in 1..Requests : GiveUp(n)
Spec == Init /\ [][Next]_vars /\ WF_vars(Start) /\ WF_vars(Finish \/ Panic)

OpenIsNotRefused == open # 0 => reply[open] # "refused"
Answered == \A r \in 1..Requests : open = r ~> (open # r \/ reply[r] \in {"source", "error"})
=============================================================================
