---------------------------- MODULE SharingShown ----------------------------
(* Whether the web app shows sharing to the owner of the Windows or Mac app   *)
(* (apps/backend/api/sharing/audience.py shows_sharing, read by the pages     *)
(* with the profile, apps/frontend/src/components/sharing/useShowsSharing.ts).*)
(*  Open, Close : "Open it for other devices", "Only this computer again"     *)
(*                (useSaveOtherDevicesMutation asks for everything again).     *)
(*  Join, Leave : another account is made or deleted (useSignUpMutation,      *)
(*                useDeleteUserMutation).                                      *)
(*  Publish     : a public link, photo or profile. Only where sharing shows.  *)
(*  Withdraw    : the last of them ends. Only where sharing shows.            *)
(*  ReadOpen, ReadPeople, ReadPublic : the three questions of shows_sharing,  *)
(*                each its own query, for the tab that asked.                 *)
(*  Refresh     : a tab asks again by itself (a focus, a page that opens).    *)
(* A tab that changes something drops the answer on its way and asks again.   *)
(* The other tab is stale until its next Refresh.                             *)
(* Mutations: Rule = "address" looks at the address alone, "people" also at   *)
(* the accounts but not at what is public. AsksAgain = FALSE: a new account   *)
(* does not ask for the profile again (the hooks before this model).          *)
EXTENDS Naturals
CONSTANTS Tabs, MaxChanges, Rule, AsksAgain
VARIABLES open, people, public, shown, step, seen, stale, changes
vars == <<open, people, public, shown, step, seen, stale, changes>>

TypeOK == /\ open \in BOOLEAN /\ people \in BOOLEAN /\ public \in BOOLEAN
          /\ shown \in [Tabs -> BOOLEAN] /\ step \in [Tabs -> 0..3]
          /\ seen \in [Tabs -> BOOLEAN] /\ stale \in [Tabs -> BOOLEAN]
          /\ changes \in 0..MaxChanges

Useful == open \/ people \/ public

Init == /\ open = FALSE /\ people = FALSE /\ public = FALSE
        /\ shown = [t \in Tabs |-> FALSE] /\ step = [t \in Tabs |-> 1]
        /\ seen = [t \in Tabs |-> FALSE] /\ stale = [t \in Tabs |-> FALSE]
        /\ changes = 0

Changed(t, asks) ==
    /\ changes < MaxChanges /\ changes' = changes + 1
    /\ step' = [step EXCEPT ![t] = IF asks THEN 1 ELSE @]
    /\ seen' = [seen EXCEPT ![t] = IF asks THEN FALSE ELSE @]
    /\ stale' = [u \in Tabs |-> u # t \/ (~asks /\ stale[t])]
    /\ UNCHANGED shown

Open(t) == ~open /\ open' = TRUE /\ Changed(t, TRUE) /\ UNCHANGED <<people, public>>
Close(t) == open /\ open' = FALSE /\ Changed(t, TRUE) /\ UNCHANGED <<people, public>>
Join(t) == ~people /\ people' = TRUE /\ Changed(t, AsksAgain) /\ UNCHANGED <<open, public>>
Leave(t) == people /\ people' = FALSE /\ Changed(t, AsksAgain) /\ UNCHANGED <<open, public>>

Elsewhere(t) ==
    /\ changes < MaxChanges /\ changes' = changes + 1
    /\ stale' = [u \in Tabs |-> TRUE]
    /\ UNCHANGED <<open, people, shown, step, seen>>
Publish(t) == shown[t] /\ ~public /\ public' = TRUE /\ Elsewhere(t)
Withdraw(t) == shown[t] /\ public /\ public' = FALSE /\ Elsewhere(t)

Answers(t, now, next) ==
    /\ seen' = [seen EXCEPT ![t] = @ \/ now]
    /\ step' = [step EXCEPT ![t] = next]
    /\ UNCHANGED <<open, people, public, stale, changes>>
ReadOpen(t) == step[t] = 1 /\ Answers(t, open, 2) /\ UNCHANGED shown
ReadPeople(t) == step[t] = 2 /\ Answers(t, people /\ Rule # "address", 3) /\ UNCHANGED shown
ReadPublic(t) == /\ step[t] = 3 /\ Answers(t, public /\ Rule = "all", 0)
                 /\ shown' = [shown EXCEPT ![t] = seen'[t]]
Refresh(t) == /\ step[t] = 0 /\ stale[t]
              /\ step' = [step EXCEPT ![t] = 1] /\ seen' = [seen EXCEPT ![t] = FALSE]
              /\ stale' = [stale EXCEPT ![t] = FALSE]
              /\ UNCHANGED <<open, people, public, shown, changes>>

Next == \E t \in Tabs :
    \/ Open(t) \/ Close(t) \/ Join(t) \/ Leave(t) \/ Publish(t) \/ Withdraw(t)
    \/ ReadOpen(t) \/ ReadPeople(t) \/ ReadPublic(t) \/ Refresh(t)
Spec == /\ Init /\ [][Next]_vars
        /\ \A t \in Tabs : /\ WF_vars(ReadOpen(t)) /\ WF_vars(ReadPeople(t))
                           /\ WF_vars(ReadPublic(t)) /\ WF_vars(Refresh(t))

(* A tab that has its answer and missed nothing shows sharing exactly while   *)
(* it leads somewhere: never an empty page, never a link nobody can revoke.   *)
RightOnceAnswered == \A t \in Tabs : step[t] = 0 /\ ~stale[t] => shown[t] = Useful
(* Every tab gets there by itself.                                            *)
Settles == \A t \in Tabs : /\ []<>(shown[t] \/ ~Useful)
                           /\ []<>(~shown[t] \/ Useful)
=============================================================================
