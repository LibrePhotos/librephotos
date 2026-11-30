---- MODULE LibraryFolderOverlap ----
\* "No two users' folders overlap" (api/accounts/directories.py). Two admin
\* requests at once (two admins, two tabs, or a retried POST): ra adds folder
\* "d" to alice's library, rb gives bob "dsub" (inside "d").
\*   ra = ManageLibraryFoldersView.post -> add_library_folder
\*        (api/photos/library_folders.py): normalize_library_folder, then in
\*        transaction.atomic() hold_library_folders, normalize_library_folder
\*        again and LibraryFolder.objects.create.
\*   rb = the same for bob (RbKind = "folder"), or bob's scan directory
\*        through ManageUserSerializer.update: normalize_scan_directory, then
\*        in transaction.atomic() claim_directories (the lock and the overlap
\*        check again) and save_user_fields (RbKind = "scandir").
\* Check(r) reads every other user's committed folders and directories
\* (_taken_by_others); Insert(r) writes; Commit(r). The checks before the
\* lock only answer early; the model keeps the one under the lock.
\* PostgreSQL READ COMMITTED: without the lock the check sees only commits.
\* SQLite: atomic() is BEGIN IMMEDIATE, so a folder add's Check..Commit
\* holds the write lock; before this fix the scan-directory path took it only
\* for its save.
\* Fixed (the code): every library folder write takes one lock
\* (hold_library_folders, pg_advisory_xact_lock on PostgreSQL; on SQLite the
\* check runs inside the IMMEDIATE transaction) around Check..Commit.
\* Fixed = FALSE is the code before it; LockScanDir = FALSE the mutation that
\* locks folder adds only.
EXTENDS Naturals

CONSTANTS Db, RbKind, Fixed, LockScanDir

R == {"ra", "rb"}
Path == [r \in R |-> IF r = "ra" THEN "d" ELSE "dsub"]
UserOf == [r \in R |-> IF r = "ra" THEN "alice" ELSE "bob"]

VARIABLES committed, pc, lock
vars == <<committed, pc, lock>>

Init ==
  /\ committed = [u \in {"alice", "bob"} |-> {}]
  /\ pc = [r \in R |-> "idle"]
  /\ lock = "free"

Overlap(x, y) == x = y \/ {x, y} = {"d", "dsub"}

Clear(r) == \A p \in committed[IF UserOf[r] = "alice" THEN "bob" ELSE "alice"] : ~Overlap(p, Path[r])

\* Which request holds the lock over Check..Commit.
Locks(r) ==
  IF Fixed THEN (r = "ra" \/ RbKind = "folder" \/ LockScanDir)
  ELSE Db = "sqlite" /\ (r = "ra" \/ RbKind = "folder")

Begin(r) ==
  /\ pc[r] = "idle"
  /\ IF Locks(r) THEN lock = "free" /\ lock' = r ELSE UNCHANGED lock
  /\ pc' = [pc EXCEPT ![r] = "check"]
  /\ UNCHANGED committed

\* SQLite: a write outside the IMMEDIATE lock still waits for it.
Writable(r) == Locks(r) \/ ~(Db = "sqlite") \/ lock = "free"

Check(r) ==
  /\ pc[r] = "check"
  /\ pc' = [pc EXCEPT ![r] = IF Clear(r) THEN "insert" ELSE "done"]
  /\ lock' = IF ~Clear(r) /\ lock = r THEN "free" ELSE lock
  /\ UNCHANGED committed

Insert(r) ==
  /\ pc[r] = "insert"
  /\ Writable(r)
  /\ committed' = [committed EXCEPT ![UserOf[r]] = @ \cup {Path[r]}]
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ lock' = IF lock = r THEN "free" ELSE lock

\* Killed mid-request: the transaction rolls back, the lock goes with it.
Kill(r) ==
  /\ pc[r] \in {"check", "insert"}
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ lock' = IF lock = r THEN "free" ELSE lock
  /\ UNCHANGED committed

Next == \E r \in R : Begin(r) \/ Check(r) \/ Insert(r) \/ Kill(r)

Spec == Init /\ [][Next]_vars

TypeOK == pc \in [R -> {"idle", "check", "insert", "done"}]

NoTwoOwners ==
  \A p \in committed["alice"], q \in committed["bob"] : ~Overlap(p, q)
====
