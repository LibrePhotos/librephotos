--------------------------- MODULE ServerPhotoEdit ---------------------------
(* The fields of one photo that is only on the LibrePhotos server, edited in *)
(* the desktop viewer.                                                       *)
(* Code (apps/desktop/src/edits/serverEdits.ts, serverOverlay.ts):           *)
(*  Save        saveServerEdit: begin() puts the field's value in the        *)
(*              overlay with the photo's next generation, inflight + 1, and  *)
(*              chains a run                                                 *)
(*  SendOk/Fail the run's send() through sendField; on an error failed()     *)
(*              drops the field only if the overlay still holds this run's   *)
(*              generation for it (FailGenCheck)                             *)
(*  Settle      settled(): inflight - 1. put() deletes an overlay with no    *)
(*              field and none in flight, so its generation starts at 0      *)
(*              again; the last run reads the details again                  *)
(*  RefreshOk   loadServerPhoto answers: details := the server's values; if  *)
(*              caughtUp() (CaughtUpCheck), no run in flight and no Save     *)
(*              since the refresh began, the overlay becomes EMPTY_OVERLAY:  *)
(*              every field at once, generation 0                            *)
(*  RefreshFail loadServerPhoto fails: the details and overlay stay          *)
(* The chain runs one run at a time, refresh included, so a send never       *)
(* overtakes another.                                                        *)
EXTENDS Naturals, Sequences
CONSTANTS Fields, MaxVal, MaxEdits, MaxFail, FailGenCheck, CaughtUpCheck

VARIABLES server, details, ovlHas, ovlVal, ovlGen, gen, edits, inflight, queue,
          pc, refGen, newest, newestVal, newestFailed, lastRefreshOk, failures
vars == <<server, details, ovlHas, ovlVal, ovlGen, gen, edits, inflight, queue,
          pc, refGen, newest, newestVal, newestFailed, lastRefreshOk, failures>>

Vals == 0..MaxVal
Run == [f : Fields, v : Vals, g : 1..MaxEdits, id : 1..MaxEdits]

TypeOK == /\ server \in [Fields -> Vals] /\ details \in [Fields -> Vals]
          /\ ovlHas \in [Fields -> BOOLEAN] /\ ovlVal \in [Fields -> Vals]
          /\ ovlGen \in [Fields -> 0..MaxEdits]
          /\ gen \in 0..MaxEdits /\ edits \in 0..MaxEdits /\ inflight \in 0..MaxEdits
          /\ queue \in Seq(Run) /\ Len(queue) <= MaxEdits
          /\ pc \in {"idle", "sent", "refreshing"} /\ refGen \in 0..MaxEdits
          /\ newest \in [Fields -> 0..MaxEdits] /\ newestVal \in [Fields -> Vals]
          /\ newestFailed \in [Fields -> BOOLEAN]
          /\ lastRefreshOk \in BOOLEAN /\ failures \in 0..MaxFail

Init == /\ server = [f \in Fields |-> 0] /\ details = [f \in Fields |-> 0]
        /\ ovlHas = [f \in Fields |-> FALSE] /\ ovlVal = [f \in Fields |-> 0]
        /\ ovlGen = [f \in Fields |-> 0]
        /\ gen = 0 /\ edits = 0 /\ inflight = 0 /\ queue = <<>> /\ pc = "idle" /\ refGen = 0
        /\ newest = [f \in Fields |-> 0] /\ newestVal = [f \in Fields |-> 0]
        /\ newestFailed = [f \in Fields |-> FALSE]
        /\ lastRefreshOk = TRUE /\ failures = 0

Save(f, v) == /\ edits < MaxEdits
              /\ edits' = edits + 1 /\ gen' = gen + 1
              /\ ovlHas' = [ovlHas EXCEPT ![f] = TRUE]
              /\ ovlVal' = [ovlVal EXCEPT ![f] = v]
              /\ ovlGen' = [ovlGen EXCEPT ![f] = gen + 1]
              /\ inflight' = inflight + 1
              /\ queue' = Append(queue, [f |-> f, v |-> v, g |-> gen + 1, id |-> edits + 1])
              /\ newest' = [newest EXCEPT ![f] = edits + 1]
              /\ newestVal' = [newestVal EXCEPT ![f] = v]
              /\ newestFailed' = [newestFailed EXCEPT ![f] = FALSE]
              /\ UNCHANGED <<server, details, pc, refGen, lastRefreshOk, failures>>

Head == queue[1]

SendOk == /\ pc = "idle" /\ Len(queue) > 0
          /\ server' = [server EXCEPT ![Head.f] = Head.v] /\ pc' = "sent"
          /\ UNCHANGED <<details, ovlHas, ovlVal, ovlGen, gen, edits, inflight, queue, refGen,
                         newest, newestVal, newestFailed, lastRefreshOk, failures>>

SendFail == /\ pc = "idle" /\ Len(queue) > 0 /\ failures < MaxFail
            /\ failures' = failures + 1 /\ pc' = "sent"
            /\ IF ~FailGenCheck \/ ovlGen[Head.f] = Head.g
               THEN ovlHas' = [ovlHas EXCEPT ![Head.f] = FALSE]
               ELSE UNCHANGED ovlHas
            /\ newestFailed' = [newestFailed EXCEPT ![Head.f] = @ \/ Head.id = newest[Head.f]]
            /\ UNCHANGED <<server, details, ovlVal, ovlGen, gen, edits, inflight, queue, refGen,
                           newest, newestVal, lastRefreshOk>>

Deleted == /\ ovlHas' = [f \in Fields |-> FALSE]
           /\ ovlGen' = [f \in Fields |-> 0]
           /\ gen' = 0

Settle == /\ pc = "sent"
          /\ inflight' = inflight - 1
          /\ IF inflight - 1 = 0
             THEN /\ IF \A f \in Fields : ~ovlHas[f]
                     THEN Deleted /\ refGen' = 0
                     ELSE UNCHANGED <<ovlHas, ovlGen, gen>> /\ refGen' = gen
                  /\ pc' = "refreshing" /\ queue' = queue
             ELSE /\ pc' = "idle" /\ refGen' = refGen /\ queue' = Tail(queue)
                  /\ UNCHANGED <<ovlHas, ovlGen, gen>>
          /\ UNCHANGED <<server, details, ovlVal, edits, newest, newestVal, newestFailed,
                         lastRefreshOk, failures>>

RefreshOk == /\ pc = "refreshing"
             /\ details' = server
             /\ IF ~CaughtUpCheck \/ (inflight = 0 /\ gen = refGen)
                THEN Deleted
                ELSE UNCHANGED <<ovlHas, ovlGen, gen>>
             /\ lastRefreshOk' = TRUE /\ pc' = "idle" /\ queue' = Tail(queue)
             /\ UNCHANGED <<server, ovlVal, edits, inflight, refGen, newest, newestVal,
                            newestFailed, failures>>

RefreshFail == /\ pc = "refreshing" /\ failures < MaxFail
               /\ failures' = failures + 1
               /\ lastRefreshOk' = FALSE /\ pc' = "idle" /\ queue' = Tail(queue)
               /\ UNCHANGED <<server, details, ovlHas, ovlVal, ovlGen, gen, edits, inflight,
                              refGen, newest, newestVal, newestFailed>>

Next == \/ \E f \in Fields, v \in 1..MaxVal : Save(f, v)
        \/ SendOk \/ SendFail \/ Settle \/ RefreshOk \/ RefreshFail
Spec == Init /\ [][Next]_vars

Shown(f) == IF ovlHas[f] THEN ovlVal[f] ELSE details[f]

NewestPending(f) == /\ newest[f] # 0
                    /\ \E i \in 1..Len(queue) : queue[i].id = newest[f]
                    /\ ~newestFailed[f]
ShowsTheNewestEdit == \A f \in Fields : NewestPending(f) => Shown(f) = newestVal[f]

Quiet == Len(queue) = 0 /\ pc = "idle" /\ lastRefreshOk
ShowsTheServer == Quiet => \A f \in Fields : Shown(f) = server[f]
=============================================================================
