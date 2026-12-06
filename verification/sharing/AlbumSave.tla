---- MODULE AlbumSave ----
\* "A change of an album writes that change only": a switch the owner turned
\* off stays off, and a deleted album stays deleted.
\* One user album. The owner renames it, adds photos to it or shares it (all
\* the same here: load the row, work, save it) while they turn "members see
\* the location" off in another tab, or delete it:
\*   Load(r) : get_object() of AlbumUserViewSet / AlbumUserEditViewSet, or
\*             AlbumUser.objects.get in SetUserAlbumShared
\*             (apps/backend/api/views/{albums,sharing}.py). Between the load
\*             and the save lies the rest of the request, for a "select all"
\*             the links of every photo.
\*   Save(r) : save_album (api/albums/members.py). Mode = "columns" is the
\*             code: save(update_fields=...) with what the request changed;
\*             a row that is gone is NotUpdated, a 404. Mode = "full" is the
\*             code before this fix: save() writes every column as loaded and
\*             inserts a row that is gone.
\*             Mode = "columnsForced" is a mutation: the changed columns only,
\*             but a missing row is inserted again.
\*   Off     : the PATCH that turns the switch off, one short request.
\*   Delete  : DELETE of the album.
EXTENDS Naturals

CONSTANTS Mode, R

VARIABLES alive, location, title, pc, seen, off, deleted
vars == <<alive, location, title, pc, seen, off, deleted>>

Init ==
  /\ alive = TRUE
  /\ location = TRUE
  /\ title = "old"
  /\ pc = [r \in R |-> "idle"]
  /\ seen = [r \in R |-> TRUE]
  /\ off = FALSE
  /\ deleted = FALSE

Load(r) ==
  /\ pc[r] = "idle"
  /\ IF alive
       THEN /\ seen' = [seen EXCEPT ![r] = location]
            /\ pc' = [pc EXCEPT ![r] = "loaded"]
       ELSE /\ pc' = [pc EXCEPT ![r] = "done"]
            /\ UNCHANGED seen
  /\ UNCHANGED <<alive, location, title, off, deleted>>

Save(r) ==
  /\ pc[r] = "loaded"
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ IF alive
       THEN /\ title' = r
            /\ location' = IF Mode = "full" THEN seen[r] ELSE location
            /\ UNCHANGED alive
       ELSE IF Mode = "columns"
         THEN UNCHANGED <<alive, location, title>>
         ELSE /\ alive' = TRUE
              /\ title' = r
              /\ location' = seen[r]
  /\ UNCHANGED <<seen, off, deleted>>

Off ==
  /\ alive /\ ~off
  /\ off' = TRUE
  /\ location' = FALSE
  /\ UNCHANGED <<alive, title, pc, seen, deleted>>

Delete ==
  /\ alive /\ ~deleted
  /\ deleted' = TRUE
  /\ alive' = FALSE
  /\ UNCHANGED <<location, title, pc, seen, off>>

Next == Off \/ Delete \/ \E r \in R : Load(r) \/ Save(r)

Spec == Init /\ [][Next]_vars

TypeOK == alive \in BOOLEAN /\ location \in BOOLEAN /\ title \in {"old"} \cup R

SwitchedOffStaysOff == (off /\ alive) => ~location

DeletedStaysDeleted == deleted => ~alive
====
