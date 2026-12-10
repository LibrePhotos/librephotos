--------------------------- MODULE ServerPhotoEdit ---------------------------
(* One field (the rating) of one photo that is only on the LibrePhotos       *)
(* server, edited in the desktop viewer.                                     *)
(* Code (apps/desktop/src/edits/serverEdits.ts, serverOverlay.ts):           *)
(*  Save        saveServerEdit: begin() puts the value in the overlay with   *)
(*              the next generation, inflight + 1, and chains a run          *)
(*  SendOk/Fail the run's send() through sendField (setPhotoRating); on an   *)
(*              error failed() drops the field only if the overlay still     *)
(*              holds this run's generation (FailGenCheck)                   *)
(*  Settle      settled(): inflight - 1; the last one reads the details again*)
(*  RefreshOk   loadServerPhoto answers: details := the server's value; the  *)
(*              overlay is cleared only if caughtUp() (CaughtUpCheck): no    *)
(*              run in flight and no Save since the refresh began            *)
(*  RefreshFail loadServerPhoto fails: the details and overlay stay          *)
(* The chain runs one run at a time, so a send never overtakes another.      *)
EXTENDS Naturals, Sequences
CONSTANTS MaxVal, MaxEdits, MaxFail, FailGenCheck, CaughtUpCheck

VARIABLES server, details, ovlHas, ovlVal, ovlGen, gen, inflight, queue, pc,
          refGen, newest, newestFailed, lastRefreshOk, failures
vars == <<server, details, ovlHas, ovlVal, ovlGen, gen, inflight, queue, pc,
          refGen, newest, newestFailed, lastRefreshOk, failures>>

Vals == 0..MaxVal

TypeOK == /\ server \in Vals /\ details \in Vals
          /\ ovlHas \in BOOLEAN /\ ovlVal \in Vals /\ ovlGen \in 0..MaxEdits
          /\ gen \in 0..MaxEdits /\ inflight \in 0..MaxEdits
          /\ queue \in Seq(Vals \X (1..MaxEdits)) /\ Len(queue) <= MaxEdits
          /\ pc \in {"idle", "sent", "refreshing"} /\ refGen \in 0..MaxEdits
          /\ newest \in Vals /\ newestFailed \in BOOLEAN
          /\ lastRefreshOk \in BOOLEAN /\ failures \in 0..MaxFail

Init == /\ server = 0 /\ details = 0 /\ ovlHas = FALSE /\ ovlVal = 0 /\ ovlGen = 0
        /\ gen = 0 /\ inflight = 0 /\ queue = <<>> /\ pc = "idle" /\ refGen = 0
        /\ newest = 0 /\ newestFailed = FALSE /\ lastRefreshOk = TRUE /\ failures = 0

Save(v) == /\ gen < MaxEdits
           /\ gen' = gen + 1
           /\ ovlHas' = TRUE /\ ovlVal' = v /\ ovlGen' = gen + 1
           /\ inflight' = inflight + 1
           /\ queue' = Append(queue, <<v, gen + 1>>)
           /\ newest' = v /\ newestFailed' = FALSE
           /\ UNCHANGED <<server, details, pc, refGen, lastRefreshOk, failures>>

Head == queue[1]

SendOk == /\ pc = "idle" /\ Len(queue) > 0
          /\ server' = Head[1] /\ pc' = "sent"
          /\ UNCHANGED <<details, ovlHas, ovlVal, ovlGen, gen, inflight, queue, refGen,
                         newest, newestFailed, lastRefreshOk, failures>>

SendFail == /\ pc = "idle" /\ Len(queue) > 0 /\ failures < MaxFail
            /\ failures' = failures + 1 /\ pc' = "sent"
            /\ IF ~FailGenCheck \/ ovlGen = Head[2]
               THEN ovlHas' = FALSE
               ELSE UNCHANGED ovlHas
            /\ newestFailed' = (newestFailed \/ Head[2] = gen)
            /\ UNCHANGED <<server, details, ovlVal, ovlGen, gen, inflight, queue, refGen,
                           newest, lastRefreshOk>>

Settle == /\ pc = "sent"
          /\ inflight' = inflight - 1
          /\ IF inflight - 1 = 0
             THEN pc' = "refreshing" /\ refGen' = gen /\ queue' = queue
             ELSE pc' = "idle" /\ refGen' = refGen /\ queue' = Tail(queue)
          /\ UNCHANGED <<server, details, ovlHas, ovlVal, ovlGen, gen, newest, newestFailed,
                         lastRefreshOk, failures>>

RefreshOk == /\ pc = "refreshing"
             /\ details' = server
             /\ IF ~CaughtUpCheck \/ (inflight = 0 /\ gen = refGen)
                THEN ovlHas' = FALSE
                ELSE UNCHANGED ovlHas
             /\ lastRefreshOk' = TRUE /\ pc' = "idle" /\ queue' = Tail(queue)
             /\ UNCHANGED <<server, ovlVal, ovlGen, gen, inflight, refGen, newest, newestFailed, failures>>

RefreshFail == /\ pc = "refreshing" /\ failures < MaxFail
               /\ failures' = failures + 1
               /\ lastRefreshOk' = FALSE /\ pc' = "idle" /\ queue' = Tail(queue)
               /\ UNCHANGED <<server, details, ovlHas, ovlVal, ovlGen, gen, inflight, refGen,
                              newest, newestFailed>>

Next == (\E v \in 1..MaxVal : Save(v)) \/ SendOk \/ SendFail \/ Settle \/ RefreshOk \/ RefreshFail
Spec == Init /\ [][Next]_vars

Shown == IF ovlHas THEN ovlVal ELSE details

NewestPending == /\ \E i \in 1..Len(queue) : queue[i][2] = gen
                 /\ ~newestFailed
ShowsTheNewestEdit == NewestPending => Shown = newest

Quiet == Len(queue) = 0 /\ pc = "idle" /\ lastRefreshOk
ShowsTheServer == Quiet => Shown = server
=============================================================================
