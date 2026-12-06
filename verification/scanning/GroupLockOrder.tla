---- MODULE GroupLockOrder ----
\* Promise: a scan grouping files into a photo and a permanent delete of that
\* photo never deadlock, and the scan never adopts a file into a photo the
\* delete removed.
\*
\* The photo P is in the trash and holds the group's files; F is the File row
\* of the group's main file. Empty Trash runs remove_photo
\* (api/photos/files.py): _mark_removed, a conditional UPDATE of the photo row
\* (P), then _unlink_files, select_for_update of its File rows (F), then the
\* commit. Meanwhile a rescan groups the files (_photo_for_group in
\* api/directory_watcher/file_handlers.py) and adopts them into P, which
\* writes P (the main file moves to the JPEG of a RAW+JPEG pair).
\*
\* PhotoFirst = FALSE is the code before this fix: the scan locks F
\* (_lock_file_row), looks the photo up, and then writes P, so it takes P
\* after F while the delete takes F after P. PhotoFirst = TRUE: the scan looks
\* the photo up without a lock, locks it (_lock_photo_row), then locks F,
\* looks again and starts over when the answer moved; every locker then takes
\* the photo row before the File row. Rows are PostgreSQL row locks; on SQLite
\* the IMMEDIATE transaction makes each side one step, so no order matters.
\* Recheck = FALSE (mutation): the scan trusts the unlocked lookup.
EXTENDS Naturals

CONSTANTS PhotoFirst, Recheck, MaxRetries

VARIABLES pcS, pcR, lockP, lockF, removed, seen, retries, intoRemoved

vars == <<pcS, pcR, lockP, lockF, removed, seen, retries, intoRemoved>>

Free == "free"

TypeOK ==
  /\ pcS \in {"read", "lockP", "lockF", "check", "writeP", "insert", "done", "failed"}
  /\ pcR \in {"lockP", "lockF", "done"}
  /\ lockP \in {Free, "scan", "remove"}
  /\ lockF \in {Free, "scan", "remove"}
  /\ removed \in BOOLEAN
  /\ seen \in {"P", "none"}
  /\ retries \in 0..MaxRetries
  /\ intoRemoved \in BOOLEAN

Init ==
  /\ pcS = IF PhotoFirst THEN "read" ELSE "lockF"
  /\ pcR = "lockP"
  /\ lockP = Free
  /\ lockF = Free
  /\ removed = FALSE
  /\ seen = "none"
  /\ retries = 0
  /\ intoRemoved = FALSE

\* What _group_photo answers: P until the delete commits.
Lookup == IF removed THEN "none" ELSE "P"

\* The unlocked lookup before the locks (PhotoFirst).
ScanRead ==
  /\ pcS = "read"
  /\ seen' = Lookup
  /\ pcS' = IF Lookup = "P" THEN "lockP" ELSE "lockF"
  /\ UNCHANGED <<pcR, lockP, lockF, removed, retries, intoRemoved>>

\* _lock_photo_row.
ScanLockP ==
  /\ pcS = "lockP"
  /\ lockP = Free
  /\ lockP' = "scan"
  /\ pcS' = "lockF"
  /\ UNCHANGED <<pcR, lockF, removed, seen, retries, intoRemoved>>

\* _lock_file_row.
ScanLockF ==
  /\ pcS = "lockF"
  /\ lockF = Free
  /\ lockF' = "scan"
  /\ pcS' = "check"
  /\ UNCHANGED <<pcR, lockP, removed, seen, retries, intoRemoved>>

ReleaseScan ==
  /\ lockP' = IF lockP = "scan" THEN Free ELSE lockP
  /\ lockF' = IF lockF = "scan" THEN Free ELSE lockF

\* The lookup under the locks. PhotoFirst: start over when it moved.
ScanCheck ==
  /\ pcS = "check"
  /\ IF PhotoFirst /\ Recheck /\ Lookup # seen
     THEN /\ ReleaseScan
          /\ IF retries < MaxRetries
             THEN /\ pcS' = "read"
                  /\ retries' = retries + 1
             ELSE /\ pcS' = "failed"
                  /\ UNCHANGED retries
     ELSE /\ pcS' = IF (IF PhotoFirst /\ ~Recheck THEN seen ELSE Lookup) = "P"
                     THEN "writeP" ELSE "insert"
          /\ UNCHANGED <<lockP, lockF, retries>>
  /\ UNCHANGED <<pcR, removed, seen, intoRemoved>>

\* _adopt_files_into_photo writes P (needs its row lock), then the commit.
ScanWriteP ==
  /\ pcS = "writeP"
  /\ lockP \in {Free, "scan"}
  /\ intoRemoved' = (intoRemoved \/ removed)
  /\ lockP' = Free
  /\ lockF' = Free
  /\ pcS' = "done"
  /\ UNCHANGED <<pcR, removed, seen, retries>>

\* _insert_photo, then the commit.
ScanInsert ==
  /\ pcS = "insert"
  /\ ReleaseScan
  /\ pcS' = "done"
  /\ UNCHANGED <<pcR, removed, seen, retries, intoRemoved>>

\* remove_photo: _mark_removed.
RemoveLockP ==
  /\ pcR = "lockP"
  /\ lockP = Free
  /\ lockP' = "remove"
  /\ pcR' = "lockF"
  /\ UNCHANGED <<pcS, lockF, removed, seen, retries, intoRemoved>>

\* _unlink_files, then the commit.
RemoveLockF ==
  /\ pcR = "lockF"
  /\ lockF = Free
  /\ removed' = TRUE
  /\ lockP' = Free
  /\ pcR' = "done"
  /\ UNCHANGED <<pcS, lockF, seen, retries, intoRemoved>>

Finished ==
  /\ pcS \in {"done", "failed"}
  /\ pcR = "done"
  /\ UNCHANGED vars

Next ==
  \/ ScanRead \/ ScanLockP \/ ScanLockF \/ ScanCheck \/ ScanWriteP \/ ScanInsert
  \/ RemoveLockP \/ RemoveLockF
  \/ Finished

Spec == Init /\ [][Next]_vars

NeverIntoRemoved == ~intoRemoved

ScanNeverGivesUp == pcS # "failed"
====
