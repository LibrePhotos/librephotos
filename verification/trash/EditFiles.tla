------------------------------ MODULE EditFiles ------------------------------
(* photos/file_removal.py: the rendition and the preview of an edit whose row goes
   with its photo.  A photo removed more than 30 days ago is purged while the
   same file, added again under the same image_hash, is edited.  Both photos'
   edit files have the same names.

   RowStays     the photo stays and only forgets its edit (editing/renditions.py
                forget_edit): its picture was replaced, or a video stands in for
                it (follow_main_file), or the user reverts the edit
                (_store -> _after_store).  Its PhotoEdit row shows nothing then.
                "purge" below is that transaction.
   Unchecked    forget_edit and _after_store before 1.8.0: the files go whoever else has an edit.
   CountsEmpty  an edit that shows nothing counts as one that has files.

   Check        remove_files_of_deleted_edit, the post_delete receiver.
                Locked = FALSE (before 1.8.0): another photo's edit is looked
                for here, inside the purge's transaction; TRUE: nothing is
                decided yet.
   Commit       the purge commits.
   Remove       the on_commit hook.  Locked = TRUE (_remove_unless_edited):
                in one transaction the PhotoEdit and Photo rows with the hash
                are locked (lock_shown_edits) and the files go only when no edit is left; FALSE:
                they go when Check found none.
   SaveStart, SaveCommit   editing/renditions.py _store of the photo added
                again: under its Photo row lock the preview is installed and
                the PhotoEdit row committed.
   Rendition    render_rendition: the full-size rendition, "ready".  An edit
                whose rendition is ready and gone is served at preview size
                for good. *)
CONSTANTS Locked, RowStays, Unchecked, CountsEmpty

VARIABLES purge, found, save, files

vars == <<purge, found, save, files>>

TypeOK ==
  /\ purge \in {"start", "checked", "committed", "done"}
  /\ found \in BOOLEAN
  /\ save \in {"none", "storing", "stored", "ready"}
  /\ files \in {"old", "none", "new"}

Init == purge = "start" /\ found = FALSE /\ save = "none" /\ files = "old"

Check ==
  /\ purge = "start"
  /\ found' = (save \in {"stored", "ready"})
  /\ purge' = "checked"
  /\ UNCHANGED <<save, files>>

Commit ==
  /\ purge = "checked"
  /\ purge' = "committed"
  /\ UNCHANGED <<found, save, files>>

Remove ==
  /\ purge = "committed"
  /\ Locked => save # "storing"
  /\ purge' = "done"
  /\ LET other == IF Locked THEN save \in {"stored", "ready"} ELSE found
         edited == ~Unchecked /\ (other \/ (RowStays /\ CountsEmpty))
     IN files' = IF edited THEN files ELSE "none"
  /\ UNCHANGED <<found, save>>

SaveStart ==
  /\ save = "none"
  /\ save' = "storing"
  /\ files' = "new"
  /\ UNCHANGED <<purge, found>>

SaveCommit ==
  /\ save = "storing"
  /\ save' = "stored"
  /\ UNCHANGED <<purge, found, files>>

Rendition ==
  /\ save = "stored"
  /\ save' = "ready"
  /\ files' = "new"
  /\ UNCHANGED <<purge, found>>

Next == Check \/ Commit \/ Remove \/ SaveStart \/ SaveCommit \/ Rendition
        \/ (purge = "done" /\ save \in {"none", "ready"} /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars /\ WF_vars(Check \/ Commit \/ Remove)

EditKeepsItsFiles == save = "ready" => files = "new"
OldFilesGo == <>(files # "old")
=============================================================================
