---- MODULE PersonGetOrCreate ----
\* get_or_create_person (api/models/person.py get_or_create_person) from concurrent
\* callers: scan-face chunks on several workers saving XMP face regions named
\* "Anna" (api/faces/photo_faces.py _save_new_faces -> _get_or_create_named_person,
\* chunks fanned out by enqueue_group in
\* api/directory_watcher/processing_jobs.py), upload imports, and
\* SetFacePersonLabel / AddFaceView from browser tabs. None of these run in an
\* outer transaction.
\*
\* Django's QuerySet.get_or_create: get(); on DoesNotExist, create() in its own
\* atomic(); on IntegrityError, get() again. Since 1.8.0 the unique constraint
\* unique_person_name_per_owner_and_kind on (cluster_owner, kind, name)
\* (migration 0265) makes the second create fail (Unique = TRUE); without it
\* the create never fails (Unique = FALSE, the code before 1.8.0).
\* The get and the create are separate statements on both PostgreSQL and
\* SQLite (BEGIN IMMEDIATE serializes the creates, not get-then-create).
\* Rename stands for PATCH /api/persons/<id>/ renaming another person of the
\* owner to the name (api/serializers/person.py PersonSerializer.update): the
\* save fails on the constraint, a 400, when the name is taken.
\* Retry = TRUE is get_or_create's fallback: a create that fails on the
\* constraint looks the person up again. Retry = FALSE is the mutation where
\* the IntegrityError reaches the caller.
EXTENDS Naturals

CONSTANTS Callers, Unique, Retry

VARIABLES rows, pc, outcome, renamed
vars == <<rows, pc, outcome, renamed>>

Init ==
  /\ rows = 0
  /\ pc = [c \in Callers |-> "get"]
  /\ outcome = [c \in Callers |-> "none"]
  /\ renamed = FALSE

\* self.get(name=..., cluster_owner=..., kind=...)
Get(c) ==
  /\ pc[c] = "get"
  /\ IF rows = 0 THEN /\ pc' = [pc EXCEPT ![c] = "create"]
                      /\ UNCHANGED outcome
     ELSE IF rows = 1 THEN /\ pc' = [pc EXCEPT ![c] = "done"]
                           /\ outcome' = [outcome EXCEPT ![c] = "found"]
     ELSE /\ pc' = [pc EXCEPT ![c] = "done"]
          /\ outcome' = [outcome EXCEPT ![c] = "MultipleObjectsReturned"]
  /\ UNCHANGED <<rows, renamed>>

\* with transaction.atomic(): self.create(...); with Unique, an
\* IntegrityError sends the caller back to get().
Create(c) ==
  /\ pc[c] = "create"
  /\ IF Unique /\ rows > 0
       THEN /\ pc' = [pc EXCEPT ![c] = IF Retry THEN "get" ELSE "done"]
            /\ outcome' = IF Retry THEN outcome
                          ELSE [outcome EXCEPT ![c] = "IntegrityError"]
            /\ UNCHANGED rows
       ELSE /\ rows' = rows + 1
            /\ pc' = [pc EXCEPT ![c] = "done"]
            /\ outcome' = [outcome EXCEPT ![c] = "created"]
  /\ UNCHANGED renamed

\* A worker is killed between the get and the create.
Crash(c) ==
  /\ pc[c] \in {"get", "create"}
  /\ pc' = [pc EXCEPT ![c] = "crashed"]
  /\ UNCHANGED <<rows, outcome, renamed>>

\* A later request with the same name (the next photo, the next label).
Later(c) ==
  /\ pc[c] \in {"done", "crashed"}
  /\ pc' = [pc EXCEPT ![c] = "get"]
  /\ outcome[c] = "created" \/ outcome[c] = "found"
  /\ UNCHANGED <<rows, outcome, renamed>>

\* Another person is renamed to the name: instance.save(update_fields=["name"])
\* in one atomic(); with Unique, the IntegrityError is a 400 and nothing changes.
Rename ==
  /\ ~renamed
  /\ renamed' = TRUE
  /\ rows' = IF Unique /\ rows > 0 THEN rows ELSE rows + 1
  /\ UNCHANGED <<pc, outcome>>

Next == Rename \/ \E c \in Callers : Get(c) \/ Create(c) \/ Crash(c) \/ Later(c)

Spec == Init /\ [][Next]_vars

TypeOK == rows \in 0..4 /\ renamed \in BOOLEAN /\ pc \in [Callers -> {"get", "create", "done", "crashed"}]

AtMostOnePerson == rows <= 1

\* Once two rows exist, every later get() raises.
NoMultipleObjectsReturned == \A c \in Callers : outcome[c] # "MultipleObjectsReturned"

\* Every caller that finished got a person, found or created.
EveryCallerGotAPerson ==
  \A c \in Callers : pc[c] = "done" => outcome[c] \in {"found", "created"}
====
