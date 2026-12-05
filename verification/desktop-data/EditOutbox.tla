----------------------------- MODULE EditOutbox -----------------------------
(* The desktop's server edit outbox (kind desktop_photo_edit) across account *)
(* switches.  An account is a server and a user id; one photo field per      *)
(* account is enough.  An entry is <<made for, recorded>>: the account it was *)
(* made with, and the account its payload names (Nobody for an entry an      *)
(* older version queued: it recorded only the user id).                       *)
(* Code (apps/desktop/src/edits/serverSync.ts, packages/local-db outbox.ts):  *)
(*  Adopt   adoptLegacyEdits, once (app_meta marker), at the first moment a   *)
(*          session is live: an old entry gets the live account's server only *)
(*          if the live account is folder_account, the entry has its user id  *)
(*          and was created at or after folder_account's updated_at (the last *)
(*          account switch); every other old entry stays parked (rejected,    *)
(*          shown with Discard), never claimed.  An entry made with the       *)
(*          stored account is the one made since the switch (AfterSwitch).    *)
(*          The user may sign in to another account before adoption runs:     *)
(*          then nothing is adopted (CheckLive), and old entries stay parked  *)
(*          until Discard, also when the stored account signs in again.       *)
(*          OldOfStoredSent is about adoption made while the stored account   *)
(*          was live (adoptedAs).                                             *)
(*  Edit    queueServerEdit -> enqueueOutboxEntry keyed by server, md5, user  *)
(*          id and field: DELETE pending/failed/rejected of the key, INSERT   *)
(*  Claim   claimOutboxEntry: lowest id that is pending; with PerAccountClaim *)
(*          only entries whose payload names the signed-in server and user    *)
(*          (SameServer) or user alone (not SameServer)                       *)
(*  Check   drain() before 1.8.0: the claimed entry is not the signed-in      *)
(*          account's -> requeueOutboxEntry and stop                          *)
(*  Send    sendEdit + completeOutboxEntry, to the server signed in now; with *)
(*          Guard the per-send client (clientFor) checks that the session is  *)
(*          still the entry's account; with GuardAtFetch in the fetch it      *)
(*          hands the request to, so check and request are one step, else     *)
(*          before the awaits of the token (Guarded, then Send)               *)
(*  Bounce  AccountChanged (or signed out): requeueOutboxEntry, stop          *)
(*  Switch  signOut / signIn as another account, at any time, also while an   *)
(*          entry is in flight; the outbox is kept                            *)
(* Upgrade picks the old entries the update finds: "none", "same" (made with  *)
(* the stored account), "otherUser" (another user id, on either server) or    *)
(* "sameUidOtherServer" (the same user id on the other server).               *)
EXTENDS Naturals, Sequences
CONSTANTS Servers, Uids, MaxEdits, MaxSwitches, PerAccountClaim, SameServer, Guard, GuardAtFetch, Upgrade, CheckLive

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

VARIABLES q, at, busy, checked, guarded, edits, switches, sent, adopted, adoptedAs
vars == <<q, at, busy, checked, guarded, edits, switches, sent, adopted, adoptedAs>>

TypeOK == /\ q \in Seq(Accounts \X (Accounts \cup {Nobody})) /\ at \in Accounts \cup {Nobody}
          /\ busy \in 0..(MaxEdits + 2) /\ checked \in BOOLEAN /\ guarded \in BOOLEAN /\ edits \in 0..MaxEdits
          /\ switches \in 0..MaxSwitches /\ sent \subseteq (Accounts \X Accounts) /\ adopted \in BOOLEAN
          /\ adoptedAs \in Accounts \cup {Nobody}

Init == /\ q = OldEntries
        /\ at \in (IF Upgrade = "none" THEN Accounts ELSE {Stored})
        /\ busy = 0 /\ checked = FALSE /\ guarded = FALSE /\ edits = 0 /\ switches = 0 /\ sent = {}
        /\ adopted = (Upgrade = "none") /\ adoptedAs = Nobody

Rest(i) == [j \in 1..(Len(q) - 1) |-> IF j < i THEN q[j] ELSE q[j + 1]]
Keyed(a) == SelectSeq(q, LAMBDA x : x[2] # a)
Matches(e) == e[2] # Nobody /\ e[2][2] = at[2] /\ (SameServer => e[2][1] = at[1])

AfterSwitch(e) == e[1] = Stored
Adopt == /\ ~adopted /\ at # Nobody /\ adopted' = TRUE /\ adoptedAs' = at
         /\ q' = [i \in 1..Len(q) |-> IF q[i][2] = Nobody /\ (CheckLive => at = Stored) /\ q[i][1][2] = at[2] /\ AfterSwitch(q[i])
                                       THEN <<q[i][1], at>> ELSE q[i]]
         /\ UNCHANGED <<at, busy, checked, guarded, edits, switches, sent>>

Edit == /\ adopted /\ at # Nobody /\ edits < MaxEdits /\ busy = 0
        /\ q' = Append(Keyed(at), <<at, at>>) /\ edits' = edits + 1
        /\ UNCHANGED <<at, busy, checked, guarded, switches, sent, adopted, adoptedAs>>

Eligible(i) == PerAccountClaim => Matches(q[i])
Claim == /\ adopted /\ busy = 0 /\ at # Nobody
         /\ \E i \in 1..Len(q) : /\ q[i][2] # Nobody
                                 /\ Eligible(i)
                                 /\ \A j \in 1..(i - 1) : q[j][2] = Nobody \/ ~Eligible(j)
                                 /\ busy' = i
         /\ UNCHANGED <<q, at, checked, guarded, edits, switches, sent, adopted, adoptedAs>>
Check == /\ busy > 0 /\ ~checked
         /\ IF Matches(q[busy]) THEN checked' = TRUE /\ UNCHANGED busy ELSE busy' = 0 /\ UNCHANGED checked
         /\ UNCHANGED <<q, at, guarded, edits, switches, sent, adopted, adoptedAs>>
Guarded == /\ Guard /\ ~GuardAtFetch /\ busy > 0 /\ checked /\ ~guarded /\ q[busy][2] = at
           /\ guarded' = TRUE
           /\ UNCHANGED <<q, at, busy, checked, edits, switches, sent, adopted, adoptedAs>>
Send == /\ busy > 0 /\ checked /\ at # Nobody
        /\ (Guard /\ GuardAtFetch) => q[busy][2] = at
        /\ (Guard /\ ~GuardAtFetch) => guarded
        /\ sent' = sent \cup {<<q[busy][1], at>>}
        /\ q' = Rest(busy) /\ busy' = 0 /\ checked' = FALSE /\ guarded' = FALSE
        /\ UNCHANGED <<at, edits, switches, adopted, adoptedAs>>
Bounce == /\ busy > 0 /\ checked /\ (at = Nobody \/ (Guard /\ ~guarded /\ q[busy][2] # at))
          /\ busy' = 0 /\ checked' = FALSE /\ guarded' = FALSE
          /\ UNCHANGED <<q, at, edits, switches, sent, adopted, adoptedAs>>
Switch == /\ switches < MaxSwitches
          /\ \E a \in (Accounts \cup {Nobody}) \ {at} : at' = a
          /\ switches' = switches + 1
          /\ UNCHANGED <<q, busy, checked, guarded, edits, sent, adopted, adoptedAs>>

Next == Adopt \/ Edit \/ Claim \/ Check \/ Guarded \/ Send \/ Bounce \/ Switch
Spec == Init /\ [][Next]_vars /\ WF_vars(Adopt) /\ WF_vars(Claim) /\ WF_vars(Check) /\ WF_vars(Guarded) /\ WF_vars(Send) /\ WF_vars(Bounce)

SentToItsAccount == \A s \in sent : s[1] = s[2]
MineSent == <>[](at # Nobody => \A i \in 1..Len(q) : q[i][2] # at)
OldOfStoredSent == (Upgrade = "same") => ((<>[](at = Stored) /\ <>(adoptedAs = Stored)) => <>(\E s \in sent : s[1] = Stored))
=============================================================================
