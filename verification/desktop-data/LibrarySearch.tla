---------------------------- MODULE LibrarySearch ----------------------------
(* The desktop library's search (apps/desktop/src/library/searchState.ts and *)
(* useLibrarySearch.ts):                                                       *)
(* typed words, filters and sort, and account switches, against the debounced  *)
(* local and server searches still in flight.                                  *)
(* Code:                                                                       *)
(*  Type      LibraryView typeQuery / filter, sort or suggestion change: the    *)
(*            request changes, requestKey changes, the effect is due            *)
(*  Switch    sign in to another account or sign out: useServerStatus ->        *)
(*            accountKey() changes; it is part of requestKey (KeyHasAccount)    *)
(*  Start     useLibrarySearch effect: gen.current + 1, the previous effect's   *)
(*            cleanup clears its timers, dispatch "start" (searchReducer keeps  *)
(*            the server results only for the same account: ClearOnSwitch),     *)
(*            then arms the local and server debounce timers                    *)
(*  Fire      a debounce timer fires: librarySearch / serverAnswer starts       *)
(*  Answer    the promise resolves: dispatch "local" / "server", applied only   *)
(*            when action.gen = state.gen (GenCheck)                            *)
(*  Fail      serverAnswer rejects: dispatch "serverFailed", same check         *)
(* GenCheck / ClearOnSwitch / KeyHasAccount = FALSE are mutations.             *)
EXTENDS Naturals, FiniteSets
CONSTANTS Words, Accounts, MaxGen, GenCheck, ClearOnSwitch, KeyHasAccount

Kinds == {"local", "server"}
Req == [kind : Kinds, gen : 1..MaxGen, w : Words, acct : Accounts]
Shown == [gen : 0..MaxGen, w : Words, acct : Accounts]

VARIABLES words, acct, due, gen, reqW, stateGen, stateAcct, armed, inflight, localShown, serverShown, localBusy, serverBusy
vars == <<words, acct, due, gen, reqW, stateGen, stateAcct, armed, inflight, localShown, serverShown, localBusy, serverBusy>>

TypeOK == /\ words \in Words /\ acct \in Accounts /\ due \in BOOLEAN
          /\ gen \in 0..MaxGen /\ reqW \in Words /\ stateGen \in 0..MaxGen /\ stateAcct \in Accounts
          /\ armed \subseteq Kinds /\ inflight \subseteq Req
          /\ localShown \subseteq Shown /\ Cardinality(localShown) <= 1
          /\ serverShown \subseteq Shown /\ Cardinality(serverShown) <= 1
          /\ localBusy \in BOOLEAN /\ serverBusy \in BOOLEAN

Init == /\ words \in Words /\ acct \in Accounts /\ due = TRUE
        /\ gen = 0 /\ reqW = words /\ stateGen = 0 /\ stateAcct = acct
        /\ armed = {} /\ inflight = {}
        /\ localShown = {} /\ serverShown = {}
        /\ localBusy = FALSE /\ serverBusy = FALSE

Type(w) == /\ gen < MaxGen /\ w # words
           /\ words' = w /\ due' = TRUE
           /\ UNCHANGED <<acct, gen, reqW, stateGen, stateAcct, armed, inflight, localShown, serverShown, localBusy, serverBusy>>

Switch(a) == /\ gen < MaxGen /\ a # acct
             /\ acct' = a /\ due' = IF KeyHasAccount THEN TRUE ELSE due
             /\ UNCHANGED <<words, gen, reqW, stateGen, stateAcct, armed, inflight, localShown, serverShown, localBusy, serverBusy>>

Start == /\ due /\ gen < MaxGen
         /\ due' = FALSE /\ gen' = gen + 1 /\ reqW' = words /\ stateGen' = gen + 1 /\ stateAcct' = acct
         /\ armed' = Kinds
         /\ serverShown' = IF ClearOnSwitch /\ stateAcct # acct THEN {} ELSE serverShown
         /\ localBusy' = TRUE /\ serverBusy' = TRUE
         /\ UNCHANGED <<words, acct, inflight, localShown>>

Fire(k) == /\ k \in armed
           /\ armed' = armed \ {k}
           /\ inflight' = inflight \cup {[kind |-> k, gen |-> gen, w |-> reqW, acct |-> stateAcct]}
           /\ UNCHANGED <<words, acct, due, gen, reqW, stateGen, stateAcct, localShown, serverShown, localBusy, serverBusy>>

Applies(r) == ~GenCheck \/ r.gen = stateGen

Answer(r) == /\ r \in inflight
             /\ inflight' = inflight \ {r}
             /\ IF Applies(r)
                THEN IF r.kind = "local"
                     THEN /\ localShown' = {[gen |-> r.gen, w |-> r.w, acct |-> r.acct]} /\ localBusy' = FALSE
                          /\ UNCHANGED <<serverShown, serverBusy>>
                     ELSE /\ serverShown' = {[gen |-> r.gen, w |-> r.w, acct |-> r.acct]} /\ serverBusy' = FALSE
                          /\ UNCHANGED <<localShown, localBusy>>
                ELSE UNCHANGED <<localShown, serverShown, localBusy, serverBusy>>
             /\ UNCHANGED <<words, acct, due, gen, reqW, stateGen, stateAcct, armed>>

Fail(r) == /\ r \in inflight /\ r.kind = "server"
           /\ inflight' = inflight \ {r}
           /\ IF Applies(r)
              THEN serverShown' = {} /\ serverBusy' = FALSE
              ELSE UNCHANGED <<serverShown, serverBusy>>
           /\ UNCHANGED <<words, acct, due, gen, reqW, stateGen, stateAcct, armed, localShown, localBusy>>

Next == \/ \E w \in Words : Type(w)
        \/ \E a \in Accounts : Switch(a)
        \/ Start
        \/ \E k \in Kinds : Fire(k)
        \/ \E r \in inflight : Answer(r) \/ Fail(r)
Spec == Init /\ [][Next]_vars

Settled == ~due
ServerForAccount == Settled => \A s \in serverShown : s.acct = acct
LocalIsLatest == Settled /\ ~localBusy => \A s \in localShown : s.gen = gen /\ s.w = words
ServerIsLatest == Settled /\ ~serverBusy => \A s \in serverShown : s.gen = gen /\ s.w = words /\ s.acct = acct
=============================================================================
