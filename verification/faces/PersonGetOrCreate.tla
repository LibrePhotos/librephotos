---- MODULE PersonGetOrCreate ----
\* get_or_create_person (api/models/person.py:174-179) from concurrent
\* callers: scan-face chunks on several workers saving XMP face regions named
\* "Anna" (api/faces/photo_faces.py _save_new_faces -> _get_or_create_named_person,
\* chunks fanned out by enqueue_group in
\* api/directory_watcher/processing_jobs.py), upload imports, and
\* SetFacePersonLabel / AddFaceView from browser tabs. None of these run in an
\* outer transaction.
\*
\* Django's QuerySet.get_or_create: get(); on DoesNotExist, create() in its own
\* atomic(); on IntegrityError, get() again. Person has no unique constraint
\* on (name, cluster_owner, kind), so the create never fails (Unique = FALSE).
\* The get and the create are separate statements on both PostgreSQL and
\* SQLite (BEGIN IMMEDIATE serializes the creates, not get-then-create).
EXTENDS Naturals

CONSTANTS Callers, Unique

VARIABLES rows, pc, outcome
vars == <<rows, pc, outcome>>

Init ==
  /\ rows = 0
  /\ pc = [c \in Callers |-> "get"]
  /\ outcome = [c \in Callers |-> "none"]

\* self.get(name=..., cluster_owner=..., kind=...)
Get(c) ==
  /\ pc[c] = "get"
  /\ IF rows = 0 THEN /\ pc' = [pc EXCEPT ![c] = "create"]
                      /\ UNCHANGED outcome
     ELSE IF rows = 1 THEN /\ pc' = [pc EXCEPT ![c] = "done"]
                           /\ outcome' = [outcome EXCEPT ![c] = "found"]
     ELSE /\ pc' = [pc EXCEPT ![c] = "done"]
          /\ outcome' = [outcome EXCEPT ![c] = "MultipleObjectsReturned"]
  /\ UNCHANGED rows

\* with transaction.atomic(): self.create(...); with Unique, an
\* IntegrityError sends the caller back to get().
Create(c) ==
  /\ pc[c] = "create"
  /\ IF Unique /\ rows > 0
       THEN /\ pc' = [pc EXCEPT ![c] = "get"]
            /\ UNCHANGED <<rows, outcome>>
       ELSE /\ rows' = rows + 1
            /\ pc' = [pc EXCEPT ![c] = "done"]
            /\ outcome' = [outcome EXCEPT ![c] = "created"]

\* A worker is killed between the get and the create.
Crash(c) ==
  /\ pc[c] \in {"get", "create"}
  /\ pc' = [pc EXCEPT ![c] = "crashed"]
  /\ UNCHANGED <<rows, outcome>>

\* A later request with the same name (the next photo, the next label).
Later(c) ==
  /\ pc[c] \in {"done", "crashed"}
  /\ pc' = [pc EXCEPT ![c] = "get"]
  /\ outcome[c] = "created" \/ outcome[c] = "found"
  /\ UNCHANGED <<rows, outcome>>

Next == \E c \in Callers : Get(c) \/ Create(c) \/ Crash(c)

Spec == Init /\ [][Next]_vars

TypeOK == rows \in 0..3 /\ pc \in [Callers -> {"get", "create", "done", "crashed"}]

AtMostOnePerson == rows <= 1

\* Once two rows exist, every later get() raises.
NoMultipleObjectsReturned == \A c \in Callers : outcome[c] # "MultipleObjectsReturned"
====
