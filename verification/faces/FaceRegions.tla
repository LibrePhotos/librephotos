---- MODULE FaceRegions ----
\* A scan reads the face regions of a file while a rotation goes into it.
\*
\* A file's face regions are placed on the shown picture with the file's own
\* orientation and the turn LibrePhotos adds (Photo.local_orientation). Turns
\* are counted modulo 4: inFile in the file, local in LibrePhotos; total is the
\* turn the user sees, changed only by Rotate.
\*
\*   Rotate       apps/backend/api/metadata/photo_writer.py _turn: local, and
\*                Thumbnail.render_version goes up.
\*   Claim, WriteFile, Adopt
\*                photo_writer.py _fold_rotation_into_file holding the file
\*                (apps/backend/api/metadata/file_claim.py): the file gets the
\*                turn, then _adopt_written_orientation takes it off local and
\*                asks for thumbnails.
\*   Load, Read, Store
\*                apps/backend/api/faces/photo_faces.py extract_faces: the photo,
\*                its regions (read_face_regions), then _save_scan, which starts
\*                again when the picture changed (lock_picture) or, with
\*                ChecksClaim, while the file is being written (_file_is_free).
EXTENDS Naturals

CONSTANTS MaxRotations, MaxFolds, ChecksClaim

VARIABLES inFile, local, total, version, claimed, folded, rotations, folds,
          pc, seenLocal, seenVersion, box

vars == <<inFile, local, total, version, claimed, folded, rotations, folds,
          pc, seenLocal, seenVersion, box>>
writer == <<inFile, local, total, version, claimed, folded, rotations, folds>>
scan == <<pc, seenLocal, seenVersion, box>>

Init ==
  /\ inFile = 0 /\ local = 1 /\ total = 1 /\ version = 0
  /\ claimed = "free" /\ folded = 0 /\ rotations = 0 /\ folds = 0
  /\ pc = "load" /\ seenLocal = 0 /\ seenVersion = 0 /\ box = 0

Rotate ==
  /\ rotations < MaxRotations
  /\ rotations' = rotations + 1
  /\ local' = (local + 1) % 4
  /\ total' = (total + 1) % 4
  /\ version' = version + 1
  /\ UNCHANGED <<inFile, claimed, folded, folds>>
  /\ UNCHANGED scan

Claim ==
  /\ claimed = "free" /\ folds < MaxFolds
  /\ claimed' = "held"
  /\ folds' = folds + 1
  /\ folded' = local
  /\ UNCHANGED <<inFile, local, total, version, rotations>>
  /\ UNCHANGED scan

WriteFile ==
  /\ claimed = "held"
  /\ claimed' = "written"
  /\ inFile' = (inFile + folded) % 4
  /\ UNCHANGED <<local, total, version, folded, rotations, folds>>
  /\ UNCHANGED scan

Adopt ==
  /\ claimed = "written"
  /\ claimed' = "free"
  /\ local' = (local + 4 - folded) % 4
  /\ version' = IF folded = 0 THEN version ELSE version + 1
  /\ UNCHANGED <<inFile, total, folded, rotations, folds>>
  /\ UNCHANGED scan

Load ==
  /\ pc = "load"
  /\ pc' = "read"
  /\ seenLocal' = local
  /\ seenVersion' = version
  /\ UNCHANGED box
  /\ UNCHANGED writer

Read ==
  /\ pc = "read"
  /\ pc' = "store"
  /\ box' = (inFile + seenLocal) % 4
  /\ UNCHANGED <<seenLocal, seenVersion>>
  /\ UNCHANGED writer

Store ==
  /\ pc = "store"
  /\ pc' = IF version = seenVersion /\ (claimed = "free" \/ ~ChecksClaim)
             THEN "stored" ELSE "load"
  /\ UNCHANGED <<seenLocal, seenVersion, box>>
  /\ UNCHANGED writer

Fold == Claim \/ WriteFile \/ Adopt
Scan == Load \/ Read \/ Store

Next == Rotate \/ Fold \/ Scan \/ (pc = "stored" /\ UNCHANGED vars)

Spec == Init /\ [][Next]_vars /\ WF_vars(WriteFile \/ Adopt) /\ WF_vars(Scan)

TypeOK ==
  /\ inFile \in 0..3 /\ local \in 0..3 /\ total \in 0..3 /\ box \in 0..3
  /\ claimed \in {"free", "held", "written"}
  /\ pc \in {"load", "read", "store", "stored"}

\* The region lies where the picture shown at the store has it: every later
\* rotation turns the saved box (FaceScan).
RegionOnTheFace == [][pc' = "stored" /\ pc = "store" => box = total]_vars

EventuallyStored == <>(pc = "stored")
====
