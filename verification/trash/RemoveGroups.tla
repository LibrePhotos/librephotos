---- MODULE RemoveGroups ----
\* Promises (api/photos/files.py remove_photo, _dissolve_groups, _unlink_files,
\* sweep_staged_deletions; docs user-guide/trash.md):
\*  - Files another photo still uses are only unlinked; a file nobody uses any
\*    more is deleted from disk (no orphan File row or disk file left to come
\*    back as a new photo on the next scan).
\*  - All or nothing: a photo stays in the trash with every file it had, or it
\*    is removed and its files are gone (no file left renamed aside).
\*  - Stacks left with one photo or none are dissolved, and a stack is shown in
\*    the timeline through its primary photo (timeline/photos.py shown_in_stack_q),
\*    so a removed primary is replaced by a member out of the trash when the
\*    stack has one.
\*
\* One process per photo in Removers runs remove_photo for it: _journal_staging
\* commits one StagedDeletion row per file of the photo before the transaction,
\* then in one transaction _claim_journal (select_for_update of those rows),
\* _mark_removed, _dissolve_groups, _unlink_files, _stage_for_deletion (the
\* rename to the journaled path), commit, then the on_commit _delete_staged,
\* which deletes the renamed file and the journal rows. Under PostgreSQL READ
\* COMMITTED each statement sees committed rows plus the transaction's own
\* writes; on SQLite the IMMEDIATE transaction holds the write lock from its
\* start, so transactions serialize. A process can be hard-killed at any point:
\* before the commit the database rolls back but a renamed file stays renamed;
\* after it the on_commit delete never runs. With Retries a killed removal of
\* the photo is started again once (a second Delete permanently, or the
\* retention's next run).
\*
\* The sweep (sweep_staged_deletions, every 10 minutes in the workers) settles
\* one journal row at a time, in a transaction: select_for_update(skip_locked)
\* of the row, select_for_update of the File row, then the rename back (File row
\* still there) or the delete (gone), and the row's delete. Its lease is not
\* modelled: the sweep may take any row at any time, also one of a removal that
\* is still running in another process (a rolling deploy).
\*
\* Fix = TRUE models the code since 1.8.0 (FALSE: the code before it, without
\* locks, journal or sweep). Mutations: NoSharedCheck drops the shared test of
\* _unlink_files, NoFileLock its select_for_update, LivePrimary = FALSE picks
\* the new primary among all members (trashed ones too), ClaimJournal = FALSE
\* skips _claim_journal, SweepRowLock = FALSE and SweepFileLock = FALSE drop
\* the sweep's row locks. ScanSkipsStaged = FALSE lets a scan index a staged
\* file, SweepByHash = FALSE is the narrow (hash, path) check of the first fix.
EXTENDS Naturals, FiniteSets

CONSTANTS A, B, C, Removers, Backend, Kill, Retries, Fix, Recover,
          NoSharedCheck, NoFileLock, LivePrimary, ClaimJournal,
          SweepRowLock, SweepFileLock, ScanSkipsStaged, SweepByHash,
          CopyElsewhere, RestoreOnAnyRef, SharedFile, StackInit, Trashed

None == "none"
Sweeper == "sweep"
NoRow == <<None, 0>>
Photos == {A, B, C}
Rows == Removers \X {0, 1}
PCs == {"journal", "mark", "dissolve", "unlink", "stage", "commit", "ondelete",
        "done", "dead"}

VARIABLES removed, linkF, fileRow, stackOn, members, primary,
          disk, stagedBy, pc, tries, wRemoved, wUnlink, wDelF, wStackUnlink,
          wDissolve, wPrimary, staged, dbLock, stackLock, fileLock,
          jrows, jHeld, sweepPc, sweepRow, sweepDo, scanRow, copyRow

vars == <<removed, linkF, fileRow, stackOn, members, primary, disk, stagedBy,
          pc, tries, wRemoved, wUnlink, wDelF, wStackUnlink, wDissolve,
          wPrimary, staged, dbLock, stackLock, fileLock, jrows, jHeld,
          sweepPc, sweepRow, sweepDo, scanRow, copyRow>>

sweepVars == <<sweepPc, sweepRow, sweepDo>>

TypeOK ==
  /\ removed \subseteq Photos
  /\ linkF \subseteq Photos
  /\ fileRow \in BOOLEAN
  /\ stackOn \in BOOLEAN
  /\ members \subseteq Photos
  /\ primary \in Photos \cup {None}
  /\ disk \in {"path", "aside", "gone"}
  /\ stagedBy \in Rows \cup {NoRow}
  /\ pc \in [Removers -> PCs]
  /\ tries \in [Removers -> {0, 1}]
  /\ wRemoved \in [Removers -> BOOLEAN]
  /\ wUnlink \in [Removers -> BOOLEAN]
  /\ wDelF \in [Removers -> BOOLEAN]
  /\ wStackUnlink \in [Removers -> BOOLEAN]
  /\ wDissolve \in [Removers -> BOOLEAN]
  /\ wPrimary \in [Removers -> Photos \cup {None, "keep"}]
  /\ staged \in [Removers -> BOOLEAN]
  /\ dbLock \in Removers \cup {None, Sweeper}
  /\ stackLock \in Removers \cup {None}
  /\ fileLock \in Removers \cup {None, Sweeper}
  /\ jrows \subseteq Rows
  /\ jHeld \in [Removers -> BOOLEAN]
  /\ sweepPc \in {"idle", "file", "act"}
  /\ sweepRow \in Rows \cup {NoRow}
  /\ sweepDo \in {"restore", "delete", "keep"}
  /\ scanRow \in {"none", "moved", "new"}
  /\ copyRow \in BOOLEAN

Init ==
  /\ removed = {}
  /\ linkF = SharedFile
  /\ fileRow = (SharedFile # {})
  /\ stackOn = (StackInit # {})
  /\ members = StackInit
  /\ primary = IF StackInit # {} THEN A ELSE None
  /\ disk = IF SharedFile # {} THEN "path" ELSE "gone"
  /\ stagedBy = NoRow
  /\ pc = [p \in Removers |-> "journal"]
  /\ tries = [p \in Removers |-> 0]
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
  /\ jrows = {}
  /\ jHeld = [p \in Removers |-> FALSE]
  /\ sweepPc = "idle"
  /\ sweepRow = NoRow
  /\ sweepDo = "keep"
  /\ scanRow = "none"
  /\ copyRow = FALSE

InTrash == Removers \cup Trashed
Visible == Photos \ (removed \cup InTrash)

Row(p) == <<p, tries[p]>>
Journaled(p) == Fix /\ p \in SharedFile
SweepHolds(r) == sweepPc # "idle" /\ sweepRow = r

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
  /\ jHeld' = [jHeld EXCEPT ![p] = FALSE]

\* _journal_staging: one StagedDeletion row per file, committed on its own
\* before the transaction (an autocommit write; on SQLite it waits for the
\* write lock).
Journal(p) ==
  /\ pc[p] = "journal"
  /\ (Journaled(p) /\ Backend = "sqlite") => dbLock = None
  /\ jrows' = IF Journaled(p) THEN jrows \cup {Row(p)} ELSE jrows
  /\ pc' = [pc EXCEPT ![p] = "mark"]
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, tries, wRemoved, wUnlink, wDelF, wStackUnlink,
                 wDissolve, wPrimary, staged, dbLock, stackLock, fileLock,
                 jHeld, sweepVars, scanRow, copyRow>>

\* transaction.atomic(), _claim_journal (select_for_update of the journal rows;
\* a missing row raises StagingNotJournaledError and rolls back) and _mark_removed:
\* the conditional UPDATE of the photo. SQLite takes the write lock here.
Mark(p) ==
  /\ pc[p] = "mark"
  /\ Backend = "sqlite" => Free(dbLock, p)
  /\ (Journaled(p) /\ ClaimJournal) => ~SweepHolds(Row(p))
  /\ IF Journaled(p) /\ ClaimJournal /\ Row(p) \notin jrows
       THEN /\ pc' = [pc EXCEPT ![p] = "done"]
            /\ UNCHANGED <<wRemoved, dbLock, jHeld, jrows>>
       ELSE IF p \notin removed
       THEN /\ wRemoved' = [wRemoved EXCEPT ![p] = TRUE]
            /\ pc' = [pc EXCEPT ![p] = "dissolve"]
            /\ dbLock' = IF Backend = "sqlite" THEN p ELSE dbLock
            /\ jHeld' = [jHeld EXCEPT ![p] = Journaled(p) /\ ClaimJournal]
            /\ UNCHANGED jrows
       ELSE /\ pc' = [pc EXCEPT ![p] = "done"]
            /\ jrows' = jrows \ {Row(p)}
            /\ UNCHANGED <<wRemoved, dbLock, jHeld>>
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, tries, wUnlink, wDelF, wStackUnlink, wDissolve,
                 wPrimary, staged, stackLock, fileLock, sweepVars, scanRow, copyRow>>

\* _dissolve_groups: select_for_update of the stacks the photo is in (none,
\* no lock), photo.stacks.clear(), group.photos.filter(removed=False).count()
\* <= 1 -> clear + delete; otherwise auto_select_primary() when the photo was
\* the primary, which prefers members out of the trash.
Dissolve(p) ==
  LET inStack == stackOn /\ p \in members
      lockIt == Fix /\ inStack
  IN
  /\ pc[p] = "dissolve"
  /\ lockIt => Free(stackLock, p)
  /\ stackLock' = IF lockIt THEN p ELSE stackLock
  /\ IF inStack
       THEN LET remaining == {q \in MembersV(p) \ {p} : q \notin RemovedV(p)}
                live == remaining \ InTrash
                pool == IF LivePrimary /\ live # {} THEN live ELSE remaining
                dissolve == Cardinality(remaining) <= 1
            IN /\ wStackUnlink' = [wStackUnlink EXCEPT ![p] = TRUE]
               /\ wDissolve' = [wDissolve EXCEPT ![p] = dissolve]
               /\ IF Fix /\ ~dissolve /\ primary = p
                    THEN \E q \in pool : wPrimary' = [wPrimary EXCEPT ![p] = q]
                    ELSE UNCHANGED wPrimary
       ELSE UNCHANGED <<wStackUnlink, wDissolve, wPrimary>>
  /\ pc' = [pc EXCEPT ![p] = "unlink"]
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, tries, wRemoved, wUnlink, wDelF, staged, dbLock,
                 fileLock, jrows, jHeld, sweepVars, scanRow, copyRow>>

\* _unlink_files: select_for_update of the photo's File rows, then
\* shared = file.photo_set.exclude(pk=photo.pk).exists();
\* not shared -> file.delete() and its path is staged; photo.files.clear().
Unlink(p) ==
  LET hasFile == fileRow /\ p \in linkF
      lockIt == Fix /\ ~NoFileLock /\ hasFile
  IN
  /\ pc[p] = "unlink"
  /\ lockIt => Free(fileLock, p)
  /\ fileLock' = IF lockIt THEN p ELSE fileLock
  /\ IF fileRow /\ p \in LinkV(p)
       THEN LET shared == (LinkV(p) \ {p}) # {} /\ ~NoSharedCheck
            IN /\ wUnlink' = [wUnlink EXCEPT ![p] = TRUE]
               /\ wDelF' = [wDelF EXCEPT ![p] = ~shared]
       ELSE UNCHANGED <<wUnlink, wDelF>>
  /\ pc' = [pc EXCEPT ![p] = "stage"]
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, tries, wRemoved, wStackUnlink, wDissolve, wPrimary,
                 staged, dbLock, stackLock, jrows, jHeld, sweepVars, scanRow, copyRow>>

\* _stage_for_deletion: os.path.isfile(path) -> os.replace(path, staged_path)
\* with the staged_path of the attempt's journal row.
Stage(p) ==
  /\ pc[p] = "stage"
  /\ IF wDelF[p] /\ (disk = "path" \/ (disk = "aside" /\ scanRow = "moved"))
       THEN /\ disk' = "aside"
            /\ stagedBy' = Row(p)
            /\ staged' = [staged EXCEPT ![p] = TRUE]
       ELSE UNCHANGED <<disk, stagedBy, staged>>
  /\ pc' = [pc EXCEPT ![p] = "commit"]
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, tries,
                 wRemoved, wUnlink, wDelF, wStackUnlink, wDissolve, wPrimary,
                 dbLock, stackLock, fileLock, jrows, jHeld, sweepVars, scanRow, copyRow>>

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
  /\ scanRow' = IF wDelF[p] /\ scanRow = "moved" THEN "none" ELSE scanRow
  /\ ClearW(p)
  /\ Release(p)
  /\ UNCHANGED <<disk, stagedBy, tries, staged, jrows, sweepVars, copyRow>>

\* transaction.on_commit(_delete_staged): os.remove of the renamed file, then
\* the delete of the attempt's journal rows (it waits for a sweep holding one).
OnDelete(p) ==
  /\ pc[p] = "ondelete"
  /\ (Journaled(p) /\ Backend = "sqlite") => dbLock = None
  /\ Journaled(p) => ~SweepHolds(Row(p))
  /\ IF staged[p] /\ stagedBy = Row(p)
       THEN /\ disk' = "gone"
            /\ stagedBy' = NoRow
       ELSE UNCHANGED <<disk, stagedBy>>
  /\ staged' = [staged EXCEPT ![p] = FALSE]
  /\ jrows' = jrows \ {Row(p)}
  /\ pc' = [pc EXCEPT ![p] = "done"]
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, tries,
                 wRemoved, wUnlink, wDelF, wStackUnlink, wDissolve, wPrimary,
                 dbLock, stackLock, fileLock, jHeld, sweepVars, scanRow, copyRow>>

\* A hard kill: uncommitted writes roll back, a renamed file stays renamed,
\* committed journal rows stay.
Die(p) ==
  /\ Kill
  /\ pc[p] \notin {"done", "dead"}
  /\ pc' = [pc EXCEPT ![p] = "dead"]
  /\ ClearW(p)
  /\ Release(p)
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, tries, staged, jrows, sweepVars, scanRow, copyRow>>

\* The photo's removal is started again after a kill.
Retry(p) ==
  /\ Retries
  /\ pc[p] = "dead"
  /\ tries[p] = 0
  /\ tries' = [tries EXCEPT ![p] = 1]
  /\ pc' = [pc EXCEPT ![p] = "journal"]
  /\ staged' = [staged EXCEPT ![p] = FALSE]
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, wRemoved, wUnlink, wDelF, wStackUnlink, wDissolve,
                 wPrimary, dbLock, stackLock, fileLock, jrows, jHeld, sweepVars, scanRow, copyRow>>

\* _settle_staged: transaction.atomic() (SQLite: the write lock) and
\* select_for_update(skip_locked=True) of one journal row.
SweepLock ==
  /\ Fix /\ Recover
  /\ sweepPc = "idle"
  /\ Backend = "sqlite" => dbLock = None
  /\ \E r \in jrows :
       /\ SweepRowLock => ~(jHeld[r[1]] /\ r = Row(r[1]))
       /\ sweepRow' = r
  /\ sweepPc' = "file"
  /\ dbLock' = IF Backend = "sqlite" THEN Sweeper ELSE dbLock
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, pc, tries, wRemoved, wUnlink, wDelF, wStackUnlink,
                 wDissolve, wPrimary, staged, stackLock, fileLock, jrows,
                 jHeld, sweepDo, scanRow, copyRow>>

\* _paths_in_use: select_for_update of every File row with the journaled hash
\* or either path, and the FileCopy rows of the hash or either path; it waits
\* for a removal that deleted the row and has not ended yet. A row at the
\* staged path keeps the file there, one at the original path restores it,
\* same-hash rows only at other paths that are on disk delete it (the content
\* lives on there), none deletes it. RestoreOnAnyRef = TRUE is the rule of the
\* third fix: any reference restores it. SweepByHash = FALSE is the check of the first fix: only a File
\* row with the journaled hash and original path restores, everything else
\* deletes.
SweepFile ==
  /\ sweepPc = "file"
  /\ SweepFileLock => Free(fileLock, Sweeper)
  /\ fileLock' = IF SweepFileLock /\ (fileRow \/ scanRow # "none")
                   THEN Sweeper ELSE fileLock
  /\ sweepDo' = IF SweepByHash
                  THEN IF scanRow # "none" THEN "keep"
                       ELSE IF fileRow THEN "restore"
                       ELSE IF copyRow /\ RestoreOnAnyRef THEN "restore"
                       ELSE "delete"
                  ELSE IF fileRow /\ scanRow # "moved" THEN "restore" ELSE "delete"
  /\ sweepPc' = "act"
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, pc, tries, wRemoved, wUnlink, wDelF, wStackUnlink,
                 wDissolve, wPrimary, staged, dbLock, stackLock, jrows, jHeld,
                 sweepRow, scanRow, copyRow>>

\* _restore_staged / _discard_staged, the row's delete and the commit.
SweepAct ==
  /\ sweepPc = "act"
  /\ IF disk = "aside" /\ stagedBy = sweepRow /\ sweepDo # "keep"
       THEN /\ disk' = IF sweepDo = "restore" THEN "path" ELSE "gone"
            /\ stagedBy' = NoRow
       ELSE UNCHANGED <<disk, stagedBy>>
  /\ jrows' = jrows \ {sweepRow}
  /\ sweepPc' = "idle"
  /\ sweepRow' = NoRow
  /\ sweepDo' = "keep"
  /\ dbLock' = IF dbLock = Sweeper THEN None ELSE dbLock
  /\ fileLock' = IF fileLock = Sweeper THEN None ELSE fileLock
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, pc, tries,
                 wRemoved, wUnlink, wDelF, wStackUnlink, wDissolve, wPrimary,
                 staged, stackLock, jHeld, scanRow, copyRow>>

\* A library scan finds a staged file (its bytes hash to the removed File row)
\* and indexes it: get_or_create_file moves the File row onto it when that
\* row's own path is gone (take_over_copy), or creates a new row at the staged
\* path when the removal committed. ScanSkipsStaged (the walker's left_out,
\* is_valid_media and get_or_create_file refuse *.librephotos-deleting) turns
\* it off; with it on, it is a scan of 1.7.0 during a rolling deploy, and it
\* only reaches a file whose staging process died (a live one deletes or puts
\* back its file a few statements after the rename), and not between the
\* sweep's reference check and its delete of that file (one statement).
ScanFinds ==
  /\ ~ScanSkipsStaged
  /\ disk = "aside"
  /\ scanRow = "none"
  /\ stagedBy # NoRow
  /\ pc[stagedBy[1]] = "dead" \/ tries[stagedBy[1]] # stagedBy[2]
  /\ ~(sweepPc = "act" /\ sweepRow = stagedBy)
  /\ fileLock = None
  /\ Backend = "sqlite" => dbLock = None
  /\ scanRow' = IF fileRow THEN "moved" ELSE "new"
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, pc, tries, wRemoved, wUnlink, wDelF, wStackUnlink,
                 wDissolve, wPrimary, staged, dbLock, stackLock, fileLock,
                 jrows, jHeld, sweepVars, copyRow>>

\* A scan indexes an exact copy of the file in another folder after the File
\* row was deleted: a new File row with the same hash at a path that is on disk.
IndexCopy ==
  /\ CopyElsewhere
  /\ ~copyRow
  /\ ~fileRow
  /\ scanRow = "none"
  /\ fileLock = None
  /\ Backend = "sqlite" => dbLock = None
  /\ copyRow' = TRUE
  /\ UNCHANGED <<removed, linkF, fileRow, stackOn, members, primary, disk,
                 stagedBy, pc, tries, wRemoved, wUnlink, wDelF, wStackUnlink,
                 wDissolve, wPrimary, staged, dbLock, stackLock, fileLock,
                 jrows, jHeld, sweepVars, scanRow>>

Next ==
  \/ \E p \in Removers :
       Journal(p) \/ Mark(p) \/ Dissolve(p) \/ Unlink(p) \/ Stage(p)
       \/ Commit(p) \/ OnDelete(p) \/ Die(p) \/ Retry(p)
  \/ SweepLock \/ SweepFile \/ SweepAct \/ ScanFinds \/ IndexCopy

Spec == Init /\ [][Next]_vars

Quiescent ==
  /\ \A p \in Removers : pc[p] \in {"done", "dead"}
  /\ sweepPc = "idle"
  /\ ~ENABLED SweepLock

LivePhotos == Photos \ removed

\* The photos that still use the file: only removing a photo may drop its link.
Users == SharedFile \cap LivePhotos

\* A live photo's file is never deleted, from disk or as a row.
NoLiveFileDeleted == Users # {} => (fileRow /\ Users \subseteq linkF /\ disk # "gone")

\* Once everything has run: the file is on disk at its path, with its row,
\* exactly when a live photo still uses it (no orphan, nothing renamed aside).
FileMatchesRows ==
  (Quiescent /\ scanRow = "none") =>
    /\ (disk = "path") = (Users # {})
    /\ fileRow = (Users # {})
    /\ disk # "aside"

\* A stack never keeps a removed primary, and a primary picked by a removal
\* (any but A, the initial one) is out of the trash when a member is.
StackShown ==
  stackOn =>
    /\ primary \notin removed
    /\ (primary # A /\ members \cap Visible # {}) => primary \in Visible

\* A stack left with one photo is dissolved.
NoSingletonStack == Quiescent => (stackOn => Cardinality(members) >= 2)
\* A file a scan indexed at its staged path keeps its file there.
ScannedFileKept == scanRow # "none" => disk = "aside"
\* A committed permanent delete stays deleted when an exact copy is indexed
\* elsewhere: the file never comes back at its path.
CopyKeepsDeleteDone == (Users = {} /\ copyRow) => disk # "path"
====
