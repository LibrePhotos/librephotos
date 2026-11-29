---- MODULE RemoveGroups ----
\* Promises (api/photos/files.py remove_photo, _dissolve_groups, _unlink_files;
\* docs user-guide/trash.md):
\*  - Files another photo still uses are only unlinked; a file nobody uses any
\*    more is deleted from disk (no orphan File row or disk file left to come
\*    back as a new photo on the next scan).
\*  - All or nothing: a photo stays in the trash with every file it had, or it
\*    is removed and its files are gone (no file left renamed aside).
\*  - Stacks left with one photo or none are dissolved, and a stack is shown in
\*    the timeline through its primary photo (timeline/photos.py:43
\*    shown_in_stack_q), so a stack with live members has a live primary.
\*
\* One process per photo in Removers runs remove_photo (files.py:124) for it,
\* each in its own transaction: _mark_removed (152), _dissolve_groups (221),
\* _unlink_files (165), _stage_for_deletion (184), commit, then the on_commit
\* _delete_staged (207). Under PostgreSQL READ COMMITTED each statement sees
\* committed rows plus the transaction's own writes; on SQLite the IMMEDIATE
\* transaction holds the write lock from its start, so removals serialize.
\* A process can be hard-killed at any point: before the commit the database
\* rolls back but a renamed file stays renamed; after it the on_commit delete
\* never runs.
\*
\* Fix = TRUE models the code since 1.8.0 (FALSE: the code before it): select_for_update on the stack row and
\* on the File row before reading who still uses them, a new primary picked
\* among the live members when the removed photo was it, and (Recover) a
\* startup sweep that puts back a renamed file whose File row survived and
\* deletes one whose row is gone. NoSharedCheck = TRUE is a mutation that drops
\* the "shared" test of _unlink_files.
EXTENDS Naturals, FiniteSets

CONSTANTS A, B, C, Removers, Backend, Kill, Fix, Recover, NoSharedCheck,
          SharedFile, StackInit

None == "none"
Photos == {A, B, C}
PCs == {"mark", "dissolve", "unlink", "stage", "commit", "ondelete", "done", "dead"}

VARIABLES removed, linkF, fileRow, stackOn, members, primary,
          disk, stagedBy, pc, wRemoved, wUnlink, wDelF, wStackUnlink,
          wDissolve, wPrimary, staged, dbLock, stackLock, fileLock

vars == <<removed, linkF, fileRow, stackOn, members, primary, disk, stagedBy,
          pc, wRemoved, wUnlink, wDelF, wStackUnlink, wDissolve, wPrimary,
          staged, dbLock, stackLock, fileLock>>

TypeOK ==
  /\ removed \subseteq Photos
  /\ linkF \subseteq Photos
  /\ fileRow \in BOOLEAN
  /\ stackOn \in BOOLEAN
  /\ members \subseteq Photos
  /\ primary \in Photos \cup {None}
  /\ disk \in {"path", "aside", "gone"}
  /\ stagedBy \in Removers \cup {None}
  /\ pc \in [Removers -> PCs]
  /\ wRemoved \in [Removers -> BOOLEAN]
  /\ wUnlink \in [Removers -> BOOLEAN]
  /\ wDelF \in [Removers -> BOOLEAN]
  /\ wStackUnlink \in [Removers -> BOOLEAN]
  /\ wDissolve \in [Removers -> BOOLEAN]
  /\ wPrimary \in [Removers -> Photos \cup {None, "keep"}]
  /\ staged \in [Removers -> BOOLEAN]
  /\ dbLock \in Removers \cup {None}
  /\ stackLock \in Removers \cup {None}
  /\ fileLock \in Removers \cup {None}

