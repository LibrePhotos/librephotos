---- MODULE TrashRetention ----
\* Promise (docs user-guide/trash.md, api/photos/retention.py:79
\* empty_expired_trash): the daily cleanup deletes a photo only when it has
\* been in the trash longer than TRASH_RETENTION_DAYS, and never a photo out
\* of the trash. "Restoring the photo clears that date, so moving it to the
\* trash again starts over."
\*
\* empty_expired_trash lists expired_trash(days) once (retention.py:57, one
\* query, cutoff = now - days) and calls remove_photo for each listed photo.
\* remove_photo re-reads the row in _mark_removed (files.py:152), a single
\* conditional UPDATE ... WHERE in_trashcan AND NOT removed: it checks that the
\* photo is still in the trash, not that it is still expired. Meanwhile the
\* owner can restore_photos (photo.py:199, trashed_at := NULL) and trash_photos
\* again (photo.py:180, trashed_at := now, later than the cutoff).
\*
\* Each UPDATE is one atomic statement on both backends (a row lock on
\* PostgreSQL, the write lock on SQLite), so each is one step here.
\*
\* RecheckTrash: _mark_removed's in_trashcan / removed condition (the code:
\* TRUE; the mutation: FALSE). RecheckExpiry: the code since 1.8.0, trashed_at <= cutoff
\* added to that condition for the retention caller.
EXTENDS Naturals, FiniteSets

CONSTANTS p1, p2, Photos, MaxUserSteps, RecheckTrash, RecheckExpiry

VARIABLES inTrash, expired, removed, listed, phase, todo, userSteps, badPurge

vars == <<inTrash, expired, removed, listed, phase, todo, userSteps, badPurge>>

TypeOK ==
  /\ inTrash \subseteq Photos
  /\ expired \subseteq Photos
  /\ removed \subseteq Photos
  /\ listed \subseteq Photos
  /\ phase \in {"list", "remove", "done"}
  /\ todo \subseteq Photos
  /\ userSteps \in 0..MaxUserSteps
  /\ badPurge \in BOOLEAN

\* Every photo starts in the trash; some were trashed before the cutoff.
Init ==
  /\ inTrash = Photos
  /\ expired \in SUBSET Photos
  /\ removed = {}
  /\ listed = {}
  /\ phase = "list"
  /\ todo = {}
  /\ userSteps = 0
  /\ badPurge = FALSE

\* expired_trash(days): in_trashcan, not removed, trashed_at <= cutoff.
List ==
  /\ phase = "list"
  /\ listed' = (inTrash \cap expired) \ removed
  /\ todo' = listed'
  /\ phase' = "remove"
  /\ UNCHANGED <<inTrash, expired, removed, userSteps, badPurge>>

\* remove_photo(photo) for the next listed photo: _mark_removed.
Remove ==
  /\ phase = "remove"
  /\ \E p \in todo :
       /\ todo' = todo \ {p}
       /\ LET ok == /\ RecheckTrash => (p \in inTrash /\ p \notin removed)
                    /\ RecheckExpiry => p \in expired
          IN IF ok
               THEN /\ removed' = removed \cup {p}
                    /\ badPurge' = (badPurge \/ p \notin inTrash \/ p \notin expired)
               ELSE UNCHANGED <<removed, badPurge>>
  /\ UNCHANGED <<inTrash, expired, listed, phase, userSteps>>

Finish ==
  /\ phase = "remove"
  /\ todo = {}
  /\ phase' = "done"
  /\ UNCHANGED <<inTrash, expired, removed, listed, todo, userSteps, badPurge>>

\* SetPhotosDeleted(False) -> restore_photos: removed photos stay put;
\* trashed_at := NULL.
Restore(p) ==
  /\ userSteps < MaxUserSteps
  /\ p \in inTrash /\ p \notin removed
  /\ inTrash' = inTrash \ {p}
  /\ expired' = expired \ {p}
  /\ userSteps' = userSteps + 1
  /\ UNCHANGED <<removed, listed, phase, todo, badPurge>>

\* SetPhotosDeleted(True) -> trash_photos: trashed_at := Coalesce(trashed_at,
\* now); now is after the purge's cutoff, so the photo is not expired.
Trash(p) ==
  /\ userSteps < MaxUserSteps
  /\ p \notin inTrash
  /\ inTrash' = inTrash \cup {p}
  /\ userSteps' = userSteps + 1
  /\ UNCHANGED <<expired, removed, listed, phase, todo, badPurge>>

Next ==
  \/ List \/ Remove \/ Finish
  \/ \E p \in Photos : Restore(p) \/ Trash(p)

Spec == Init /\ [][Next]_vars

\* A removed photo was in the trash when it went.
NoRestoredPurged == removed \subseteq inTrash

\* The retention never removed a photo that was not in the trash past the cutoff.
RetentionHonoured == ~badPurge
====
