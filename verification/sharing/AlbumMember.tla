---- MODULE AlbumMember ----
\* Two changes of one person's membership of an album at once: none fails, and
\* the album is never taken off the phone of someone it is shared with.
\* set_member_role (apps/backend/api/albums/members.py), one transaction, on
\* PostgreSQL (READ COMMITTED; SQLite runs one such transaction after the
\* other). The requests share the album as a viewer, share it as a
\* contributor, or unshare it:
\*   Read(r)   : _membership(lock=True): the committed row, held to the end.
\*               With a row, the change of role or the removal (which writes
\*               the tombstone for the phone) follows under its lock: one
\*               step. An insert that is not committed is not seen.
\*   Insert(r) : shared_to.add. It waits for another insert of the pair, and
\*               conflicts when that one committed. Fixed: _joined turns the
\*               conflict into another Read. Not fixed: an IntegrityError, a
\*               500 for the owner.
\*   Commit(r) : the insert commits; the m2m_changed receiver has cleared the
\*               person's tombstone of the album.
\*   DelNone(r), Tomb(r) : not fixed only: shared_to.remove of someone with no
\*               committed row deletes nothing and still writes a tombstone.
EXTENDS Naturals

CONSTANTS Fixed, R

VARIABLES member, tomb, inserting, pc
vars == <<member, tomb, inserting, pc>>

Init ==
  /\ member = "none"
  /\ tomb = FALSE
  /\ inserting = "no"
  /\ pc = [r \in R |-> "read"]

Read(r) ==
  /\ pc[r] = "read"
  /\ IF member = "none"
       THEN /\ pc' = [pc EXCEPT ![r] =
                        IF r # "unshare" THEN "insert"
                        ELSE IF Fixed THEN "done" ELSE "delete"]
            /\ UNCHANGED <<member, tomb>>
       ELSE /\ member' = IF r = "unshare" THEN "none" ELSE r
            /\ tomb' = (tomb \/ r = "unshare")
            /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED inserting

Insert(r) ==
  /\ pc[r] = "insert"
  /\ inserting = "no"
  /\ IF member = "none"
       THEN /\ inserting' = r
            /\ pc' = [pc EXCEPT ![r] = "commit"]
       ELSE /\ pc' = [pc EXCEPT ![r] = IF Fixed THEN "read" ELSE "error"]
            /\ UNCHANGED inserting
  /\ UNCHANGED <<member, tomb>>

Commit(r) ==
  /\ pc[r] = "commit"
  /\ member' = r
  /\ tomb' = FALSE
  /\ inserting' = "no"
  /\ pc' = [pc EXCEPT ![r] = "done"]

DelNone(r) ==
  /\ pc[r] = "delete"
  /\ member' = "none"
  /\ pc' = [pc EXCEPT ![r] = "tomb"]
  /\ UNCHANGED <<tomb, inserting>>

Tomb(r) ==
  /\ pc[r] = "tomb"
  /\ tomb' = TRUE
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ UNCHANGED <<member, inserting>>

Next == \E r \in R : Read(r) \/ Insert(r) \/ Commit(r) \/ DelNone(r) \/ Tomb(r)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ member \in {"none", "viewer", "contributor"}
  /\ pc \in [R -> {"read", "insert", "commit", "delete", "tomb", "error", "done"}]

NobodyFails == \A r \in R : pc[r] # "error"

SharedAlbumStaysOnThePhone == member # "none" => ~tomb
====
