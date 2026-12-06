---------------------------- MODULE OutboxReplay ----------------------------
(* Offline outbox replay for one flag on each of a few photos (Entities).     *)
(* Code: apps/mobile/src/mutations/actions.ts mutate() (mirror write, base    *)
(* copy and outbox row in one db.batch), apps/mobile/src/mutations/outbox.ts  *)
(* nextOutboxRow, markInflight, failOutboxRow, dropOutboxRow,                 *)
(* deleteOutboxRow, retryParkedOutbox, discardParkedOutbox, and               *)
(* apps/mobile/src/sync/outbox/replay.ts drainOutbox (one replay worker).     *)
(* Two rows overlap when they write the same flag of the same photo, so in    *)
(* this model when they have the same entity.                                *)
(* HeadOfLine:      rows go in id order; a row in its backoff window stops    *)
(*                  the walk                                                 *)
(* SkipHeld:        since round 3, nextOutboxRow skips a held row and every   *)
(*                  later row that overlaps it; FALSE: the walk stops at the  *)
(*                  first row that overlaps a held one, whatever its entity  *)
(* ParkOnTransient: before 1.8.0, a network failure counted toward            *)
(*                  MAX_ATTEMPTS and parked the row for good; since 1.8.0 no  *)
(*                  answer, 408, 429, 502, 503 and 504 are retried uncounted *)
(* RevertOnDrop:    a drop puts the server value back in the mirror           *)
(*                  (photo_edit_base)                                        *)
(* SettleOnce:      Discard restores every held row's photo before it         *)
(*                  deletes the unused base copies; FALSE: each revert       *)
(*                  deleted them, so only the first held photo was restored  *)
(* AllowReject:     the server may answer 4xx                                 *)
(* AllowServerError: the server may answer another 5xx, which counts; at     *)
(*                  MAX_ATTEMPTS the row is held for the user's Retry or      *)
(*                  Discard (Sync status)                                    *)
(* DropAtCap:       mutation, the MAX_ATTEMPTS-th 5xx drops the row          *)
(* SignOut:         a replay may be answered 401 with the session ended      *)
(* KeepOnSignOut:   code (#3177), releaseOutboxRow puts that row back without *)
(*                  counting an attempt and the pass stops until the next    *)
(*                  sign-in; FALSE drops it like any 4xx                     *)
EXTENDS Naturals, Sequences, FiniteSets
CONSTANTS Entities, MaxEdits, MaxAttempts, HeadOfLine, SkipHeld, ParkOnTransient, RevertOnDrop,
          SettleOnce, AllowReject, AllowServerError, DropAtCap, SignOut, KeepOnSignOut
VARIABLES rows, server, mirror, last, busy, rejected, signedIn
vars == <<rows, server, mirror, last, busy, rejected, signedIn>>
Vals == {0, 1}
States == {"pending", "inflight", "failed", "parked", "held", "done", "dropped"}
Row == [e : Entities, v : Vals, st : States, att : 0..MaxAttempts, open : BOOLEAN]
TypeOK == /\ rows \in Seq(Row) /\ Len(rows) <= MaxEdits
          /\ server \in [Entities -> Vals] /\ mirror \in [Entities -> Vals]
          /\ last \in [Entities -> Vals] /\ busy \in 0..MaxEdits
          /\ rejected \in [Entities -> BOOLEAN] /\ signedIn \in BOOLEAN
Init == /\ rows = <<>> /\ server = [e \in Entities |-> 0] /\ mirror = [e \in Entities |-> 0]
        /\ last = [e \in Entities |-> 0] /\ busy = 0
        /\ rejected = [e \in Entities |-> FALSE] /\ signedIn = TRUE
Ids == 1..Len(rows)
Live(i) == rows[i].st \in {"pending", "inflight", "failed", "held"}
Held(i) == rows[i].st = "held"
Eligible(i) == \/ rows[i].st = "pending"
               \/ rows[i].st = "failed" /\ rows[i].att < MaxAttempts /\ rows[i].open
Blocked(i) == \E j \in 1..(i - 1) : rows[j].e = rows[i].e /\ Held(j)
Walkable(i) == /\ Eligible(i) /\ ~Blocked(i)
               /\ \A j \in 1..(i - 1) : Live(j) => (Held(j) \/ Blocked(j))
Picked(i) == IF ~HeadOfLine
             THEN /\ Eligible(i)
                  /\ \A j \in Ids : Eligible(j) => i <= j
             ELSE IF SkipHeld
                  THEN Walkable(i)
                  ELSE /\ Eligible(i) /\ ~Blocked(i)
                       /\ \A j \in 1..(i - 1) : Live(j) => Held(j)
Set(i, f, x) == [rows EXCEPT ![i] = [@ EXCEPT ![f] = x]]
Revert(i) == LET e == rows[i].e
             IN IF RevertOnDrop /\ ~\E j \in Ids : j # i /\ Live(j) /\ rows[j].e = e
                THEN [mirror EXCEPT ![e] = server[e]] ELSE mirror
(* favoritePhotos: UPDATE remote_photo + base copy + INSERT outbox, one batch *)
Edit(e, v) == /\ Len(rows) < MaxEdits
              /\ rows' = Append(rows, [e |-> e, v |-> v, st |-> "pending", att |-> 0, open |-> TRUE])
              /\ mirror' = [mirror EXCEPT ![e] = v] /\ last' = [last EXCEPT ![e] = v]
              /\ UNCHANGED <<server, busy, rejected, signedIn>>
(* nextOutboxRow, then markInflight *)
Claim == /\ busy = 0 /\ signedIn
         /\ \E i \in Ids : /\ Picked(i)
                           /\ rows' = Set(i, "st", "inflight") /\ busy' = i
         /\ UNCHANGED <<server, mirror, last, rejected, signedIn>>
(* execRow succeeded, deleteOutboxRow *)
SendOk == /\ busy > 0
          /\ server' = [server EXCEPT ![rows[busy].e] = rows[busy].v]
          /\ rows' = Set(busy, "st", "done") /\ busy' = 0
          /\ UNCHANGED <<mirror, last, rejected, signedIn>>
(* no answer, 408, 429, 502, 503, 504: failOutboxRow uncounted; a timeout may *)
(* come after the server applied                                             *)
SendTransient == /\ busy > 0
                 /\ \E applied \in BOOLEAN :
                      server' = IF applied THEN [server EXCEPT ![rows[busy].e] = rows[busy].v] ELSE server
                 /\ LET a == IF ParkOnTransient /\ rows[busy].att < MaxAttempts
                           THEN rows[busy].att + 1 ELSE rows[busy].att
                    IN rows' = [rows EXCEPT ![busy] =
                                  [e |-> @.e, v |-> @.v, att |-> a, open |-> FALSE,
                                   st |-> IF ParkOnTransient /\ a >= MaxAttempts THEN "parked" ELSE "failed"]]
                 /\ busy' = 0
                 /\ UNCHANGED <<mirror, last, rejected, signedIn>>
(* another 5xx, or an error that is not a network failure: failOutboxRow     *)
(* counts it; at MAX_ATTEMPTS the row is held                                *)
SendServerError == /\ busy > 0 /\ AllowServerError
                   /\ LET a == rows[busy].att + 1
                      IN IF a >= MaxAttempts
                         THEN IF DropAtCap
                              THEN /\ rows' = Set(busy, "st", "dropped")
                                   /\ mirror' = Revert(busy)
                              ELSE /\ rows' = [rows EXCEPT ![busy] =
                                                  [e |-> @.e, v |-> @.v, att |-> MaxAttempts, open |-> FALSE,
                                                   st |-> "held"]]
                                   /\ UNCHANGED mirror
                         ELSE /\ rows' = [rows EXCEPT ![busy] =
                                             [e |-> @.e, v |-> @.v, att |-> a, open |-> FALSE, st |-> "failed"]]
                              /\ UNCHANGED mirror
                   /\ busy' = 0
                   /\ UNCHANGED <<server, last, rejected, signedIn>>
(* isPermanent 4xx: dropOutboxRow + toast                                    *)
SendReject == /\ busy > 0 /\ AllowReject
              /\ rows' = Set(busy, "st", "dropped") /\ busy' = 0
              /\ rejected' = [rejected EXCEPT ![rows[busy].e] = TRUE]
              /\ mirror' = Revert(busy)
              /\ UNCHANGED <<server, last, signedIn>>
(* 401 with sessionEnded: releaseOutboxRow and break, or a drop before #3177 *)
SendSignedOut == /\ busy > 0 /\ SignOut /\ signedIn
                 /\ rows' = Set(busy, "st", IF KeepOnSignOut THEN "pending" ELSE "dropped")
                 /\ busy' = 0 /\ signedIn' = FALSE
                 /\ UNCHANGED <<server, mirror, last, rejected>>
SignIn == /\ ~signedIn /\ signedIn' = TRUE
          /\ UNCHANGED <<rows, server, mirror, last, busy, rejected>>
(* the backoff window next_attempt_at passes *)
Window == \E i \in Ids : /\ rows[i].st = "failed" /\ ~rows[i].open
                         /\ rows' = Set(i, "open", TRUE)
                         /\ UNCHANGED <<server, mirror, last, busy, rejected, signedIn>>
(* Retry in Sync status or the app start: retryParkedOutbox makes the row    *)
(* claimable once with MAX_ATTEMPTS - 1 counted attempts                     *)
Retry == \E i \in Ids : /\ Held(i)
                        /\ rows' = [rows EXCEPT ![i] = [e |-> @.e, v |-> @.v, att |-> MaxAttempts - 1,
                                                        open |-> TRUE, st |-> "failed"]]
                        /\ UNCHANGED <<server, mirror, last, busy, rejected, signedIn>>
