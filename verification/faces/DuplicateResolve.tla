---- MODULE DuplicateResolve ----
\* Resolving duplicate groups (api/models/duplicate.py Duplicate.resolve,
\* POST /api/duplicates/<id>/resolve -> api/views/duplicates.py
\* DuplicateResolveView, _photo_to_keep).
\*
\* p and q are exact copies; r is a near copy. Detection files the same photos
\* in one group per type (api/duplicates/detection.py: detect_exact_copies,
\* detect_visual_duplicates; identical pixels have identical perceptual
\* hashes), so the EXACT group is {p, q} and the VISUAL group is {p, q, r}.
\* Two resolve requests (two tabs, or one after the other) each pick a group
\* and a photo of it to keep. resolve() locks only its own group row
\* (select_for_update in _lock) and trashes the group's other photos not in
\* the trash yet. The trash is emptied for good after its retention
\* (api.photos.retention.empty_expired_trash).
\*
\* DB = "pg": READ COMMITTED, row locks.  DB = "sqlite": BEGIN IMMEDIATE, the
\* whole transaction holds the one write lock.
\* ViewChecksKeep = TRUE: the request refuses a kept photo already in the
\* trash before the transaction (it stands for DuplicateDetailView, which since
\* 1.8.0 hides the photos another resolve trashed), so only an interleaving can
\* break the promise.
\* Fix = TRUE, the code since 1.8.0: resolve locks the group's photo rows (FOR
\* NO KEY UPDATE in pk order, then the group row, in _lock) and refuses a kept
\* photo that is in the trash (KeptPhotoInTrashError, a 409 from the view).
\* p and q share a hash: a request that keeps by hash keeps a copy out of the
\* trash when the group has one.
EXTENDS Naturals, FiniteSets

CONSTANTS DB, Fix, Requests, ViewChecksKeep

Photos == {"p", "q", "r"}
Groups == {"exact", "visual"}
Members == [g \in Groups |-> IF g = "exact" THEN {"p", "q"} ELSE {"p", "q", "r"}]

VARIABLES trash, pend, group, keep, pc, groupLock, photoLock, dbLock
vars == <<trash, pend, group, keep, pc, groupLock, photoLock, dbLock>>

Init ==
  /\ trash = {}
  /\ pend = [r \in Requests |-> {}]
  /\ group \in [Requests -> Groups]
  /\ keep \in [Requests -> Photos]
  /\ \A r \in Requests : keep[r] \in Members[group[r]]
  /\ pc = [r \in Requests |-> "view"]
  /\ groupLock = [g \in Groups |-> "free"]
  /\ photoLock = [p \in Photos |-> "free"]
  /\ dbLock = "free"

Hash == [p \in Photos |-> IF p = "r" THEN "near" ELSE "exact"]

LiveCopies(r) == {c \in Members[group[r]] \ trash : Hash[c] = Hash[keep[r]]}

\* _photo_to_keep: by id, that photo, in the trash or not; by hash, a member
\* with that hash out of the trash when one is, else one in the trash.
View(r) ==
  /\ pc[r] = "view"
  /\ \E k \in {keep[r]} \cup LiveCopies(r) :
       /\ keep' = [keep EXCEPT ![r] = k]
       /\ pc' = [pc EXCEPT ![r] = IF ViewChecksKeep /\ k \in trash THEN "done" ELSE "begin"]
  /\ UNCHANGED <<trash, pend, group, groupLock, photoLock, dbLock>>

\* transaction.atomic() (SQLite: BEGIN IMMEDIATE takes the write lock).
Begin(r) ==
  /\ pc[r] = "begin"
  /\ DB = "sqlite" => dbLock = "free"
  /\ dbLock' = IF DB = "sqlite" THEN r ELSE dbLock
  /\ pc' = [pc EXCEPT ![r] = "lock"]
  /\ UNCHANGED <<trash, pend, group, keep, groupLock, photoLock>>

\* self._lock(): SELECT ... FOR UPDATE of the group row.
\* Fix: also SELECT ... FOR NO KEY UPDATE of the group's photos, which
\* conflicts with itself and with the trash UPDATE.
Lock(r) ==
  /\ pc[r] = "lock"
  /\ groupLock[group[r]] = "free"
  /\ Fix => \A p \in Members[group[r]] : photoLock[p] = "free"
  /\ groupLock' = [groupLock EXCEPT ![group[r]] = r]
  /\ photoLock' = IF Fix
                    THEN [p \in Photos |-> IF p \in Members[group[r]] THEN r ELSE photoLock[p]]
                    ELSE photoLock
  /\ pc' = [pc EXCEPT ![r] = "trash"]
  /\ UNCHANGED <<trash, pend, group, keep, dbLock>>

\* others = self.photos.exclude(pk=kept).filter(in_trashcan=False);
\* trash_photos(others). Fix: refuse when the kept photo is in the trash.
Trash(r) ==
  /\ pc[r] = "trash"
  /\ IF Fix /\ keep[r] \in trash
       THEN /\ pc' = [pc EXCEPT ![r] = "refuse"]
            /\ UNCHANGED pend
       ELSE /\ pend' = [pend EXCEPT ![r] = (Members[group[r]] \ {keep[r]}) \ trash]
            /\ pc' = [pc EXCEPT ![r] = "commit"]
  /\ UNCHANGED <<trash, group, keep, groupLock, photoLock, dbLock>>

Release(r) ==
  /\ groupLock' = [g \in Groups |-> IF groupLock[g] = r THEN "free" ELSE groupLock[g]]
  /\ photoLock' = [p \in Photos |-> IF photoLock[p] = r THEN "free" ELSE photoLock[p]]
  /\ dbLock' = IF dbLock = r THEN "free" ELSE dbLock

Commit(r) ==
  /\ pc[r] \in {"commit", "refuse"}
  /\ trash' = trash \cup pend[r]
  /\ pend' = [pend EXCEPT ![r] = {}]
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ Release(r)
  /\ UNCHANGED <<group, keep>>

\* The web process is killed inside the transaction: it rolls back.
Crash(r) ==
  /\ pc[r] \in {"lock", "trash", "commit", "refuse"}
  /\ pend' = [pend EXCEPT ![r] = {}]
  /\ pc' = [pc EXCEPT ![r] = "crashed"]
  /\ Release(r)
  /\ UNCHANGED <<trash, group, keep>>

Next == \E r \in Requests : View(r) \/ Begin(r) \/ Lock(r) \/ Trash(r) \/ Commit(r) \/ Crash(r)

Spec == Init /\ [][Next]_vars

TypeOK == trash \subseteq Photos /\ pc \in [Requests -> {"view", "begin", "lock", "trash", "commit", "refuse", "done", "crashed"}]

\* Every resolve keeps a photo, so the photos the groups share keep at least
\* one copy out of the trash.
SomeCopyKept == Photos \ trash # {}
====
