---------------------------- MODULE LibrarySearch ----------------------------
(* The desktop library's search (apps/desktop/src/library/searchState.ts and *)
(* useLibrarySearch.ts):                                                       *)
(* typed words, filters and sort, and account switches, against the debounced  *)
(* local and server searches still in flight.                                  *)
(* Code:                                                                       *)
(*  Type      LibraryView typeQuery / filter, sort or suggestion change: the    *)
(*            request changes, requestKey changes, the effect is due (every   *)
(*            filter is in requestKey: filtersKey reads FILTER_KEY_PARTS, one  *)
(*            entry per SearchFilters key, so a filter cannot be left out). A  *)
(*            request is Empty (nothing to search: reset), or searches both,   *)
(*            only this computer (a folder: searchesServer is false) or only   *)
(*            the server (people or an opened result: searchesLocally false)   *)
(*  Switch    sign in to another account or sign out (NoAccount):              *)
(*            useAccountKey changes; it is part of requestKey (KeyHasAccount)   *)
(*  Start     useLibrarySearch effect: gen.current + 1, the previous effect's   *)
(*            cleanup clears its timers, then dispatch "reset" for an empty    *)
(*            request (ResetClears) or "start" (searchReducer keeps the server *)
(*            results only for the same account: ClearOnSwitch; shows no local *)
(*            results when localOn is false: LocalOffClears), then arms the    *)
(*            debounce timers of the searches that are on (ServerNeedsAccount: *)
(*            the server one only when signed in)                              *)
(*  Fire      a debounce timer fires: librarySearch / serverAnswer starts       *)
(*  Answer    the promise resolves: dispatch "local" / "server", applied only   *)
(*            when action.gen = state.gen (GenCheck)                            *)
(*  Fail      serverAnswer rejects: dispatch "serverFailed", same check         *)
(* GenCheck, ClearOnSwitch, KeyHasAccount, ResetClears, LocalOffClears and     *)
(* ServerNeedsAccount = FALSE are mutations.                                   *)
EXTENDS Naturals, FiniteSets
CONSTANTS Words, Empty, Accounts, NoAccount, MaxGen,
          GenCheck, ClearOnSwitch, KeyHasAccount, ResetClears, LocalOffClears, ServerNeedsAccount

Kinds == {"local", "server"}
Modes == {"both", "local", "server"}
AllWords == Words \cup {Empty}
AllAccounts == Accounts \cup {NoAccount}
Req == [kind : Kinds, gen : 1..MaxGen, w : AllWords, acct : AllAccounts]
Shown == [gen : 0..MaxGen, w : AllWords, acct : AllAccounts]

VARIABLES words, mode, acct, due, gen, reqW, stateGen, stateAcct, armed, inflight, localShown, serverShown, localBusy, serverBusy
vars == <<words, mode, acct, due, gen, reqW, stateGen, stateAcct, armed, inflight, localShown, serverShown, localBusy, serverBusy>>

TypeOK == /\ words \in AllWords /\ mode \in Modes /\ acct \in AllAccounts /\ due \in BOOLEAN
          /\ gen \in 0..MaxGen /\ reqW \in AllWords /\ stateGen \in 0..MaxGen /\ stateAcct \in AllAccounts
          /\ armed \subseteq Kinds /\ inflight \subseteq Req
          /\ localShown \subseteq Shown /\ Cardinality(localShown) <= 1
          /\ serverShown \subseteq Shown /\ Cardinality(serverShown) <= 1
          /\ localBusy \in BOOLEAN /\ serverBusy \in BOOLEAN

Init == /\ words \in AllWords /\ mode \in Modes /\ acct \in AllAccounts /\ due = TRUE
        /\ gen = 0 /\ reqW = words /\ stateGen = 0 /\ stateAcct = acct
        /\ armed = {} /\ inflight = {}
        /\ localShown = {} /\ serverShown = {}
        /\ localBusy = FALSE /\ serverBusy = FALSE

Type(w, m) == /\ gen < MaxGen /\ <<w, m>> # <<words, mode>>
              /\ words' = w /\ mode' = m /\ due' = TRUE
              /\ UNCHANGED <<acct, gen, reqW, stateGen, stateAcct, armed, inflight, localShown, serverShown, localBusy, serverBusy>>

Switch(a) == /\ gen < MaxGen /\ a # acct
             /\ acct' = a /\ due' = IF KeyHasAccount THEN TRUE ELSE due
             /\ UNCHANGED <<words, mode, gen, reqW, stateGen, stateAcct, armed, inflight, localShown, serverShown, localBusy, serverBusy>>

LocalOn == mode # "server"
ServerOn == mode # "local" /\ (acct # NoAccount \/ ~ServerNeedsAccount)
Current == [gen |-> gen + 1, w |-> words, acct |-> acct]

Reset == /\ armed' = {}
         /\ localShown' = IF ResetClears THEN {} ELSE localShown
         /\ serverShown' = IF ResetClears THEN {} ELSE serverShown
         /\ localBusy' = FALSE /\ serverBusy' = FALSE

Begin == /\ armed' = (IF LocalOn THEN {"local"} ELSE {}) \cup (IF ServerOn THEN {"server"} ELSE {})
         /\ localShown' = IF LocalOn \/ ~LocalOffClears THEN localShown ELSE {Current}
         /\ serverShown' = IF ServerOn /\ (stateAcct = acct \/ ~ClearOnSwitch) THEN serverShown ELSE {}
         /\ localBusy' = LocalOn /\ serverBusy' = ServerOn

Start == /\ due /\ gen < MaxGen
         /\ due' = FALSE /\ gen' = gen + 1 /\ reqW' = words /\ stateGen' = gen + 1 /\ stateAcct' = acct
         /\ IF words = Empty THEN Reset ELSE Begin
         /\ UNCHANGED <<words, mode, acct, inflight>>

Fire(k) == /\ k \in armed
           /\ armed' = armed \ {k}
           /\ inflight' = inflight \cup {[kind |-> k, gen |-> gen, w |-> reqW, acct |-> stateAcct]}
           /\ UNCHANGED <<words, mode, acct, due, gen, reqW, stateGen, stateAcct, localShown, serverShown, localBusy, serverBusy>>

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
             /\ UNCHANGED <<words, mode, acct, due, gen, reqW, stateGen, stateAcct, armed>>

Fail(r) == /\ r \in inflight /\ r.kind = "server"
           /\ inflight' = inflight \ {r}
           /\ IF Applies(r)
              THEN serverShown' = {} /\ serverBusy' = FALSE
              ELSE UNCHANGED <<serverShown, serverBusy>>
           /\ UNCHANGED <<words, mode, acct, due, gen, reqW, stateGen, stateAcct, armed, localShown, localBusy>>

Next == \/ \E w \in AllWords, m \in Modes : Type(w, m)
        \/ \E a \in AllAccounts : Switch(a)
        \/ Start
        \/ \E k \in Kinds : Fire(k)
        \/ \E r \in inflight : Answer(r) \/ Fail(r)
Spec == Init /\ [][Next]_vars

Settled == ~due
ServerForAccount == Settled => \A s \in serverShown : s.acct = acct
SignedOutNoServer == Settled /\ acct = NoAccount => serverShown = {}
NothingWhenEmpty == Settled /\ words = Empty => localShown = {} /\ serverShown = {}
LocalIsLatest == Settled /\ ~localBusy => \A s \in localShown : s.gen = gen /\ s.w = words
ServerIsLatest == Settled /\ ~serverBusy => \A s \in serverShown : s.gen = gen /\ s.w = words /\ s.acct = acct
=============================================================================
