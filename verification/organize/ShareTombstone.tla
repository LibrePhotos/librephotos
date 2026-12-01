---- MODULE ShareTombstone ----
\* The delta feed tells a recipient's device about every un-share of a photo
\* by a DeletionLog tombstone, and a share clears the recipient's old
\* tombstone. Promise: once nothing runs, the photo is shared with the
\* recipient exactly when no tombstone of it is logged for them.
\*
\* SetPhotosShared.post (apps/backend/api/views/photos.py) writes the
\* Photo.shared_to rows directly:
\*   share   SRead   the recipient's rows that already exist
\*           SCreate bulk_create the missing rows
\*           SClear  delete the recipient's tombstones of the newly shared photos
\*   unshare UDelete delete the rows
\*           UTomb   bulk_create one tombstone per photo
\* Two requests with opposite values for one photo and recipient (a quick
\* toggle, two tabs, a client retry) run at once.
\* Locked = TRUE is the code: each request runs in one transaction.atomic()
\* that first locks the selected Photo rows in pk order
\* (select_for_update(no_key=True)) on PostgreSQL; on SQLite the transaction
\* begins IMMEDIATE. SLock/ULock take that lock, SClear/UTomb end with the
\* commit.
\* Locked = FALSE is the code before this fix: every statement autocommitted.
\* ShareOnly = TRUE is a mutation: only the share takes the lock.
EXTENDS Naturals

CONSTANTS StartShared, Locked, ShareOnly

VARIABLES shared, tomb, spc, upc, existing, newly, holder

vars == <<shared, tomb, spc, upc, existing, newly, holder>>

TypeOK ==
  /\ shared \in BOOLEAN /\ tomb \in BOOLEAN
  /\ spc \in {"lock", "read", "create", "clear", "done"}
  /\ upc \in {"lock", "delete", "tomb", "done"}
  /\ existing \in BOOLEAN /\ newly \in BOOLEAN
  /\ holder \in {"none", "s", "u"}

Init ==
  /\ shared = StartShared /\ tomb = ~StartShared
  /\ spc = IF Locked THEN "lock" ELSE "read"
  /\ upc = IF Locked /\ ~ShareOnly THEN "lock" ELSE "delete"
  /\ existing = FALSE /\ newly = FALSE
  /\ holder = "none"

Release(who) == holder' = IF holder = who THEN "none" ELSE holder

SLock ==
  /\ spc = "lock" /\ holder = "none" /\ holder' = "s" /\ spc' = "read"
  /\ UNCHANGED <<shared, tomb, upc, existing, newly>>

SRead ==
  /\ spc = "read" /\ existing' = shared /\ spc' = "create"
  /\ UNCHANGED <<shared, tomb, upc, newly, holder>>

SCreate ==
  /\ spc = "create" /\ newly' = ~existing /\ shared' = TRUE /\ spc' = "clear"
  /\ UNCHANGED <<tomb, upc, existing, holder>>

SClear ==
  /\ spc = "clear" /\ tomb' = (tomb /\ ~newly) /\ spc' = "done"
  /\ Release("s")
  /\ UNCHANGED <<shared, upc, existing, newly>>

ULock ==
  /\ upc = "lock" /\ holder = "none" /\ holder' = "u" /\ upc' = "delete"
  /\ UNCHANGED <<shared, tomb, spc, existing, newly>>

UDelete ==
  /\ upc = "delete" /\ shared' = FALSE /\ upc' = "tomb"
  /\ UNCHANGED <<tomb, spc, existing, newly, holder>>

UTomb ==
  /\ upc = "tomb" /\ tomb' = TRUE /\ upc' = "done"
  /\ Release("u")
  /\ UNCHANGED <<shared, spc, existing, newly>>

Next == SLock \/ SRead \/ SCreate \/ SClear \/ ULock \/ UDelete \/ UTomb

Spec == Init /\ [][Next]_vars

Quiet == spc = "done" /\ upc = "done"

UnshareReachesDevice == Quiet => (~shared => tomb)
ShareReachesDevice == Quiet => (shared => ~tomb)
====
