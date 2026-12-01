----------------------------- MODULE EditOutbox -----------------------------
(* The desktop's server edit outbox (kind desktop_photo_edit) across an       *)
(* account switch.  One photo field per account is enough.                    *)
(* Code (apps/desktop/src/edits/serverSync.ts, packages/local-db outbox.ts):  *)
(*  Edit    queueServerEdit -> enqueueOutboxEntry keyed md5+userId:field:     *)
(*          DELETE pending/failed/rejected of the key, INSERT (outbox.ts:40)  *)
(*  Claim   claimOutboxEntry: lowest id that is pending (outbox.ts:58-69),    *)
(*          not filtered by account                                           *)
(*  Foreign drain(): payload.userId # signedInUser() -> requeue + break       *)
(*          (serverSync.ts:133-136)                                           *)
(*  Send    sendEdit + completeOutboxEntry                                    *)
(*  Switch  signOut / signIn as another account: the outbox is kept           *)
(* PerAccountClaim = TRUE is the fix: claim only entries of the signed-in     *)
(* account (or skip past foreign ones instead of breaking).                   *)
EXTENDS Naturals, Sequences
CONSTANTS Users, MaxEdits, MaxSwitches, PerAccountClaim

VARIABLES q, user, busy, edits, switches
vars == <<q, user, busy, edits, switches>>

TypeOK == /\ q \in Seq(Users) /\ user \in Users \cup {0}
          /\ busy \in 0..MaxEdits /\ edits \in 0..MaxEdits /\ switches \in 0..MaxSwitches

Init == /\ q = <<>> /\ user \in Users /\ busy = 0 /\ edits = 0 /\ switches = 0

Rest(i) == [j \in 1..(Len(q) - 1) |-> IF j < i THEN q[j] ELSE q[j + 1]]
Keyed(u) == SelectSeq(q, LAMBDA x : x # u)

(* savePhotoEdit while signed in: one key per account here *)
Edit == /\ user # 0 /\ edits < MaxEdits /\ busy = 0
        /\ q' = Append(Keyed(user), user) /\ edits' = edits + 1
        /\ UNCHANGED <<user, busy, switches>>

Eligible(i) == PerAccountClaim => q[i] = user
(* claimOutboxEntry: ORDER BY id LIMIT 1 *)
Claim == /\ busy = 0 /\ user # 0
         /\ \E i \in 1..Len(q) : /\ Eligible(i)
                                 /\ \A j \in 1..(i - 1) : ~Eligible(j)
                                 /\ busy' = i
         /\ UNCHANGED <<q, user, edits, switches>>
(* the claimed entry belongs to another account: requeueOutboxEntry, break *)
Foreign == /\ busy > 0 /\ q[busy] # user /\ busy' = 0
           /\ UNCHANGED <<q, user, edits, switches>>
(* sendEdit succeeded: completeOutboxEntry *)
Send == /\ busy > 0 /\ q[busy] = user
        /\ q' = Rest(busy) /\ busy' = 0
        /\ UNCHANGED <<user, edits, switches>>
(* sign out, or sign in as another account; the drain is not running *)
Switch == /\ switches < MaxSwitches /\ busy = 0
          /\ \E u \in (Users \cup {0}) \ {user} : user' = u
          /\ switches' = switches + 1
          /\ UNCHANGED <<q, busy, edits>>

Next == Edit \/ Claim \/ Foreign \/ Send \/ Switch
Spec == Init /\ [][Next]_vars /\ WF_vars(Claim) /\ WF_vars(Foreign) /\ WF_vars(Send)

MineSent == <>[](user # 0 => \A i \in 1..Len(q) : q[i] # user)
=============================================================================
