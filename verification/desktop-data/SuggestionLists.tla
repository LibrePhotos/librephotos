--------------------------- MODULE SuggestionLists ---------------------------
(* The server's people, places, things, albums and examples the desktop       *)
(* search suggests, cached per account in a module-level promise              *)
(* (apps/desktop/src/library/serverSearch.ts listsFor, suggestionLists) and    *)
(* shown by the useServerLists hook (useSearchSuggestions.ts).                 *)
(* Code:                                                                       *)
(*  Switch    sign in to another account or sign out: onSessionChange forgets  *)
(*            listsFor unless it is the new account's (ForgetOnSwitch); the    *)
(*            hook's effect for the old account is cleaned up (live = false)   *)
(*  Ask       the hook's effect: suggestionLists() returns the cached promise  *)
(*            of this account, or starts loadLists(account), whose requests    *)
(*            go out at once with the signed-in client, and caches it          *)
(*  Resolve   loadLists settles, whole or with a failed list: a failed load    *)
(*            forgets listsFor when it is still this account's (DropFailed);  *)
(*            a live hook keeps the result when result.account is its account *)
(*  Shown     what the hook renders: the kept result only while its account   *)
(*            is the signed-in one (CheckAccount, the render check)            *)
(* ForgetOnSwitch, DropFailed and CheckAccount = FALSE are mutations.          *)
EXTENDS Naturals, FiniteSets
CONSTANTS Accounts, NoAccount, MaxLoads, ForgetOnSwitch, DropFailed, CheckAccount

AllAccounts == Accounts \cup {NoAccount}
Ids == 1..MaxLoads
Load == [id : Ids, tag : Accounts, data : Accounts]
Entry == [account : Accounts, id : Ids]
Result == [tag : Accounts, data : Accounts, failed : BOOLEAN]

VARIABLES acct, cache, loads, n, waiting, loaded, failedIds
vars == <<acct, cache, loads, n, waiting, loaded, failedIds>>

TypeOK == /\ acct \in AllAccounts
          /\ cache \subseteq Entry /\ Cardinality(cache) <= 1
          /\ loads \subseteq Load /\ n \in 0..MaxLoads
          /\ waiting \subseteq [id : Ids, acct : Accounts]
          /\ loaded \subseteq Result /\ Cardinality(loaded) <= 1
          /\ failedIds \subseteq Ids

Init == /\ acct \in AllAccounts /\ cache = {} /\ loads = {} /\ n = 0
        /\ waiting = {} /\ loaded = {} /\ failedIds = {}

Switch(a) == /\ a # acct
             /\ acct' = a
             /\ cache' = IF ForgetOnSwitch THEN {c \in cache : c.account = a} ELSE cache
             /\ waiting' = {}
             /\ UNCHANGED <<loads, n, loaded, failedIds>>

Ask == /\ acct # NoAccount
       /\ IF \E c \in cache : c.account = acct
          THEN /\ waiting' = waiting \cup {[id |-> c.id, acct |-> acct] : c \in cache}
               /\ UNCHANGED <<cache, loads, n>>
          ELSE /\ n < MaxLoads
               /\ n' = n + 1
               /\ cache' = {[account |-> acct, id |-> n + 1]}
               /\ loads' = loads \cup {[id |-> n + 1, tag |-> acct, data |-> acct]}
               /\ waiting' = waiting \cup {[id |-> n + 1, acct |-> acct]}
       /\ UNCHANGED <<acct, loaded, failedIds>>

Takes(l, w) == w.id = l.id /\ l.tag = w.acct

Resolve(l, failed) ==
  /\ l \in loads
  /\ loads' = loads \ {l}
  /\ failedIds' = IF failed THEN failedIds \cup {l.id} ELSE failedIds
  /\ cache' = IF failed /\ DropFailed /\ \E c \in cache : c.account = l.tag THEN {} ELSE cache
  /\ loaded' = IF \E w \in waiting : Takes(l, w) THEN {[tag |-> l.tag, data |-> l.data, failed |-> failed]} ELSE loaded
  /\ waiting' = {w \in waiting : w.id # l.id}
  /\ UNCHANGED <<acct, n>>

Next == \/ \E a \in AllAccounts : Switch(a)
        \/ Ask
        \/ \E l \in loads, f \in BOOLEAN : Resolve(l, f)
Spec == Init /\ [][Next]_vars

Shown == IF CheckAccount THEN {r \in loaded : r.tag = acct} ELSE loaded

CacheForAccount == \A c \in cache : c.account = acct
NoFailedCache == \A c \in cache : c.id \notin failedIds
ShownForAccount == \A r \in Shown : r.data = acct
=============================================================================
