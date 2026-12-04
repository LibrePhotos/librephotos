---- MODULE AdminForm ----
\* A photo, person, user album or auto album, and the Django admin's change
\* form of it (apps/backend/api/admin.py). The form shows the row as it was
\* when the page was opened; meanwhile the app writes the row (a rename, a
\* scan, a worker). A Save posts the whole form, so it writes back the values
\* it was opened with.
\*
\*   Open  : the admin opens the change form (changeform_view, GET); the
\*           detail page still opens on the read-only admin.
\*   Write : the app writes the row: a rename through the app, a scan or a
\*           worker. Each write is a newer value.
\*   Save  : the admin posts the form unchanged (changeform_view, POST). With
\*           ReadOnly the admin refuses it (ReadOnlyAdmin.has_change_permission
\*           is False: 403) and the row stays; without it the form's values
\*           replace the row (ModelAdmin.save_model, a full save).
\* ReadOnly = FALSE is the code before 1.8.0.
EXTENDS Naturals

CONSTANTS ReadOnly, MaxWrites, MaxOpens

None == 99

VARIABLES row, newest, form, writes, opens

vars == <<row, newest, form, writes, opens>>

Init == row = 0 /\ newest = 0 /\ form = None /\ writes = 0 /\ opens = 0

Open ==
  /\ form = None /\ opens < MaxOpens
  /\ form' = row /\ opens' = opens + 1
  /\ UNCHANGED <<row, newest, writes>>

Write ==
  /\ writes < MaxWrites
  /\ row' = writes + 1 /\ newest' = writes + 1 /\ writes' = writes + 1
  /\ UNCHANGED <<form, opens>>

Save ==
  /\ form # None
  /\ row' = IF ReadOnly THEN row ELSE form
  /\ form' = None
  /\ UNCHANGED <<newest, writes, opens>>

Next == Open \/ Write \/ Save

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ row \in 0..MaxWrites /\ newest \in 0..MaxWrites
  /\ form \in 0..MaxWrites \cup {None}

\* The newest value the app wrote is the one in the row.
NewerKept == row = newest
====
