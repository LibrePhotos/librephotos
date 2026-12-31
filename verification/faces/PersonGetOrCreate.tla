---- MODULE PersonGetOrCreate ----
\* get_or_create_person (api/models/person.py) from concurrent callers: scan-face
\* chunks on several workers saving XMP face regions named "Anna" or "anna"
\* (api/faces/photo_faces.py _get_or_create_named_person), upload imports, and
\* SetFacePersonLabel / AddFaceView from browser tabs.
\*
\* A person has a name and a name key. Every write of a name by this release
\* (Person.save, PersonQuerySet update, bulk_update and bulk_create) writes the key
\* with it: normalize_person_name(name), so NFC, trimmed and casefolded. The unique
\* constraint unique_person_name_per_owner_and_kind (migration 0297) compares the
\* keys of one owner and kind, and leaves out the empty key.
\*
\* While a new container starts, the one of the release before still serves
\* requests on the migrated database (OldSteps of them here). It does not know the
\* key: a person it inserts has the empty key, and a person it renames keeps the
\* key of the name before.
\*
\* people_named(name) reads the people with the key, with the empty key or with
\* exactly the name, and compares their names (CheckName = TRUE). A person that has
\* the key but another name loses the key. CheckName = FALSE is the mutation that
\* trusts the key.
\*
\* get_or_create_person: look up; on a miss, create in its own atomic(); on an
\* IntegrityError look up again, up to Attempts creates (CREATE_ATTEMPTS). The
\* lookup and the create are separate statements on PostgreSQL and SQLite.
\* Attempts = 1 is the mutation that raises the first IntegrityError.
\*
\* Rename is PATCH /api/persons/<id>/ (PersonSerializer.update): a 400 when the
\* constraint refuses the new key.
\*
\* Normalize = FALSE is the code before #3228, which compared the exact names.
\* Unique = FALSE is the code before 1.8.0, without a constraint.
EXTENDS Naturals, FiniteSets

CONSTANTS Callers, Unique, Normalize, CheckName, Attempts, OldSteps, Renames

Names == {"Anna", "anna", "Bob"}
Wanted == {"Anna", "anna"}
NoKey == ""
NoRow == [name |-> "none", key |-> NoKey]
MaxPeople == Cardinality(Callers) + OldSteps + 1
Ids == 1..MaxPeople

Fold(n) == IF n = "Bob" THEN "bob" ELSE "anna"
KeyOf(n) == IF Normalize THEN Fold(n) ELSE n

VARIABLES people, pc, wanted, tries, outcome, oldLeft, renamesLeft
vars == <<people, pc, wanted, tries, outcome, oldLeft, renamesLeft>>

There(i) == people[i].name # "none"
Free == {i \in Ids : ~There(i)}
Next1 == CHOOSE i \in Free : \A j \in Free : i <= j
Holds(i, k) == There(i) /\ people[i].key = k
Refused(k, except) == Unique /\ \E i \in Ids \ {except} : Holds(i, k)

\* One person of the owner exists already, under any of the names.
Init ==
  /\ \E n \in Names :
       people = [i \in Ids |-> IF i = 1 THEN [name |-> n, key |-> KeyOf(n)] ELSE NoRow]
  /\ pc = [c \in Callers |-> "get"]
  /\ wanted = [c \in Callers |-> "Anna"]
  /\ tries = [c \in Callers |-> 0]
  /\ outcome = [c \in Callers |-> "none"]
  /\ oldLeft = OldSteps
  /\ renamesLeft = Renames

\* people_named(), then either its first person or the drop of an outdated key.
Found(n) ==
  {i \in Ids : /\ There(i)
               /\ \/ people[i].key = KeyOf(n)
                  \/ CheckName /\ people[i].key = NoKey
                  \/ CheckName /\ people[i].name = n
               /\ CheckName => KeyOf(people[i].name) = KeyOf(n)}

Outdated(n) ==
  {i \in Ids : CheckName /\ Holds(i, KeyOf(n)) /\ KeyOf(people[i].name) # KeyOf(n)}

Get(c, n) ==
  /\ pc[c] = "get"
  /\ tries[c] = 0 \/ n = wanted[c]
  /\ wanted' = [wanted EXCEPT ![c] = n]
  /\ people' = [i \in Ids |-> IF i \in Outdated(n) THEN [people[i] EXCEPT !.key = NoKey] ELSE people[i]]
  /\ IF Found(n) = {}
       THEN /\ pc' = [pc EXCEPT ![c] = "create"]
            /\ UNCHANGED outcome
       ELSE /\ pc' = [pc EXCEPT ![c] = "done"]
            /\ \E i \in Found(n) :
                 /\ \A j \in Found(n) : people[j].key = KeyOf(n) => people[i].key = KeyOf(n)
                 /\ outcome' = [outcome EXCEPT ![c] =
                      IF KeyOf(people[i].name) = KeyOf(n) THEN "found" ELSE "wrong person"]
  /\ UNCHANGED <<tries, oldLeft, renamesLeft>>

