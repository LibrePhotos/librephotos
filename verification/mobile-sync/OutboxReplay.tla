---------------------------- MODULE OutboxReplay ----------------------------
(* Offline outbox replay for one photo flag (favorite) on the phone.          *)
(* Code: apps/mobile/src/mutations/actions.ts mutate() (mirror write + outbox *)
(* row in one db.batch), apps/mobile/src/mutations/outbox.ts nextOutboxRow,   *)
(* markInflight, failOutboxRow, dropOutboxRow, deleteOutboxRow, and           *)
(* apps/mobile/src/sync/outbox/replay.ts drainOutbox (one replay worker).     *)
(* HeadOfLine:      a failed row in its backoff window blocks later rows      *)
(*                  (nextOutboxRow looks only at the oldest live row)         *)
(* ParkOnTransient: before 1.8.0, a network failure counted toward            *)
(*                  MAX_ATTEMPTS and parked the row; since 1.8.0 it is kept   *)
(*                  without counting                                         *)
(* RevertOnDrop:    a drop puts the server value back in the mirror           *)
(*                  (settlePhotoEditsSql restores photo_edit_base)            *)
(* AllowReject:     the server may answer 4xx, or 5xx until MAX_ATTEMPTS      *)
(* SignOut:         a replay may be answered 401 with the session ended      *)
(* KeepOnSignOut:   code (#3177), releaseOutboxRow puts that row back without *)
(*                  counting an attempt and the pass stops until the next    *)
(*                  sign-in; FALSE drops it like any 4xx                     *)
EXTENDS Naturals, Sequences
CONSTANTS MaxEdits, MaxAttempts, HeadOfLine, ParkOnTransient, RevertOnDrop, AllowReject,
          SignOut, KeepOnSignOut
VARIABLES rows, server, mirror, last, busy, rejected, signedIn
vars == <<rows, server, mirror, last, busy, rejected, signedIn>>
Vals == {0, 1}
States == {"pending", "inflight", "failed", "parked", "done", "dropped"}
Row == [v : Vals, st : States, att : 0..MaxAttempts, open : BOOLEAN]
TypeOK == /\ rows \in Seq(Row) /\ Len(rows) <= MaxEdits
          /\ server \in Vals /\ mirror \in Vals /\ last \in Vals
          /\ busy \in 0..MaxEdits /\ rejected \in BOOLEAN /\ signedIn \in BOOLEAN
Init == /\ rows = <<>> /\ server = 0 /\ mirror = 0 /\ last = 0
        /\ busy = 0 /\ rejected = FALSE /\ signedIn = TRUE
Live(i) == rows[i].st \in {"pending", "inflight", "failed"}
Eligible(i) == \/ rows[i].st = "pending"
               \/ rows[i].st = "failed" /\ rows[i].att < MaxAttempts /\ rows[i].open
Picked(i) == IF HeadOfLine
             THEN /\ Eligible(i)
                  /\ \A j \in 1..Len(rows) : Live(j) => i <= j
             ELSE /\ Eligible(i)
                  /\ \A j \in 1..Len(rows) : Eligible(j) => i <= j
Set(i, f, x) == [rows EXCEPT ![i] = [@ EXCEPT ![f] = x]]
(* favoritePhotos: UPDATE remote_photo + INSERT outbox in one db.batch *)
Edit(v) == /\ Len(rows) < MaxEdits
           /\ rows' = Append(rows, [v |-> v, st |-> "pending", att |-> 0, open |-> TRUE])
           /\ mirror' = v /\ last' = v
           /\ UNCHANGED <<server, busy, rejected, signedIn>>
(* nextOutboxRow (SELECT ... ORDER BY id LIMIT 1) then markInflight *)
Claim == /\ busy = 0 /\ signedIn
         /\ \E i \in 1..Len(rows) : /\ Picked(i)
                                    /\ rows' = Set(i, "st", "inflight") /\ busy' = i
         /\ UNCHANGED <<server, mirror, last, rejected, signedIn>>
(* execRow succeeded, deleteOutboxRow *)
SendOk == /\ busy > 0
          /\ server' = rows[busy].v
          /\ rows' = Set(busy, "st", "done") /\ busy' = 0
          /\ UNCHANGED <<mirror, last, rejected, signedIn>>
(* network error, no answer: failOutboxRow; a timeout may come after the     *)
(* server applied                                                            *)
SendTransient == /\ busy > 0
                 /\ \E applied \in BOOLEAN :
                      server' = IF applied THEN rows[busy].v ELSE server
                 /\ LET a == IF ParkOnTransient /\ rows[busy].att < MaxAttempts
                           THEN rows[busy].att + 1 ELSE rows[busy].att
                    IN rows' = [rows EXCEPT ![busy] =
                                  [v |-> @.v, att |-> a, open |-> FALSE,
                                   st |-> IF ParkOnTransient /\ a >= MaxAttempts THEN "parked" ELSE "failed"]]
                 /\ busy' = 0
                 /\ UNCHANGED <<mirror, last, rejected, signedIn>>
Revert(i) == IF RevertOnDrop /\ ~\E j \in 1..Len(rows) : j # i /\ Live(j) THEN server ELSE mirror
(* a 5xx answer: failOutboxRow counts it; at MAX_ATTEMPTS drainOutbox drops   *)
(* the row like a 4xx                                                        *)
SendServerError == /\ busy > 0 /\ AllowReject
                   /\ LET a == rows[busy].att + 1
                      IN IF a >= MaxAttempts
                         THEN /\ rows' = Set(busy, "st", "dropped") /\ rejected' = TRUE
                              /\ mirror' = Revert(busy)
                         ELSE /\ rows' = [rows EXCEPT ![busy] =
                                             [v |-> @.v, att |-> a, open |-> FALSE, st |-> "failed"]]
                              /\ UNCHANGED <<mirror, rejected>>
                   /\ busy' = 0
                   /\ UNCHANGED <<server, last, signedIn>>
