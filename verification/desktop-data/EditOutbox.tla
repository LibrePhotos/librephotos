----------------------------- MODULE EditOutbox -----------------------------
(* The desktop's server edit outbox (kind desktop_photo_edit) across account *)
(* switches.  An account is a server and a user id; one photo field per      *)
(* account is enough.                                                         *)
(* Code (apps/desktop/src/edits/serverSync.ts, packages/local-db outbox.ts):  *)
(*  Edit    queueServerEdit -> enqueueOutboxEntry keyed by server, md5, user  *)
(*          id and field: DELETE pending/failed/rejected of the key, INSERT   *)
(*  Claim   claimOutboxEntry: lowest id that is pending; with PerAccountClaim *)
(*          only entries whose payload names the signed-in server and user    *)
(*          (SameServer) or user alone (not SameServer)                       *)
(*  Check   drain() before 1.8.0: the claimed entry is not the signed-in      *)
(*          account's -> requeueOutboxEntry and stop                          *)
(*  Send    sendEdit + completeOutboxEntry, to the server signed in now; with *)
(*          Guard every request checks the session is still the entry's       *)
(*          account (asAccount)                                               *)
(*  Bounce  AccountChanged (or signed out): requeueOutboxEntry, stop          *)
(*  Switch  signOut / signIn as another account, at any time, also while an   *)
(*          entry is in flight; the outbox is kept                            *)
EXTENDS Naturals, Sequences
CONSTANTS Servers, Uids, MaxEdits, MaxSwitches, PerAccountClaim, SameServer, Guard

Accounts == Servers \X Uids
Nobody == <<"none", 0>>

VARIABLES q, at, busy, checked, edits, switches, sent
vars == <<q, at, busy, checked, edits, switches, sent>>

TypeOK == /\ q \in Seq(Accounts) /\ at \in Accounts \cup {Nobody}
          /\ busy \in 0..MaxEdits /\ checked \in BOOLEAN /\ edits \in 0..MaxEdits /\ switches \in 0..MaxSwitches
          /\ sent \subseteq (Accounts \X Accounts)

Init == /\ q = <<>> /\ at \in Accounts /\ busy = 0 /\ checked = FALSE /\ edits = 0 /\ switches = 0 /\ sent = {}

Rest(i) == [j \in 1..(Len(q) - 1) |-> IF j < i THEN q[j] ELSE q[j + 1]]
Keyed(a) == SelectSeq(q, LAMBDA x : x # a)
Matches(e) == e[2] = at[2] /\ (SameServer => e[1] = at[1])

Edit == /\ at # Nobody /\ edits < MaxEdits /\ busy = 0
        /\ q' = Append(Keyed(at), at) /\ edits' = edits + 1
        /\ UNCHANGED <<at, busy, checked, switches, sent>>

Eligible(i) == PerAccountClaim => Matches(q[i])
Claim == /\ busy = 0 /\ at # Nobody
         /\ \E i \in 1..Len(q) : /\ Eligible(i)
                                 /\ \A j \in 1..(i - 1) : ~Eligible(j)
                                 /\ busy' = i
         /\ UNCHANGED <<q, at, checked, edits, switches, sent>>
Check == /\ busy > 0 /\ ~checked
         /\ IF Matches(q[busy]) THEN checked' = TRUE /\ UNCHANGED busy ELSE busy' = 0 /\ UNCHANGED checked
         /\ UNCHANGED <<q, at, edits, switches, sent>>
Send == /\ busy > 0 /\ checked /\ at # Nobody
        /\ Guard => q[busy] = at
        /\ sent' = sent \cup {<<q[busy], at>>}
        /\ q' = Rest(busy) /\ busy' = 0 /\ checked' = FALSE
        /\ UNCHANGED <<at, edits, switches>>
Bounce == /\ busy > 0 /\ checked /\ (at = Nobody \/ (Guard /\ q[busy] # at))
          /\ busy' = 0 /\ checked' = FALSE
          /\ UNCHANGED <<q, at, edits, switches, sent>>
Switch == /\ switches < MaxSwitches
          /\ \E a \in (Accounts \cup {Nobody}) \ {at} : at' = a
          /\ switches' = switches + 1
          /\ UNCHANGED <<q, busy, checked, edits, sent>>

Next == Edit \/ Claim \/ Check \/ Send \/ Bounce \/ Switch
Spec == Init /\ [][Next]_vars /\ WF_vars(Claim) /\ WF_vars(Check) /\ WF_vars(Send) /\ WF_vars(Bounce)

SentToItsAccount == \A s \in sent : s[1] = s[2]
MineSent == <>[](at # Nobody => \A i \in 1..Len(q) : q[i] # at)
=============================================================================