Create(c) ==
  /\ pc[c] = "create"
  /\ LET k == KeyOf(wanted[c])
     IN IF Refused(k, 0)
          THEN /\ tries' = [tries EXCEPT ![c] = @ + 1]
               /\ pc' = [pc EXCEPT ![c] = IF tries[c] + 1 < Attempts THEN "get" ELSE "done"]
               /\ outcome' = [outcome EXCEPT ![c] = IF tries[c] + 1 < Attempts THEN @ ELSE "IntegrityError"]
               /\ UNCHANGED people
          ELSE /\ people' = [people EXCEPT ![Next1] = [name |-> wanted[c], key |-> k]]
               /\ pc' = [pc EXCEPT ![c] = "done"]
               /\ outcome' = [outcome EXCEPT ![c] = "created"]
               /\ UNCHANGED tries
  /\ UNCHANGED <<wanted, oldLeft, renamesLeft>>

\* A worker is killed between the lookup and the create.
Crash(c) ==
  /\ pc[c] \in {"get", "create"}
  /\ pc' = [pc EXCEPT ![c] = "crashed"]
  /\ UNCHANGED <<people, wanted, tries, outcome, oldLeft, renamesLeft>>

\* The next photo or label of a caller that got a person.
Later(c) ==
  /\ pc[c] = "done"
  /\ outcome[c] \in {"created", "found"}
  /\ pc' = [pc EXCEPT ![c] = "get"]
  /\ tries' = [tries EXCEPT ![c] = 0]
  /\ UNCHANGED <<people, wanted, outcome, oldLeft, renamesLeft>>

Rename(i, n) ==
  /\ renamesLeft > 0
  /\ There(i)
  /\ renamesLeft' = renamesLeft - 1
  /\ people' = IF Refused(KeyOf(n), i) THEN people
               ELSE [people EXCEPT ![i] = [name |-> n, key |-> KeyOf(n)]]
  /\ UNCHANGED <<pc, wanted, tries, outcome, oldLeft>>

TakenExactly(n, except) == \E i \in Ids \ {except} : There(i) /\ people[i].name = n

OldInsert(n) ==
  /\ oldLeft > 0
  /\ ~TakenExactly(n, 0)
  /\ oldLeft' = oldLeft - 1
  /\ people' = [people EXCEPT ![Next1] = [name |-> n, key |-> NoKey]]
  /\ UNCHANGED <<pc, wanted, tries, outcome, renamesLeft>>

OldRename(i, n) ==
  /\ oldLeft > 0
  /\ There(i)
  /\ ~TakenExactly(n, i)
  /\ oldLeft' = oldLeft - 1
  /\ people' = [people EXCEPT ![i].name = n]
  /\ UNCHANGED <<pc, wanted, tries, outcome, renamesLeft>>

Next ==
  \/ \E i \in Ids, n \in Names : Rename(i, n) \/ OldRename(i, n)
  \/ \E n \in Names : OldInsert(n)
  \/ \E c \in Callers :
       \/ \E n \in Wanted : Get(c, n)
       \/ Create(c)
       \/ Crash(c)
       \/ Later(c)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ people \in [Ids -> [name : Names \cup {"none"}, key : {KeyOf(n) : n \in Names} \cup {NoKey}]]
  /\ pc \in [Callers -> {"get", "create", "done", "crashed"}]
  /\ wanted \in [Callers -> Wanted]
  /\ tries \in [Callers -> 0..Attempts]
  /\ oldLeft \in 0..OldSteps
  /\ renamesLeft \in 0..Renames

\* Two people of one name exist only when the release before wrote one of them.
AtMostOnePerson ==
  \A i, j \in Ids :
    (i # j /\ There(i) /\ There(j) /\ Fold(people[i].name) = Fold(people[j].name)) =>
      \/ people[i].key # KeyOf(people[i].name)
      \/ people[j].key # KeyOf(people[j].name)

EveryCallerGotAPerson == \A c \in Callers : outcome[c] # "IntegrityError"

NobodyGotAnotherPerson == \A c \in Callers : outcome[c] # "wrong person"
====
