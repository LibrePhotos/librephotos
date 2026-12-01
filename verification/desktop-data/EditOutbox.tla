----------------------------- MODULE EditOutbox -----------------------------
(* The desktop's server edit outbox (kind desktop_photo_edit) across account *)
(* switches.  An account is a server and a user id; one photo field per      *)
(* account is enough.  An entry is <<made for, recorded>>: the account it was *)
(* made with, and the account its payload names (Nobody for an entry an      *)
(* older version queued: it recorded only the user id).                       *)
(* Code (apps/desktop/src/edits/serverSync.ts, packages/local-db outbox.ts):  *)
(*  Adopt   startEditSync -> adoptLegacyEdits, once (app_meta marker), after  *)
(*          loadSession: an old entry of the stored account's user id gets    *)
(*          that account's server; every other old entry stays parked         *)
(*          (rejected, shown with Discard), never claimed                     *)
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
(* Upgrade picks the old entries the update finds: "none", "same" (made with  *)
(* the stored account), "otherUser" (another user id, on either server) or    *)
(* "sameUidOtherServer" (the same user id on the other server).               *)
EXTENDS Naturals, Sequences
CONSTANTS Servers, Uids, MaxEdits, MaxSwitches, PerAccountClaim, SameServer, Guard, Upgrade

Accounts == Servers \X Uids
Nobody == <<"none", 0>>
S1 == CHOOSE s \in Servers : TRUE
S2 == CHOOSE s \in Servers \ {S1} : TRUE
U1 == CHOOSE u \in Uids : TRUE
U2 == CHOOSE u \in Uids \ {U1} : TRUE
Stored == <<S1, U1>>
Old(a) == <<a, Nobody>>
OldEntries == CASE Upgrade = "same" -> <<Old(Stored)>>
             [] Upgrade = "otherUser" -> <<Old(<<S1, U2>>), Old(<<S2, U2>>)>>
             [] Upgrade = "sameUidOtherServer" -> <<Old(<<S2, U1>>)>>
             [] OTHER -> <<>>

VARIABLES q, at, busy, checked, edits, switches, sent, adopted
vars == <<q, at, busy, checked, edits, switches, sent, adopted>>

TypeOK == /\ q \in Seq(Accounts \X (Accounts \cup {Nobody})) /\ at \in Accounts \cup {Nobody}
          /\ busy \in 0..(MaxEdits + 2) /\ checked \in BOOLEAN /\ edits \in 0..MaxEdits
          /\ switches \in 0..MaxSwitches /\ sent \subseteq (Accounts \X Accounts) /\ adopted \in BOOLEAN

Init == /\ q = OldEntries
        /\ at \in (IF Upgrade = "none" THEN Accounts ELSE {Stored})
        /\ busy = 0 /\ checked = FALSE /\ edits = 0 /\ switches = 0 /\ sent = {}
        /\ adopted = (Upgrade = "none")

Rest(i) == [j \in 1..(Len(q) - 1) |-> IF j < i THEN q[j] ELSE q[j + 1]]
Keyed(a) == SelectSeq(q, LAMBDA x : x[2] # a)
Matches(e) == e[2] # Nobody /\ e[2][2] = at[2] /\ (SameServer => e[2][1] = at[1])

Adopt == /\ ~adopted /\ adopted' = TRUE
         /\ q' = [i \in 1..Len(q) |-> IF q[i][2] = Nobody /\ at # Nobody /\ q[i][1][2] = at[2]
                                       THEN <<q[i][1], at>> ELSE q[i]]
         /\ UNCHANGED <<at, busy, checked, edits, switches, sent>>

Edit == /\ adopted /\ at # Nobody /\ edits < MaxEdits /\ busy = 0
        /\ q' = Append(Keyed(at), <<at, at>>) /\ edits' = edits + 1
        /\ UNCHANGED <<at, busy, checked, switches, sent, adopted>>

Eligible(i) == PerAccountClaim => Matches(q[i])
Claim == /\ adopted /\ busy = 0 /\ at # Nobody
         /\ \E i \in 1..Len(q) : /\ q[i][2] # Nobody
                                 /\ Eligible(i)
                                 /\ \A j \in 1..(i - 1) : q[j][2] = Nobody \/ ~Eligible(j)
                                 /\ busy' = i
         /\ UNCHANGED <<q, at, checked, edits, switches, sent, adopted>>
Check == /\ busy > 0 /\ ~checked
         /\ IF Matches(q[busy]) THEN checked' = TRUE /\ UNCHANGED busy ELSE busy' = 0 /\ UNCHANGED checked
         /\ UNCHANGED <<q, at, edits, switches, sent, adopted>>
Send == /\ busy > 0 /\ checked /\ at # Nobody
        /\ Guard => q[busy][2] = at
        /\ sent' = sent \cup {<<q[busy][1], at>>}
        /\ q' = Rest(busy) /\ busy' = 0 /\ checked' = FALSE
        /\ UNCHANGED <<at, edits, switches, adopted>>
Bounce == /\ busy > 0 /\ checked /\ (at = Nobody \/ (Guard /\ q[busy][2] # at))
          /\ busy' = 0 /\ checked' = FALSE
          /\ UNCHANGED <<q, at, edits, switches, sent, adopted>>
Switch == /\ adopted /\ switches < MaxSwitches
          /\ \E a \in (Accounts \cup {Nobody}) \ {at} : at' = a
          /\ switches' = switches + 1
          /\ UNCHANGED <<q, busy, checked, edits, sent, adopted>>

Next == Adopt \/ Edit \/ Claim \/ Check \/ Send \/ Bounce \/ Switch
Spec == Init /\ [][Next]_vars /\ WF_vars(Adopt) /\ WF_vars(Claim) /\ WF_vars(Check) /\ WF_vars(Send) /\ WF_vars(Bounce)

SentToItsAccount == \A s \in sent : s[1] = s[2]
MineSent == <>[](at # Nobody => \A i \in 1..Len(q) : q[i][2] # at)
OldOfStoredSent == (Upgrade = "same") => (<>[](at = Stored) => <>(\E s \in sent : s[1] = Stored))
=============================================================================