(* isPermanent 4xx: dropOutboxRow + toast                                    *)
SendReject == /\ busy > 0 /\ AllowReject
              /\ rows' = Set(busy, "st", "dropped") /\ busy' = 0 /\ rejected' = TRUE
              /\ mirror' = Revert(busy)
              /\ UNCHANGED <<server, last, signedIn>>
(* 401 with sessionEnded: releaseOutboxRow and break, or a drop before #3177 *)
SendSignedOut == /\ busy > 0 /\ SignOut /\ signedIn
                 /\ rows' = Set(busy, "st", IF KeepOnSignOut THEN "pending" ELSE "dropped")
                 /\ busy' = 0 /\ signedIn' = FALSE
                 /\ UNCHANGED <<server, mirror, last, rejected>>
(* the same account signs in again *)
SignIn == /\ ~signedIn /\ signedIn' = TRUE
          /\ UNCHANGED <<rows, server, mirror, last, busy, rejected>>
(* the backoff window next_attempt_at passes *)
Window == \E i \in 1..Len(rows) : /\ rows[i].st = "failed" /\ ~rows[i].open
                                 /\ rows' = Set(i, "open", TRUE)
                                 /\ UNCHANGED <<server, mirror, last, busy, rejected, signedIn>>
Next == (\E v \in Vals : Edit(v)) \/ Claim \/ SendOk \/ SendTransient \/ SendServerError \/ SendReject \/ Window
        \/ SendSignedOut \/ SignIn
Spec == Init /\ [][Next]_vars
Quiescent == busy = 0 /\ \A i \in 1..Len(rows) : ~Live(i)
IntentKept == (Quiescent /\ ~rejected) => server = last
MirrorTruth == Quiescent => mirror = server
Claimable == \A i \in 1..Len(rows) : rows[i].st = "failed" => rows[i].att < MaxAttempts
=============================================================================