Init ==
  /\ removed = {}
  /\ linkF = SharedFile
  /\ fileRow = (SharedFile # {})
  /\ stackOn = (StackInit # {})
  /\ members = StackInit
  /\ primary = IF StackInit # {} THEN A ELSE None
  /\ disk = IF SharedFile # {} THEN "path" ELSE "gone"
  /\ stagedBy = None
  /\ pc = [p \in Removers |-> "mark"]
  /\ wRemoved = [p \in Removers |-> FALSE]
  /\ wUnlink = [p \in Removers |-> FALSE]
  /\ wDelF = [p \in Removers |-> FALSE]
  /\ wStackUnlink = [p \in Removers |-> FALSE]
  /\ wDissolve = [p \in Removers |-> FALSE]
  /\ wPrimary = [p \in Removers |-> "keep"]
  /\ staged = [p \in Removers |-> FALSE]
  /\ dbLock = None
  /\ stackLock = None
  /\ fileLock = None

\* What a statement of transaction p reads: committed rows plus p's own writes.
RemovedV(p) == removed \cup (IF wRemoved[p] THEN {p} ELSE {})
LinkV(p) == IF wUnlink[p] THEN linkF \ {p} ELSE linkF
MembersV(p) == IF wStackUnlink[p] THEN members \ {p} ELSE members

Free(lock, p) == lock = None \/ lock = p

ClearW(p) ==
  /\ wRemoved' = [wRemoved EXCEPT ![p] = FALSE]
  /\ wUnlink' = [wUnlink EXCEPT ![p] = FALSE]
  /\ wDelF' = [wDelF EXCEPT ![p] = FALSE]
  /\ wStackUnlink' = [wStackUnlink EXCEPT ![p] = FALSE]
  /\ wDissolve' = [wDissolve EXCEPT ![p] = FALSE]
  /\ wPrimary' = [wPrimary EXCEPT ![p] = "keep"]

Release(p) ==
  /\ dbLock' = IF dbLock = p THEN None ELSE dbLock
  /\ stackLock' = IF stackLock = p THEN None ELSE stackLock
  /\ fileLock' = IF fileLock = p THEN None ELSE fileLock

\* transaction.atomic() + _mark_removed: the conditional UPDATE of the photo
\* (still in the trash, not removed). SQLite takes the write lock here.
Mark(p) ==
  /\ pc[p] = "mark"
  /\ Backend = "sqlite" => Free(dbLock, p)
  /\ IF p \notin removed
       THEN /\ wRemoved' = [wRemoved EXCEPT ![p] = TRUE]
            /\ pc' = [pc EXCEPT ![p] = "dissolve"]
            /\ dbLock' = IF Backend = "sqlite" THEN p ELSE dbLock
       ELSE /\ pc' = [pc EXCEPT ![p] = "done"]
            /\ UNCHANGED <<wRemoved, dbLock>>
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, wUnlink, wDelF, wStackUnlink, wDissolve, wPrimary,
                 staged, stackLock, fileLock>>

\* _dissolve_groups: photo.stacks.clear(), then for the stack
\* group.photos.filter(removed=False).count() <= 1 -> clear + delete.
\* Fix: the stack row is locked first and a new primary is picked.
Dissolve(p) ==
  /\ pc[p] = "dissolve"
  /\ Fix => Free(stackLock, p)
  /\ stackLock' = IF Fix THEN p ELSE stackLock
  /\ IF stackOn /\ p \in members
       THEN LET remaining == {q \in MembersV(p) \ {p} : q \notin RemovedV(p)}
                dissolve == Cardinality(remaining) <= 1
            IN /\ wStackUnlink' = [wStackUnlink EXCEPT ![p] = TRUE]
               /\ wDissolve' = [wDissolve EXCEPT ![p] = dissolve]
               /\ IF Fix /\ ~dissolve /\ primary \notin remaining
                    THEN \E q \in remaining : wPrimary' = [wPrimary EXCEPT ![p] = q]
                    ELSE UNCHANGED wPrimary
       ELSE UNCHANGED <<wStackUnlink, wDissolve, wPrimary>>
  /\ pc' = [pc EXCEPT ![p] = "unlink"]
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, wRemoved, wUnlink, wDelF, staged, dbLock, fileLock>>

\* _unlink_files: shared = file.photo_set.exclude(pk=photo.pk).exists();
\* not shared -> file.delete() and its path is staged; photo.files.clear().
Unlink(p) ==
  /\ pc[p] = "unlink"
  /\ Fix => Free(fileLock, p)
  /\ fileLock' = IF Fix THEN p ELSE fileLock
  /\ IF fileRow /\ p \in LinkV(p)
       THEN LET shared == (LinkV(p) \ {p}) # {} /\ ~NoSharedCheck
            IN /\ wUnlink' = [wUnlink EXCEPT ![p] = TRUE]
               /\ wDelF' = [wDelF EXCEPT ![p] = ~shared]
       ELSE UNCHANGED <<wUnlink, wDelF>>
  /\ pc' = [pc EXCEPT ![p] = "stage"]
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, wRemoved, wStackUnlink, wDissolve, wPrimary, staged,
                 dbLock, stackLock>>

\* _stage_for_deletion: os.path.isfile(path) -> os.replace(path, aside).
Stage(p) ==
  /\ pc[p] = "stage"
  /\ IF wDelF[p] /\ disk = "path"
       THEN /\ disk' = "aside"
            /\ stagedBy' = p
            /\ staged' = [staged EXCEPT ![p] = TRUE]
       ELSE UNCHANGED <<disk, stagedBy, staged>>
  /\ pc' = [pc EXCEPT ![p] = "commit"]
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, wRemoved,
                 wUnlink, wDelF, wStackUnlink, wDissolve, wPrimary, dbLock,
                 stackLock, fileLock>>

\* The commit of the atomic block. file.delete() takes every link with it.
Commit(p) ==
  /\ pc[p] = "commit"
  /\ removed' = removed \cup (IF wRemoved[p] THEN {p} ELSE {})
  /\ linkF' = IF wDelF[p] THEN {} ELSE IF wUnlink[p] THEN linkF \ {p} ELSE linkF
  /\ fileRow' = (fileRow /\ ~wDelF[p])
  /\ stackOn' = (stackOn /\ ~wDissolve[p])
  /\ members' = IF wDissolve[p] THEN {}
                ELSE IF wStackUnlink[p] THEN members \ {p} ELSE members
  /\ primary' = IF wDissolve[p] THEN None
                ELSE IF wPrimary[p] # "keep" THEN wPrimary[p] ELSE primary
  /\ pc' = [pc EXCEPT ![p] = "ondelete"]
  /\ ClearW(p)
  /\ Release(p)
  /\ UNCHANGED <<disk, stagedBy, staged>>

\* transaction.on_commit(_delete_staged): os.remove(aside).
OnDelete(p) ==
  /\ pc[p] = "ondelete"
  /\ IF staged[p] /\ stagedBy = p
       THEN /\ disk' = "gone"
            /\ stagedBy' = None
       ELSE UNCHANGED <<disk, stagedBy>>
  /\ staged' = [staged EXCEPT ![p] = FALSE]
  /\ pc' = [pc EXCEPT ![p] = "done"]
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, wRemoved,
                 wUnlink, wDelF, wStackUnlink, wDissolve, wPrimary, dbLock,
                 stackLock, fileLock>>

\* A hard kill: uncommitted writes roll back, a renamed file stays renamed.
Die(p) ==
  /\ Kill
  /\ pc[p] \notin {"done", "dead"}
  /\ pc' = [pc EXCEPT ![p] = "dead"]
  /\ ClearW(p)
  /\ Release(p)
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, staged>>

\* Fix: at start-up, a file renamed aside by a dead process goes back when its
\* File row is still there, and is deleted when it is not.
RecoverAside ==
  /\ Fix /\ Recover
  /\ disk = "aside"
  /\ stagedBy # None
  /\ pc[stagedBy] = "dead"
  /\ disk' = IF fileRow THEN "path" ELSE "gone"
  /\ stagedBy' = None
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, pc,
                 wRemoved, wUnlink, wDelF, wStackUnlink, wDissolve, wPrimary,
                 staged, dbLock, stackLock, fileLock>>

Next ==
  \/ \E p \in Removers :
       Mark(p) \/ Dissolve(p) \/ Unlink(p) \/ Stage(p) \/ Commit(p)
       \/ OnDelete(p) \/ Die(p)
  \/ RecoverAside

Spec == Init /\ [][Next]_vars

Quiescent ==
  /\ \A p \in Removers : pc[p] \in {"done", "dead"}
  /\ ~ENABLED RecoverAside

LivePhotos == Photos \ removed

\* The photos that still use the file: only removing a photo may drop its link.
Users == SharedFile \cap LivePhotos

\* A live photo's file is never deleted, from disk or as a row.
NoLiveFileDeleted == Users # {} => (fileRow /\ Users \subseteq linkF /\ disk # "gone")

\* Once everything has run: the file is on disk at its path, with its row,
\* exactly when a live photo still uses it (no orphan, nothing renamed aside).
FileMatchesRows ==
  Quiescent =>
    /\ (disk = "path") = (Users # {})
    /\ fileRow = (Users # {})
    /\ disk # "aside"

\* A stack with live members shows one of them in the timeline.
StackShown ==
  (stackOn /\ (members \cap LivePhotos) # {}) => primary \in members \cap LivePhotos

\* A stack left with one photo is dissolved.
NoSingletonStack == Quiescent => (stackOn => Cardinality(members) >= 2)
====