(* Discard in Sync status: discardParkedOutbox deletes every held row, then  *)
(* restores each of their photos, then deletes the unused base copies        *)
HeldIds == {i \in Ids : Held(i)}
FirstHeld == CHOOSE i \in HeldIds : \A j \in HeldIds : i <= j
Restored(e) == /\ \E i \in HeldIds : rows[i].e = e
               /\ SettleOnce \/ rows[FirstHeld].e = e
               /\ ~\E j \in Ids : j \notin HeldIds /\ Live(j) /\ rows[j].e = e
Discard == /\ HeldIds # {}
           /\ rows' = [i \in Ids |-> IF Held(i) THEN [rows[i] EXCEPT !.st = "dropped"] ELSE rows[i]]
           /\ rejected' = [e \in Entities |-> rejected[e] \/ \E i \in HeldIds : rows[i].e = e]
           /\ mirror' = [e \in Entities |-> IF RevertOnDrop /\ Restored(e) THEN server[e] ELSE mirror[e]]
           /\ UNCHANGED <<server, last, busy, signedIn>>
Next == (\E e \in Entities, v \in Vals : Edit(e, v)) \/ Claim \/ SendOk \/ SendTransient
        \/ SendServerError \/ SendReject \/ Window \/ SendSignedOut \/ SignIn \/ Retry \/ Discard
Spec == Init /\ [][Next]_vars
Quiescent == busy = 0 /\ \A i \in Ids : ~Live(i)
IntentKept == Quiescent => \A e \in Entities : ~rejected[e] => server[e] = last[e]
MirrorTruth == Quiescent => mirror = server
Claimable == \A i \in Ids : rows[i].st = "failed" => rows[i].att < MaxAttempts
HeldKeepsIntent == \A e \in Entities : (\E i \in Ids : Held(i) /\ rows[i].e = e) => mirror[e] = last[e]
NothingGivenUp == \A i \in Ids : rows[i].st \notin {"parked", "held", "dropped"}
HeldBlocksOnlyItsEntity == (busy = 0 /\ signedIn /\ \E i \in Ids : Walkable(i)) => \E k \in Ids : Picked(k)
=============================================================================
