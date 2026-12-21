---- MODULE PersonGetOrCreate ----
\* get_or_create_person (api/models/person.py get_or_create_person) from concurrent
\* callers: scan-face chunks on several workers saving XMP face regions named
\* "Anna" / "anna" / " Anna " (api/faces/photo_faces.py _save_new_faces ->
\* _get_or_create_named_person, chunks fanned out by enqueue_group in
\* api/directory_watcher/processing_jobs.py), upload imports, and
\* SetFacePersonLabel / AddFaceView from browser tabs. None of these run in an
\* outer transaction.
\*
\* Names are normalised the same way everywhere (trim, NFC, casefold) by
\* normalize_person_name (api/models/person.py). When Normalize = TRUE, both the
\* lookup and the unique index unique_person_name_per_owner_and_kind
\* (migration 0297, Lower(Trim("name"))) compare the normalised key, so "Anna",
\* "anna" and " Anna " all map to the same row. When Normalize = FALSE (the code
\* before #3228), exact comparison lets two callers with different spellings
\* create separate rows.
\*
\* Django-style get-or-create: lookup(); on miss, create() in its own atomic();
\* on IntegrityError, lookup() again. With Unique = TRUE the second create fails;
\* without it the create never fails (Unique = FALSE, the code before 1.8.0).
\* The lookup and the create are separate statements on both PostgreSQL and
\* SQLite (BEGIN IMMEDIATE serializes the creates, not lookup-then-create).
\* Rename stands for PATCH /api/persons/<id>/ renaming another person of the
\* owner to a variant of the name (api/serializers/person.py
\* PersonSerializer.update): the save fails on the constraint, a 400, when the
\* normalised name is taken.
\* Retry = TRUE is the fallback: a create that fails on the constraint looks the
\* person up again. Retry = FALSE is the mutation where the IntegrityError
\* reaches the caller.
EXTENDS Naturals

CONSTANTS Callers, Unique, Retry, Normalize

\* Distinct raw spellings that normalize_person_name folds to the same key.
RawNames == {"Anna", "anna", " Anna "}

VARIABLES rows, pc, chosen, outcome, renamed
vars == <<rows, pc, chosen, outcome, renamed>>

\* Number of stored rows that match raw name n under normalisation.
Matching(n) ==
  IF Normalize
    THEN rows["Anna"] + rows["anna"] + rows[" Anna "]
    ELSE rows[n]

TotalRows == rows["Anna"] + rows["anna"] + rows[" Anna "]

Init ==
  /\ rows = [n \in RawNames |-> 0]
  /\ pc = [c \in Callers |-> "get"]
  /\ chosen = [c \in Callers |-> "Anna"]
  /\ outcome = [c \in Callers |-> "none"]
  /\ renamed = FALSE

\* _find_person(cleaned, owner, kind)
Get(c, n) ==
  /\ pc[c] = "get"
  /\ chosen' = [chosen EXCEPT ![c] = n]
  /\ IF Matching(n) = 0 THEN /\ pc' = [pc EXCEPT ![c] = "create"]
                             /\ UNCHANGED outcome
     ELSE IF Matching(n) = 1 THEN /\ pc' = [pc EXCEPT ![c] = "done"]
                                  /\ outcome' = [outcome EXCEPT ![c] = "found"]
     ELSE /\ pc' = [pc EXCEPT ![c] = "done"]
          /\ outcome' = [outcome EXCEPT ![c] = "MultipleObjectsReturned"]
  /\ UNCHANGED <<rows, renamed>>

\* with transaction.atomic(): Person.objects.create(...); with Unique, an
\* IntegrityError sends the caller back to _find_person().
Create(c) ==
  /\ pc[c] = "create"
  /\ LET n == chosen[c]
     IN IF Unique /\ Matching(n) > 0
          THEN /\ pc' = [pc EXCEPT ![c] = IF Retry THEN "get" ELSE "done"]
               /\ outcome' = IF Retry THEN outcome
                             ELSE [outcome EXCEPT ![c] = "IntegrityError"]
               /\ UNCHANGED rows
          ELSE /\ rows' = [rows EXCEPT ![n] = @ + 1]
               /\ pc' = [pc EXCEPT ![c] = "done"]
               /\ outcome' = [outcome EXCEPT ![c] = "created"]
  /\ UNCHANGED <<chosen, renamed>>

\* A worker is killed between the lookup and the create.
Crash(c) ==
  /\ pc[c] \in {"get", "create"}
  /\ pc' = [pc EXCEPT ![c] = "crashed"]
  /\ UNCHANGED <<rows, chosen, outcome, renamed>>

\* A later request with any spelling of the same name.
Later(c) ==
  /\ pc[c] \in {"done", "crashed"}
  /\ pc' = [pc EXCEPT ![c] = "get"]
  /\ outcome[c] = "created" \/ outcome[c] = "found"
  /\ UNCHANGED <<rows, chosen, outcome, renamed>>

\* Another person is renamed to a spelling of the name:
\* instance.save(update_fields=["name"]) in one atomic(); with Unique, the
\* IntegrityError is a 400 and nothing changes.
Rename(n) ==
  /\ ~renamed
  /\ renamed' = TRUE
  /\ rows' = IF Unique /\ Matching(n) > 0 THEN rows ELSE [rows EXCEPT ![n] = @ + 1]
  /\ UNCHANGED <<pc, chosen, outcome>>

Next ==
  \/ \E n \in RawNames : Rename(n)
  \/ \E c \in Callers :
       \/ \E n \in RawNames : Get(c, n)
       \/ Create(c)
       \/ Crash(c)
       \/ Later(c)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ rows \in [RawNames -> 0..4]
  /\ renamed \in BOOLEAN
  /\ chosen \in [Callers -> RawNames]
  /\ pc \in [Callers -> {"get", "create", "done", "crashed"}]

AtMostOnePerson == TotalRows <= 1

\* Once two rows share the same normalised name, a later lookup can collide.
NoMultipleObjectsReturned == \A c \in Callers : outcome[c] # "MultipleObjectsReturned"

\* Every caller that finished got a person, found or created.
EveryCallerGotAPerson ==
  \A c \in Callers : pc[c] = "done" => outcome[c] \in {"found", "created"}
====
