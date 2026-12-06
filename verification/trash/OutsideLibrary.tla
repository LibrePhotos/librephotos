--------------------------- MODULE OutsideLibrary ---------------------------
(* photos/outside_library.py trash_photos_outside_library_job: the admin
   changed a user's library folder and lets a job move the photos outside it
   to the trash, in steps of 500.  Meanwhile the folder is set back or added
   again (accounts/directories.py, photos/library_folders.py), a photo is
   moved into the library (photos/moves.py), restored from the trash, or
   deleted permanently.

   Photos p are outside the library while ~back and their recorded path is
   (p not in moved).  A move takes a while: between MoveBegin and MoveCommit
   the files are already being renamed into the library and the recorded path
   is still the old one.

   List         the job lists the photos outside the library once.
   StepCheck(p), StepTrash(p)  one step, here of one photo
                (_trash_still_outside).  Recheck = TRUE asks again which of
                the step's photos are outside; with StepLock the check and the
                UPDATE are one transaction that shares the library folder lock
                and holds the Photo rows, so no folder change, no claim of a
                move and no commit of one in between.  SkipBusy leaves out a
                photo whose file is claimed or whose move was interrupted.
                The job goes over its list twice, so a photo that was busy
                and stayed outside is trashed at the end (pass).
   SetBack      the folder is the user's again (hold_library_folders).
   MoveBegin(p) photos/files.py _holding_file: the file claim on the Photo
                row, then _refuse_gone: a photo in the trash is not moved.
   MoveCommit(p) _carry_out: Journal.end and record_new_paths, which hold the
                Photo row before the File rows.
   Restore(p)   restore_photos.
   Remove(p)    remove_photo.

   wrong: a photo was put in the trash that was inside the library then, on
   its way into it, or removed. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, Recheck, StepLock, SkipBusy

VARIABLES back, moving, moved, trashed, removed, listed, passes, checking, wrong

vars == <<back, moving, moved, trashed, removed, listed, passes, checking, wrong>>

TypeOK ==
  /\ back \in BOOLEAN /\ wrong \in BOOLEAN
  /\ moving \subseteq Photos /\ moved \subseteq Photos
  /\ trashed \subseteq Photos /\ removed \subseteq Photos
  /\ listed \subseteq Photos /\ checking \subseteq Photos
  /\ passes \in 0..2

Init == /\ back = FALSE /\ moving = {} /\ moved = {} /\ trashed = {}
        /\ removed = {} /\ listed = {} /\ passes = 0 /\ checking = {}
        /\ wrong = FALSE

Outside(p) == ~back /\ p \notin moved /\ p \notin removed /\ p \notin trashed
Busy(p) == p \in moving
Locked(p) == StepLock /\ p \in checking

Pass ==
  /\ listed = {} /\ checking = {} /\ passes < 2
  /\ listed' = {p \in Photos : IF passes = 0 THEN Outside(p) ELSE TRUE}
  /\ passes' = passes + 1
  /\ UNCHANGED <<back, moving, moved, trashed, removed, checking, wrong>>

StepCheck(p) ==
  /\ checking = {} /\ p \in listed
  /\ IF Recheck /\ (~Outside(p) \/ (SkipBusy /\ Busy(p)))
     THEN /\ listed' = listed \ {p}
          /\ UNCHANGED checking
     ELSE /\ checking' = {p}
          /\ UNCHANGED listed
  /\ UNCHANGED <<back, moving, moved, trashed, removed, passes, wrong>>

StepTrash(p) ==
  /\ p \in checking
  /\ wrong' = (wrong \/ back \/ p \in moved \cup moving \cup removed)
  /\ trashed' = trashed \cup {p}
  /\ listed' = listed \ {p}
  /\ checking' = {}
  /\ UNCHANGED <<back, moving, moved, removed, passes>>

SetBack ==
  /\ ~back /\ ~(StepLock /\ checking # {})
  /\ back' = TRUE
  /\ UNCHANGED <<moving, moved, trashed, removed, listed, passes, checking, wrong>>

MoveBegin(p) ==
  /\ p \notin moving \cup moved \cup removed \cup trashed
  /\ ~Locked(p)
  /\ moving' = moving \cup {p}
  /\ UNCHANGED <<back, moved, trashed, removed, listed, passes, checking, wrong>>

MoveCommit(p) ==
  /\ p \in moving /\ ~Locked(p)
  /\ moving' = moving \ {p}
  /\ moved' = moved \cup {p}
  /\ UNCHANGED <<back, trashed, removed, listed, passes, checking, wrong>>

Restore(p) ==
  /\ p \in trashed \ removed
  /\ trashed' = trashed \ {p}
  /\ UNCHANGED <<back, moving, moved, removed, listed, passes, checking, wrong>>

Remove(p) ==
  /\ p \notin removed \cup moving /\ ~Locked(p)
  /\ removed' = removed \cup {p}
  /\ trashed' = trashed \ {p}
  /\ UNCHANGED <<back, moving, moved, listed, passes, checking, wrong>>

Done == passes = 2 /\ listed = {} /\ checking = {}

Next == \/ Pass \/ SetBack
        \/ \E p \in Photos : StepCheck(p) \/ StepTrash(p) \/ MoveBegin(p)
                             \/ MoveCommit(p) \/ Restore(p) \/ Remove(p)
        \/ (Done /\ UNCHANGED vars)

Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Pass)
        /\ WF_vars(\E p \in Photos : StepCheck(p) \/ StepTrash(p))
        /\ \A p \in Photos : WF_vars(MoveCommit(p))

OnlyPhotosOutside == ~wrong
JobEnds == <>Done
=============================================================================
