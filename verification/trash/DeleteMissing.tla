---- MODULE DeleteMissing ----
\* Promise (docs user-guide/trash.md "Deleting missing images",
\* user-guide/missing-photos): Remove missing photos deletes the photos whose
\* files are missing; "Move the files back ... and do a rescan" keeps them.
\* Stated per photo: delete_missing_photos never deletes a photo that has a
\* file again when it is deleted.
\*
\* delete_missing_photos (api/albums/auto_albums.py:248) snapshots
\* missing_pks = owned_by(user).missing() (255-257) once, then for each batch
\* of 200 snapshots the AlbumThing and Tag ids (264-269) and runs
\* Photo.objects.filter(pk__in=batch_pks).delete() (270): by pk only, the
\* missing() condition is not asked again. No lock, no transaction around the
\* snapshot, and no check for a running scan (scan_triggers.py:302). A scan
\* meanwhile relinks a photo whose file is back (file_handlers.py:588-611:
\* existing photo by main_file, _adopt_files_into_photo), in its own
\* transaction; the scan can also detach a file that went away
\* (files.py:66 detach_missing_files).
\*
\* Mode = "code": the above, up to 1.7.0. Mode = "fixed", the code since 1.8.0: each batch delete runs in one
\* transaction that locks the batch rows (select_for_update; the scan's
\* through-row INSERT takes a FOR KEY SHARE lock on the photo, so the two
\* serialize on PostgreSQL; SQLite serializes writers) and re-filters
\* .missing() before deleting. Mode = "recheck_unlocked" (mutation of the
\* fix): the re-filter is one statement and the delete another.
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, BatchSize, Mode, MaxScanSteps

VARIABLES missing, deleted, snapshot, todo, phase, checked, scanSteps, bad

vars == <<missing, deleted, snapshot, todo, phase, checked, scanSteps, bad>>

TypeOK ==
  /\ missing \subseteq Photos
  /\ deleted \subseteq Photos
  /\ snapshot \subseteq Photos
  /\ todo \subseteq Photos
  /\ phase \in {"snapshot", "batch", "delete", "done"}
  /\ checked \subseteq Photos
  /\ scanSteps \in 0..MaxScanSteps
  /\ bad \in BOOLEAN

Init ==
  /\ missing \in SUBSET Photos
  /\ deleted = {}
  /\ snapshot = {}
  /\ todo = {}
  /\ phase = "snapshot"
  /\ checked = {}
  /\ scanSteps = 0
  /\ bad = FALSE

Snapshot ==
  /\ phase = "snapshot"
  /\ snapshot' = missing \ deleted
  /\ todo' = snapshot'
  /\ phase' = "batch"
  /\ UNCHANGED <<missing, deleted, checked, scanSteps, bad>>

Min(S) == CHOOSE x \in S : \A y \in S : x <= y
RECURSIVE Smallest(_, _)
Smallest(S, n) == IF n = 0 \/ S = {} THEN {}
                  ELSE LET m == Min(S) IN {m} \cup Smallest(S \ {m}, n - 1)

Batch == Smallest(todo, BatchSize)

Kill(ps) ==
  /\ deleted' = deleted \cup ps
  /\ bad' = (bad \/ (ps \ missing) # {})

\* One batch: batch_qs.delete() (code), or the locked recheck + delete (fixed).
DeleteBatch ==
  /\ phase = "batch"
  /\ todo # {}
  /\ Mode \in {"code", "fixed"}
  /\ IF Mode = "code" THEN Kill(Batch) ELSE Kill(Batch \cap missing)
  /\ todo' = todo \ Batch
  /\ UNCHANGED <<missing, snapshot, phase, checked, scanSteps>>

\* Mutation of the fix: the .missing() re-filter, then the delete by pk.
Recheck ==
  /\ phase = "batch"
  /\ todo # {}
  /\ Mode = "recheck_unlocked"
  /\ checked' = Batch \cap missing
  /\ phase' = "delete"
  /\ UNCHANGED <<missing, deleted, snapshot, todo, scanSteps, bad>>

DeleteChecked ==
  /\ phase = "delete"
  /\ Kill(checked)
  /\ todo' = todo \ Batch
  /\ checked' = {}
  /\ phase' = "batch"
  /\ UNCHANGED <<missing, snapshot, scanSteps>>

Finish ==
  /\ phase = "batch"
  /\ todo = {}
  /\ phase' = "done"
  /\ UNCHANGED <<missing, deleted, snapshot, todo, checked, scanSteps, bad>>

\* The scan finds a photo's file again (group_files_into_photo adopts it).
Relink(p) ==
  /\ scanSteps < MaxScanSteps
  /\ p \in missing /\ p \notin deleted
  /\ missing' = missing \ {p}
  /\ scanSteps' = scanSteps + 1
  /\ UNCHANGED <<deleted, snapshot, todo, phase, checked, bad>>

\* The scan detaches a file that is gone (detach_missing_files).
Detach(p) ==
  /\ scanSteps < MaxScanSteps
  /\ p \notin missing /\ p \notin deleted
  /\ missing' = missing \cup {p}
  /\ scanSteps' = scanSteps + 1
  /\ UNCHANGED <<deleted, snapshot, todo, phase, checked, bad>>

Next ==
  \/ Snapshot \/ DeleteBatch \/ Recheck \/ DeleteChecked \/ Finish
  \/ \E p \in Photos : Relink(p) \/ Detach(p)

Spec == Init /\ [][Next]_vars

\* A photo is deleted only while its files are missing.
OnlyMissingDeleted == ~bad
====
