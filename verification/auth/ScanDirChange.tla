---- MODULE ScanDirChange ----
\* User A's library moves from folder "old" to "new" while A's scan runs, and
\* the admin then gives "old" to user C (allowed: A no longer holds it).
\*   Walk      : scan_photos -> _scan_roots / _discover_scan_paths walk the
\*               library as read when the job started, then _queue_scan_work
\*               enqueues handle_file_group(user, paths, job_id, library=<the
\*               Library.version it read>) per group
\*               (api/directory_watcher/scan_jobs.py).
\*   Import(g) : handle_file_group -> _handle_media_group ->
\*               group_files_into_photo -> _photo_for_group creates the Photo
\*               for the queued paths (api/directory_watcher/file_handlers.py).
\*   Move      : ManageUserSerializer.update -> claim_directories +
\*               save_user_fields (api/serializers/user.py); every other
\*               library change (a library folder added or removed, a folder
\*               left out, the upload folder) takes the same lock.
\*   Give      : the same for C, "old" passes the overlap check.
\*   ScanC     : C's scan imports the files of "old" for C.
\* Recheck = "none": Import never looks at A's library (the code before this
\* fix). "unlocked": Import checks the paths against A's library first, then
\* imports (two steps; _handle_media_group's early left_library check alone).
\* "locked" is the code: _require_library takes the library folders lock
\* shared (pg_advisory_xact_lock_shared on PostgreSQL, the IMMEDIATE
\* transaction on SQLite) in the transaction that inserts the Photo, reads A's
\* library again and imports only when its version is the one the walk saw or
\* every path is still in it; Move takes that lock exclusively.
\* "lockedSkip" is a mutation: the locked check that never imports, which
\* ImportsWhileUnmoved catches (over-skipping).
EXTENDS Naturals

CONSTANTS Recheck

G == {"g1", "g2"}

VARIABLES aDir, cDir, queued, pc, aPhotos, cPhotos, badImport
vars == <<aDir, cDir, queued, pc, aPhotos, cPhotos, badImport>>

Init ==
  /\ aDir = "old"
  /\ cDir = "none"
  /\ queued = {}
  /\ pc = [g \in G |-> "none"]
  /\ aPhotos = {}
  /\ cPhotos = {}
  /\ badImport = FALSE

Walk ==
  /\ queued = {} /\ \A g \in G : pc[g] = "none"
  /\ queued' = G
  /\ pc' = [g \in G |-> "queued"]
  /\ UNCHANGED <<aDir, cDir, aPhotos, cPhotos, badImport>>

DoImport(g) ==
  /\ aPhotos' = aPhotos \cup {g}
  /\ badImport' = (badImport \/ aDir # "old")
  /\ pc' = [pc EXCEPT ![g] = "done"]

Import(g) ==
  /\ pc[g] = "queued"
  /\ CASE Recheck = "none" -> DoImport(g)
       [] Recheck = "locked" ->
            IF aDir = "old" THEN DoImport(g)
            ELSE /\ pc' = [pc EXCEPT ![g] = "done"] /\ UNCHANGED <<aPhotos, badImport>>
       [] Recheck = "lockedSkip" ->
            /\ pc' = [pc EXCEPT ![g] = "done"] /\ UNCHANGED <<aPhotos, badImport>>
       [] Recheck = "unlocked" ->
            /\ pc' = [pc EXCEPT ![g] = IF aDir = "old" THEN "checked" ELSE "done"]
            /\ UNCHANGED <<aPhotos, badImport>>
  /\ UNCHANGED <<aDir, cDir, queued, cPhotos>>

ImportChecked(g) ==
  /\ pc[g] = "checked"
  /\ DoImport(g)
  /\ UNCHANGED <<aDir, cDir, queued, cPhotos>>

\* A worker killed mid-group: the queue gives the group to another worker.
Crash(g) ==
  /\ pc[g] = "checked"
  /\ pc' = [pc EXCEPT ![g] = "queued"]
  /\ UNCHANGED <<aDir, cDir, queued, aPhotos, cPhotos, badImport>>

Move ==
  /\ aDir = "old"
  /\ aDir' = "new"
  /\ UNCHANGED <<cDir, queued, pc, aPhotos, cPhotos, badImport>>

Give ==
  /\ cDir = "none" /\ aDir # "old"
  /\ cDir' = "old"
  /\ UNCHANGED <<aDir, queued, pc, aPhotos, cPhotos, badImport>>

ScanC ==
  /\ cDir = "old" /\ cPhotos # G
  /\ cPhotos' = G
  /\ UNCHANGED <<aDir, cDir, queued, pc, aPhotos, badImport>>

Next == Walk \/ Move \/ Give \/ ScanC \/ \E g \in G : Import(g) \/ ImportChecked(g) \/ Crash(g)

Spec == Init /\ [][Next]_vars

TypeOK == pc \in [G -> {"none", "queued", "checked", "done"}]

\* A file is imported into A's library only while it lies in A's library.
NoImportOutsideLibrary == ~badImport

\* A group whose library never moved is imported: the check skips nothing
\* it should not. Move is one way, so aDir = "old" means it never ran.
ImportsWhileUnmoved ==
  (aDir = "old" /\ queued = G /\ \A g \in G : pc[g] = "done") => aPhotos = G

\* Not checked: what C's scan does with a file A already owns depends on the
\* scan's known-path test (#2034 docstring: skips or takes over), not modelled.
OneOwner == aPhotos \cap cPhotos = {} \/ cDir = "none"
====
