---------------------------- MODULE NewNamesDot ----------------------------
EXTENDS Naturals, FiniteSets

CONSTANTS ByName, PerAccount, KeepEarlier, KeepShown

Accounts == {"ben", "mila"}
Names == {1, 2, 3}
Kept == 2

VARIABLES shared, waiting, seen, opened, ever, user

vars == <<shared, waiting, seen, opened, ever, user>>

Entry(u) == IF PerAccount THEN u ELSE "ben"

Dot == IF ByName THEN \E n \in waiting[user] : n \notin seen[Entry(user)]
       ELSE waiting[user] /= {} /\ ~opened[user]

Init ==
  /\ user = "ben"
  /\ shared = [u \in Accounts |-> FALSE]
  /\ waiting = [u \in Accounts |-> {}]
  /\ seen = [u \in Accounts |-> {}]
  /\ opened = [u \in Accounts |-> FALSE]
  /\ ever = [u \in Accounts |-> {}]

Share(u) ==
  /\ ~shared[u]
  /\ shared' = [shared EXCEPT ![u] = TRUE]
  /\ UNCHANGED <<waiting, seen, opened, ever, user>>

Arrive(u, n) ==
  /\ shared[u] /\ n \notin waiting[u]
  /\ waiting' = [waiting EXCEPT ![u] = @ \cup {n}]
  /\ UNCHANGED <<shared, seen, opened, ever, user>>

Answered(u, n) ==
  /\ n \in waiting[u]
  /\ waiting' = [waiting EXCEPT ![u] = @ \ {n}]
  /\ UNCHANGED <<shared, seen, opened, ever, user>>

End(u) ==
  /\ shared[u]
  /\ shared' = [shared EXCEPT ![u] = FALSE]
  /\ waiting' = [waiting EXCEPT ![u] = {}]
  /\ UNCHANGED <<seen, opened, ever, user>>

Trimmed(shown, before) ==
  LET room == IF Kept > Cardinality(shown) THEN Kept - Cardinality(shown) ELSE 0
      earlier == before \ shown
  IN IF KeepShown
     THEN {shown \cup rest : rest \in {r \in SUBSET earlier :
             Cardinality(r) = IF Cardinality(earlier) < room THEN Cardinality(earlier) ELSE room}}
     ELSE {r \in SUBSET (shown \cup before) :
             Cardinality(r) = IF Cardinality(shown \cup before) < Kept THEN Cardinality(shown \cup before) ELSE Kept}

Look ==
  /\ waiting[user] /= {}
  /\ ever' = [ever EXCEPT ![user] = @ \cup waiting[user]]
  /\ opened' = [opened EXCEPT ![user] = TRUE]
  /\ LET e == Entry(user)
         before == IF KeepEarlier THEN seen[e] ELSE {}
     IN IF waiting[user] \subseteq seen[e]
        THEN UNCHANGED seen
        ELSE \E next \in Trimmed(waiting[user], before) : seen' = [seen EXCEPT ![e] = next]
  /\ UNCHANGED <<shared, waiting, user>>

SignIn(u) ==
  /\ u /= user
  /\ user' = u
  /\ UNCHANGED <<shared, waiting, seen, opened, ever>>

Next ==
  \/ \E u \in Accounts : Share(u) \/ End(u) \/ SignIn(u) \/ \E n \in Names : Arrive(u, n) \/ Answered(u, n)
  \/ Look

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ user \in Accounts /\ shared \in [Accounts -> BOOLEAN] /\ opened \in [Accounts -> BOOLEAN]
  /\ waiting \in [Accounts -> SUBSET Names]
  /\ seen \in [Accounts -> SUBSET Names] /\ ever \in [Accounts -> SUBSET Names]

NewNameShows == (\E n \in waiting[user] : n \notin ever[user]) => Dot

SeenNameIsQuiet ==
  (waiting[user] \subseteq ever[user] /\ Cardinality(ever[user]) <= Kept) => ~Dot

LookingEnds == [][Look => ~Dot']_vars
=============================================================================
