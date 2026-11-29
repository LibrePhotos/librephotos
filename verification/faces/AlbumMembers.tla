---- MODULE AlbumMembers ----
\* A contributor adding photos to a shared album (api/albums/members.py
\* add_photos, one transaction) while the owner demotes or removes them
\* (set_member_role, one transaction; leave() is the same call).
\* Promise (members.py module doc): once someone stops being a contributor,
\* no photo they added stays linked; becoming a contributor again starts
\* from none.
\*
\* DB = "pg": both transactions read the membership row with
\* select_for_update (_membership(lock=True)); the second waits for the first
\* to commit and then reads the committed row (a deleted row reads as none).
\* DB = "sqlite": BEGIN IMMEDIATE, one writer at a time.
\* Lock = FALSE is the mutation: add_photos reads the role without the lock.
EXTENDS Naturals

CONSTANTS DB, Lock, NewRole

VARIABLES role, links, pcA, pcO, aRole, oRole, lockHolder, aLinks
vars == <<role, links, pcA, pcO, aRole, oRole, lockHolder, aLinks>>

\* role is the committed AlbumUserMember.role of the contributor, "none" when
\* the row is gone; links counts the AlbumUserPhoto rows added_by them.
Init ==
  /\ role = "contributor"
  /\ links = 0
  /\ pcA = "begin"
  /\ pcO = "begin"
  /\ aRole = "none"
  /\ oRole = "none"
  /\ lockHolder = "free"
  /\ aLinks = 0

Free(me) == lockHolder \in {"free", me}

\* SQLite: BEGIN IMMEDIATE takes the write lock for the whole transaction.
ABegin ==
  /\ pcA = "begin"
  /\ (DB = "sqlite" => lockHolder = "free")
  /\ lockHolder' = IF DB = "sqlite" THEN "A" ELSE lockHolder
  /\ pcA' = "role"
  /\ UNCHANGED <<role, links, pcO, aRole, oRole, aLinks>>

\* role = role_of(album, user, lock=True)
ARole ==
  /\ pcA = "role"
  /\ ((Lock \/ DB = "sqlite") => Free("A"))
  /\ lockHolder' = IF Lock /\ DB = "pg" THEN "A" ELSE lockHolder
  /\ aRole' = role
  /\ pcA' = IF role = "contributor" THEN "add" ELSE "refused"
  /\ UNCHANGED <<role, links, pcO, oRole, aLinks>>

\* album.photos.add(*new_ids, through_defaults={"added_by": user})
AAdd ==
  /\ pcA = "add"
  /\ aLinks' = 1
  /\ pcA' = "commit"
  /\ UNCHANGED <<role, links, pcO, aRole, oRole, lockHolder>>

ACommit ==
  /\ pcA \in {"commit", "refused"}
  /\ links' = links + aLinks
  /\ aLinks' = 0
  /\ lockHolder' = IF lockHolder = "A" THEN "free" ELSE lockHolder
  /\ pcA' = "done"
  /\ UNCHANGED <<role, pcO, aRole, oRole>>

ACrash ==
  /\ pcA \in {"role", "add", "commit", "refused"}
  /\ aLinks' = 0
  /\ lockHolder' = IF lockHolder = "A" THEN "free" ELSE lockHolder
  /\ pcA' = "crashed"
  /\ UNCHANGED <<role, links, pcO, aRole, oRole>>

OBegin ==
  /\ pcO = "begin"
  /\ (DB = "sqlite" => lockHolder = "free")
  /\ lockHolder' = IF DB = "sqlite" THEN "O" ELSE lockHolder
  /\ pcO' = "role"
  /\ UNCHANGED <<role, links, pcA, aRole, oRole, aLinks>>

\* member = _membership(album, user, lock=True)
ORole ==
  /\ pcO = "role"
  /\ Free("O")
  /\ lockHolder' = "O"
  /\ oRole' = role
  /\ pcO' = "takeout"
  /\ UNCHANGED <<role, links, pcA, aRole, aLinks>>

\* take_out_contributions (when the contributor stops being one), then the
\* role change or album.shared_to.remove(user); applied at commit.
OTakeOut ==
  /\ pcO = "takeout"
  /\ pcO' = "commit"
  /\ UNCHANGED <<role, links, pcA, aRole, oRole, lockHolder, aLinks>>

OCommit ==
  /\ pcO = "commit"
  /\ links' = IF oRole = "contributor" /\ NewRole # "contributor" THEN 0 ELSE links
  /\ role' = NewRole
  /\ lockHolder' = IF lockHolder = "O" THEN "free" ELSE lockHolder
  /\ pcO' = "done"
  /\ UNCHANGED <<pcA, aRole, oRole, aLinks>>

OCrash ==
  /\ pcO \in {"role", "takeout", "commit"}
  /\ lockHolder' = IF lockHolder = "O" THEN "free" ELSE lockHolder
  /\ pcO' = "crashed"
  /\ UNCHANGED <<role, links, pcA, aRole, oRole, aLinks>>

Next == ABegin \/ ARole \/ AAdd \/ ACommit \/ ACrash
        \/ OBegin \/ ORole \/ OTakeOut \/ OCommit \/ OCrash

Spec == Init /\ [][Next]_vars

TypeOK == links \in 0..2 /\ role \in {"contributor", "viewer", "none"}

Quiet == pcA \in {"done", "crashed"} /\ pcO \in {"done", "crashed"}

NoLinksOfNonContributor == Quiet => (role # "contributor" => links = 0)
====
