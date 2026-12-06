---------------------------- MODULE ForeignAnswer ----------------------------
(* A queued change meets an answer that did not come from LibrePhotos: while *)
(* the container restarts a proxy answers 404 or 403 with its own page, a    *)
(* captive portal answers 200 with HTML, and a route the server does not have *)
(* (an older server) or a filter in front of it answers one change with HTML *)
(* every time, although the server is up.                                    *)
(* Code: packages/api-client/src/answers.ts (isForeignAnswer,                *)
(* judgeFailure, serverAnswers); apps/mobile/src/sync/outbox/replay.ts        *)
(* drainOutbox; apps/desktop/src/edits/serverSync.ts drain and                *)
(* apps/desktop/src/server/backup.ts runUpload; apps/mobile/src/sync/upload/  *)
(* worker.ts processItem and expo-transport.ts.                               *)
(* Kinds of changes, in queue order (Queue, chosen by Queued):               *)
(*  "plain"    the server takes it                                           *)
(*  "refused"  the server refuses it, with its own error body                *)
(*  "missing"  with the server up, HTML all the same                         *)
(*  "dropped"  the phone's backup only (Queued = "backup"): with the server  *)
(*             up, the connection of this upload is cut every time, after    *)
(*             its exists check was answered                                 *)
(* Rule, for a 4xx or a 200 whose body is not the server's own:              *)
(*  "ask"    the code: the app asks the server something every version       *)
(*           answers; only when that is answered does the try count          *)
(*  "final"  before 1.8.0: the change is refused                             *)
(*  "count"  mutation: the try always counts                                 *)
(*  "never"  mutation: the try never counts                                  *)
(* ReadBody: a 200 counts as done only with a body of the server's own;       *)
(*  FALSE: before 1.8.0, for a change whose answer has no body (a deletion)  *)
(* HeadBlocks: TRUE the phone (a change in its backoff holds back the ones   *)
(*  behind it), FALSE the desktop app (the next change that is due is sent)  *)
(* Refusal: "drop" the server's own refusal ends the change at once; "count" *)
(*  the phone's backup, where it counts a try like any other failure         *)
(* Dropped, for a cut connection after the server answered for that photo:  *)
(*  "ask" the code: ask the server, and count the try when it answers        *)
(*  "outage" mutation, the code before: always an outage, never counted      *)
EXTENDS Naturals, Sequences
CONSTANTS Queued, MaxAttempts, MaxFlips, Rule, ReadBody, HeadBlocks, Refusal, Dropped
VARIABLES st, att, has, up, flips, phase, at
vars == <<st, att, has, up, flips, phase, at>>
Queue == CASE Queued = "mixed" -> <<"missing", "plain", "refused">>
           [] Queued = "backup" -> <<"dropped", "plain", "refused">>
           [] OTHER -> <<"plain", "refused">>
Ids == 1..Len(Queue)
Settled == {"done", "refused", "parked"}
TypeOK == /\ st \in [Ids -> {"queued", "waiting"} \cup Settled] /\ att \in [Ids -> 0..MaxAttempts]
          /\ has \subseteq Ids /\ up \in BOOLEAN /\ flips \in 0..MaxFlips
          /\ phase \in {"idle", "sent", "asking"} /\ at \in Ids \cup {0}
Init == /\ st = [i \in Ids |-> "queued"] /\ att = [i \in Ids |-> 0] /\ has = {}
        /\ up \in BOOLEAN /\ flips = 0 /\ phase = "idle" /\ at = 0

(* the container stops or starts; another page answers while it is down      *)
Flip == /\ flips < MaxFlips /\ flips' = flips + 1 /\ up' = ~up
        /\ UNCHANGED <<st, att, has, phase, at>>
(* nextOutboxRow / claimOutboxEntry *)
Claim(i) == /\ phase = "idle" /\ st[i] = "queued"
            /\ \A j \in 1..(i - 1) : st[j] \in Settled \/ (~HeadBlocks /\ st[j] = "waiting")
            /\ phase' = "sent" /\ at' = i
            /\ UNCHANGED <<st, att, has, up, flips>>
Window(i) == /\ st[i] = "waiting" /\ st' = [st EXCEPT ![i] = "queued"]
             /\ UNCHANGED <<att, has, up, flips, phase, at>>
Over(s) == /\ st' = [st EXCEPT ![at] = s] /\ phase' = "idle" /\ at' = 0
Counted == LET a == att[at] + 1 IN
           /\ att' = [att EXCEPT ![at] = a]
           /\ Over(IF a >= MaxAttempts THEN "parked" ELSE "waiting")
(* the answer is LibrePhotos' own *)
OwnAnswer == /\ phase = "sent" /\ up /\ Queue[at] \in {"plain", "refused"}
             /\ IF Queue[at] = "plain"
                THEN has' = has \cup {at} /\ Over("done") /\ UNCHANGED att
                ELSE IF Refusal = "drop"
                     THEN Over("refused") /\ UNCHANGED <<has, att>>
                     ELSE Counted /\ UNCHANGED has
             /\ UNCHANGED <<up, flips>>
Foreign == phase = "sent" /\ (~up \/ Queue[at] = "missing")
(* a 4xx with HTML or text, or a 200 with HTML *)
ForeignAnswer == /\ Foreign
                 /\ \/ Rule = "ask" /\ phase' = "asking" /\ UNCHANGED <<st, att, at>>
                    \/ Rule = "final" /\ Over("refused") /\ UNCHANGED att
                    \/ Rule = "count" /\ Counted
                    \/ Rule = "never" /\ Over("waiting") /\ UNCHANGED att
                 /\ UNCHANGED <<has, up, flips>>
(* a network failure on an upload whose exists check the server answered *)
DroppedAnswer == /\ phase = "sent" /\ up /\ Queue[at] = "dropped"
                 /\ IF Dropped = "ask"
                    THEN phase' = "asking" /\ UNCHANGED <<st, att, at>>
                    ELSE Over("waiting") /\ UNCHANGED att
                 /\ UNCHANGED <<has, up, flips>>
(* the same 200, taken for the empty answer to a deletion *)
PortalTaken == /\ ~ReadBody /\ phase = "sent" /\ ~up /\ Over("done")
               /\ UNCHANGED <<att, has, up, flips>>
(* serverAnswers() *)
Asked == /\ phase = "asking"
         /\ IF up THEN Counted ELSE Over("waiting") /\ UNCHANGED att
         /\ UNCHANGED <<has, up, flips>>
Next == \/ Flip \/ OwnAnswer \/ ForeignAnswer \/ DroppedAnswer \/ PortalTaken \/ Asked
        \/ \E i \in Ids : Claim(i) \/ Window(i)
Spec == /\ Init /\ [][Next]_vars /\ WF_vars(OwnAnswer) /\ WF_vars(ForeignAnswer) /\ WF_vars(Asked)
        /\ WF_vars(DroppedAnswer)
        /\ \A i \in Ids : SF_vars(Claim(i)) /\ WF_vars(Window(i))

(* only the server's own refusal ends a change                               *)
OutageRefusesNothing == \A i \in Ids : st[i] = "refused" => Queue[i] = "refused"
(* a change that is gone from the queue as done is on the server             *)
DoneIsThere == \A i \in Ids : st[i] = "done" => i \in has
(* the app gives up on a change the server would take only when the server   *)
(* came back between a foreign answer and the question, MaxAttempts times     *)
OutageParksNothing == \A i \in Ids : Queue[i] = "plain" => st[i] # "parked"
(* once the server stays up, every change is sent, refused or parked: one    *)
(* that is never taken does not hold back the others for good                *)
Ends == <>[]up => <>(\A i \in Ids : st[i] \in Settled)
=============================================================================
