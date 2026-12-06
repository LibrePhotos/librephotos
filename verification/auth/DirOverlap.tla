---- MODULE DirOverlap ----
\* "No two users may point at overlapping trees" (#2034,
\* api/accounts/directories.py reject_overlap_with_another_user).
\*   Load(r)  : ManageUserViewSet.get_object() reads the target user row.
\*   Check(r) : ManageUserSerializer.apply_scan_directory -> normalize_scan_directory
\*              -> _taken_by_others: reads every other user's committed
\*              scan_directory/upload_directory and library folders and refuses
\*              an overlap. With Lock, claim_directories runs the check again
\*              under the library folders lock (pg_advisory_xact_lock on
\*              PostgreSQL, the IMMEDIATE transaction on SQLite) that every
\*              library folder write takes, in the transaction that saves; the
\*              model folds the first, unlocked check into this one.
\*   Save(r)  : save_user_fields(instance, changed) with FieldSave (only the
\*              changed columns, since #3174); without it instance.save() with
\*              every column as loaded, scan_directory included.
\* r1 sets A's library to R1Target, r2 sets B's to "dsub" (inside "d"), r3
\* (WithStale) edits only A's name.
EXTENDS Naturals

CONSTANTS InitA, R1Target, WithStale, Lock, FieldSave

R == {"r1", "r2", "r3"}
Target == [r \in R |-> IF r = "r2" THEN "B" ELSE "A"]
NewDir == [r \in R |-> IF r = "r1" THEN R1Target ELSE IF r = "r2" THEN "dsub" ELSE "keep"]

Overlap(x, y) ==
  /\ x # "none" /\ y # "none"
  /\ (x = y \/ {x, y} = {"d", "dsub"})

VARIABLES dir, pc, snap, lock
vars == <<dir, pc, snap, lock>>

Init ==
  /\ dir = [u \in {"A", "B"} |-> IF u = "A" THEN InitA ELSE "none"]
  /\ pc = [r \in R |-> IF r = "r3" /\ ~WithStale THEN "done" ELSE "idle"]
  /\ snap = [r \in R |-> "none"]
  /\ lock = "free"

Other(u) == IF u = "A" THEN "B" ELSE "A"

Locks(r) == Lock /\ NewDir[r] # "keep"

Load(r) ==
  /\ pc[r] = "idle"
  /\ (Locks(r) => lock = "free")
  /\ lock' = IF Locks(r) THEN r ELSE lock
  /\ snap' = [snap EXCEPT ![r] = dir[Target[r]]]
  /\ pc' = [pc EXCEPT ![r] = IF NewDir[r] = "keep" THEN "save" ELSE "check"]
  /\ UNCHANGED dir

Check(r) ==
  /\ pc[r] = "check"
  /\ pc' = [pc EXCEPT ![r] = IF Overlap(NewDir[r], dir[Other(Target[r])]) THEN "refused" ELSE "save"]
  /\ lock' = IF Overlap(NewDir[r], dir[Other(Target[r])]) /\ lock = r THEN "free" ELSE lock
  /\ UNCHANGED <<dir, snap>>

Save(r) ==
  /\ pc[r] = "save"
  /\ dir' = [dir EXCEPT ![Target[r]] =
               IF NewDir[r] # "keep" THEN NewDir[r]
               ELSE IF FieldSave THEN dir[Target[r]] ELSE snap[r]]
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ lock' = IF lock = r THEN "free" ELSE lock
  /\ UNCHANGED snap

Crash(r) ==
  /\ pc[r] \in {"check", "save"}
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ lock' = IF lock = r THEN "free" ELSE lock
  /\ UNCHANGED <<dir, snap>>

Next == \E r \in R : Load(r) \/ Check(r) \/ Save(r) \/ Crash(r)

Spec == Init /\ [][Next]_vars

TypeOK == pc \in [R -> {"idle", "check", "save", "refused", "done"}]

NoOverlap == ~Overlap(dir["A"], dir["B"])
====
