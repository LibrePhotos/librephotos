---- MODULE PersonRecipients ----
\* "A person is shared with exactly the list the owner saved last."
\* set_recipients (apps/backend/api/faces/person_shares.py) twice at once, in
\* two tabs: each PUT names every recipient, so whoever is missing loses the
\* person.
\*   Read(r)  : the PersonShare rows there are; those not in the list go, in
\*              this transaction.
\*   Write(r) : the missing ones are added and the transaction commits.
\* Locked = TRUE is the code: both under the row lock of the owner's account
\* (select_for_update(no_key=True)) on PostgreSQL and in one IMMEDIATE
\* transaction on SQLite, so they are one step. FALSE is the code before this
\* fix on PostgreSQL.
EXTENDS Naturals

CONSTANTS Locked, R

VARIABLES shares, pc, seen, last
vars == <<shares, pc, seen, last>>

Wanted(r) == {r, "both"}

Init ==
  /\ shares = {"before"}
  /\ pc = [r \in R |-> "idle"]
  /\ seen = [r \in R |-> {}]
  /\ last = "none"

Read(r) ==
  /\ pc[r] = "idle"
  /\ IF Locked
       THEN /\ shares' = Wanted(r)
            /\ last' = r
            /\ pc' = [pc EXCEPT ![r] = "done"]
            /\ UNCHANGED seen
       ELSE /\ seen' = [seen EXCEPT ![r] = shares]
            /\ pc' = [pc EXCEPT ![r] = "read"]
            /\ UNCHANGED <<shares, last>>

Write(r) ==
  /\ pc[r] = "read"
  /\ shares' = (shares \ (seen[r] \ Wanted(r))) \cup Wanted(r)
  /\ last' = r
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED seen

Next == \E r \in R : Read(r) \/ Write(r)

Spec == Init /\ [][Next]_vars

TypeOK == pc \in [R -> {"idle", "read", "done"}]

LastListWins == last # "none" => shares = Wanted(last)
====
