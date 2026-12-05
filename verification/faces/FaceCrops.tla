------------------------------ MODULE FaceCrops ------------------------------
(* The crop file of a face and the row that names it.

   api/faces/photo_faces.py: a scan writes the crop, inserts the Face row that
   names it and commits (save_detected_face, _save_scan); Scan Faces cuts the
   crop of a face that has none again (cut_crop).  Files are not part of the
   transaction.

   Write     the scan writes the crop file.
   Insert    face.save() in the transaction.
   Commit    the row is there.
   Fail      the insert or anything later in the transaction fails and it
             rolls back; with CleansUp the file just written is removed.
   Cut, CutSave   cut_crop for the row that is there without a crop: the new
             file, then the row's name in one transaction; with CutChecks only
             while the face is still there, and the file is removed otherwise.
             Without it face.save(update_fields=["image"]) raises, which ended
             the whole Scan Faces job (broken).
   Delete    the face is deleted (a replaced file, Deduplicate Faces): its
             crop goes once the delete commits (the post_delete receiver).

   named is the crop the committed row names (0: none), files the crops on
   disk, row whether there is a committed row. *)
EXTENDS Naturals

CONSTANTS CleansUp, CutChecks

VARIABLES row, named, files, scan, cut, deleted, broken

vars == <<row, named, files, scan, cut, deleted, broken>>

TypeOK ==
  /\ row \in BOOLEAN /\ named \in 0..2 /\ files \subseteq 1..2
  /\ scan \in {"idle", "written", "inserted", "done"}
  /\ cut \in {"idle", "written", "done"}
  /\ deleted \in BOOLEAN /\ broken \in BOOLEAN

Init ==
  /\ row \in BOOLEAN /\ named = 0 /\ files = {}
  /\ scan = IF row THEN "done" ELSE "idle"
  /\ cut = IF row THEN "idle" ELSE "done"
  /\ deleted = FALSE /\ broken = FALSE

Write ==
  /\ scan = "idle" /\ scan' = "written" /\ files' = files \cup {1}
  /\ UNCHANGED <<row, named, cut, deleted, broken>>

Insert ==
  /\ scan = "written" /\ scan' = "inserted"
  /\ UNCHANGED <<row, named, files, cut, deleted, broken>>

Commit ==
  /\ scan = "inserted" /\ scan' = "done"
  /\ row' = TRUE /\ named' = 1
  /\ UNCHANGED <<files, cut, deleted, broken>>

Fail ==
  /\ scan \in {"written", "inserted"} /\ scan' = "done"
  /\ files' = IF CleansUp THEN files \ {1} ELSE files
  /\ UNCHANGED <<row, named, cut, deleted, broken>>

Cut ==
  /\ cut = "idle"
  /\ IF row /\ named = 0
     THEN /\ cut' = "written" /\ files' = files \cup {2}
     ELSE /\ cut' = "done" /\ UNCHANGED files
  /\ UNCHANGED <<row, named, scan, deleted, broken>>

CutSave ==
  /\ cut = "written" /\ cut' = "done"
  /\ IF row
     THEN named' = 2 /\ UNCHANGED <<files, broken>>
     ELSE /\ files' = IF CutChecks THEN files \ {2} ELSE files
          /\ broken' = ~CutChecks
          /\ UNCHANGED named
  /\ UNCHANGED <<row, scan, deleted>>

Delete ==
  /\ row /\ ~deleted /\ deleted' = TRUE
  /\ row' = FALSE /\ named' = 0 /\ files' = files \ {named}
  /\ UNCHANGED <<scan, cut, broken>>

Quiet == scan = "done" /\ cut = "done"

Next == Write \/ Insert \/ Commit \/ Fail \/ Cut \/ CutSave \/ Delete
        \/ (Quiet /\ UNCHANGED vars)

Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Write \/ Insert \/ Commit) /\ WF_vars(Cut \/ CutSave)

NamedCropIsThere == named # 0 => named \in files
NoCropWithoutFace == Quiet => files \subseteq {named}
JobGoesOn == ~broken
FaceGetsItsCrop == <>(Quiet /\ (row => named # 0))
=============================================================================
