------------------------------ MODULE FaceCrops ------------------------------
(* The crop file of a face, the row that names it, and the measures stored
   with the row.

   api/faces/photo_faces.py: a scan writes the crop, inserts the Face row that
   names it and commits (save_detected_face, _save_scan); Scan Faces cuts the
   crop of a face that has none again (cut_crop).  Files are not part of the
   transaction.  The row also keeps how sharp its crop is and how large its
   box is on the big thumbnail; api/faces/measures.py measure_faces measures
   the faces that have none, in the measure_faces upgrade task and from the
   measure_faces command, reading without a lock and storing under the
   photo's lock, as cut_crop does.

   Write     the scan writes the crop file.
   Insert    face.save() in the transaction.
   Commit    the row is there, with the sharpness of its crop and the relative
             size of its box on the thumbnail _save_scan checked (FaceScan).
   Fail      the insert or anything later in the transaction fails and it
             rolls back; with CleansUp the file just written is removed.
   Cut, CutSave   cut_crop for the row that is there without a crop: the new
             file, cut from the box on the thumbnail of that moment, then the
             row's name in one transaction; with CutChecks only while the face
             is still there with that box on that thumbnail (lock_picture,
             _faces_at), and otherwise the file is removed and the next run
             cuts it again.  Without it face.save(update_fields=["image"])
             raises on a deleted face, which ended the whole Scan Faces job
             (broken).
   Delete    the face is deleted (a replaced file, Deduplicate Faces): its
             crop goes once the delete commits (the post_delete receiver).
   Turn      a turn put in place with the new thumbnail turns the box and,
             with KeepsMeasures, takes its relative size on the turned
             thumbnail again, else empties it (api/thumbnails/face_turns.py
             turn_face_boxes); the crop is not cut again.
   Repair    the turned-face repair moves the box on the same thumbnail and,
             when it can cut one, gives the face a new crop and removes the
             old one (api/faces/turned_faces.py _merge, _cut, _replace_crop);
             with KeepsMeasures it stores the relative size of the new box
             and the sharpness of the new crop, else it empties them.
   Reframe   an edit saved or reverted that keeps the box where it was on a
             thumbnail of another size (api/editing/faces.py
             place_face_boxes); with KeepsMeasures it takes the relative size
             of the box on that thumbnail, else it empties it.
   Reshape   thumbnails made again in another shape without a geometry edit:
             the box stays where it was and its relative size is emptied
             (place_face_boxes, face_boxes.reshaped).
   Measure, MeasureSize, MeasureFace, MeasureSave
             measures.py measure_faces -> _measure_faces_of: picture_of (the
             versions of the thumbnail), then _big_thumbnail_size (its size),
             then the row
             if it is still unmeasured, its box, the crop it names and that
             file (_measures_of, _crop_sharpness; a crop not on disk gives no
             sharpness), all without a lock; then one transaction: with
             LocksPicture lock_picture, and the UPDATE by pk, with ChecksFace
             only while the row has the box and names the crop that were read
             (_unchanged).  A face it cannot store is left for the next run.

   named is the crop the committed row names (0: none), files the crops on
   disk, row whether there is a committed row.  box is the row's box and pic
   the thumbnail it is on; Turn, Repair, Reframe and Reshape happen once each, under
   the Photo row lock.  size is the box and thumbnail the row's relative size
   was taken on (NoSize: none) and sharp the crop its sharpness was taken of
   (0: none).  A row there at the start was found before the measures were
   stored, with or without a crop. *)
EXTENDS Naturals

CONSTANTS CleansUp, CutChecks, LocksPicture, ChecksFace, KeepsMeasures

VARIABLES row, named, files, scan, cut, deleted, broken, cutBox, cutPic,
          box, pic, changed, size, sharp,
          mpc, seenPic, sizePic, seenBox, seenCrop, wantSize, readSharp

crops == <<row, named, files, scan, cut, deleted, broken, cutBox, cutPic>>
place == <<box, pic, changed>>
measures == <<size, sharp>>
run == <<mpc, seenPic, sizePic, seenBox, seenCrop, wantSize, readSharp>>
vars == <<crops, place, measures, run>>

NoSize == <<>>

TypeOK ==
  /\ row \in BOOLEAN /\ named \in 0..3 /\ files \subseteq 1..3
  /\ scan \in {"idle", "written", "inserted", "done"}
  /\ cut \in {"idle", "written", "done"}
  /\ deleted \in BOOLEAN /\ broken \in BOOLEAN
  /\ cutBox \in 0..2 /\ cutPic \in 0..3
  /\ box \in 0..2 /\ pic \in 0..3
  /\ changed \subseteq {"turn", "repair", "reframe", "reshape"}
  /\ size \in {NoSize} \cup ((0..2) \X (0..3)) /\ sharp \in 0..3
  /\ mpc \in {"idle", "picture", "size", "face", "done"}
  /\ seenPic \in 0..3 /\ sizePic \in 0..3 /\ seenBox \in 0..2
  /\ seenCrop \in 0..3 /\ wantSize \in BOOLEAN /\ readSharp \in 0..3

Init ==
  /\ row \in BOOLEAN /\ named \in (IF row THEN {0, 1} ELSE {0})
  /\ files = IF named = 1 THEN {1} ELSE {}
  /\ scan = IF row THEN "done" ELSE "idle"
  /\ cut = IF row THEN "idle" ELSE "done"
  /\ deleted = FALSE /\ broken = FALSE /\ cutBox = 0 /\ cutPic = 0
  /\ box = 0 /\ pic = 0 /\ changed = {}
  /\ size = NoSize /\ sharp = 0
  /\ mpc = "idle" /\ seenPic = 0 /\ sizePic = 0 /\ seenBox = 0
  /\ seenCrop = 0 /\ wantSize = FALSE /\ readSharp = 0

Write ==
  /\ scan = "idle" /\ scan' = "written" /\ files' = files \cup {1}
  /\ UNCHANGED <<row, named, cut, deleted, broken, cutBox, cutPic>>
  /\ UNCHANGED <<place, measures, run>>

Insert ==
  /\ scan = "written" /\ scan' = "inserted"
  /\ UNCHANGED <<row, named, files, cut, deleted, broken, cutBox, cutPic>>
  /\ UNCHANGED <<place, measures, run>>

Commit ==
  /\ scan = "inserted" /\ scan' = "done"
  /\ row' = TRUE /\ named' = 1
  /\ size' = <<box, pic>> /\ sharp' = 1
  /\ UNCHANGED <<files, cut, deleted, broken, cutBox, cutPic, place, run>>

Fail ==
  /\ scan \in {"written", "inserted"} /\ scan' = "done"
  /\ files' = IF CleansUp THEN files \ {1} ELSE files
  /\ UNCHANGED <<row, named, cut, deleted, broken, cutBox, cutPic>>
  /\ UNCHANGED <<place, measures, run>>

Cut ==
  /\ cut = "idle"
  /\ IF row /\ named = 0
     THEN /\ cut' = "written" /\ files' = files \cup {2}
          /\ cutBox' = box /\ cutPic' = pic
     ELSE /\ cut' = "done" /\ UNCHANGED <<files, cutBox, cutPic>>
  /\ UNCHANGED <<row, named, scan, deleted, broken, place, measures, run>>

CutSave ==
  /\ cut = "written"
  /\ IF row /\ (CutChecks => box = cutBox /\ pic = cutPic)
     THEN /\ cut' = "done" /\ named' = 2
          /\ UNCHANGED <<files, broken>>
     ELSE /\ cut' = IF row THEN "idle" ELSE "done"
          /\ files' = IF CutChecks THEN files \ {2} ELSE files
          /\ broken' = ~CutChecks
          /\ UNCHANGED named
  /\ UNCHANGED <<row, scan, deleted, cutBox, cutPic, place, measures, run>>

Delete ==
  /\ row /\ ~deleted /\ deleted' = TRUE
  /\ row' = FALSE /\ named' = 0 /\ files' = files \ {named}
  /\ size' = NoSize /\ sharp' = 0
  /\ UNCHANGED <<scan, cut, broken, cutBox, cutPic, place, run>>

Turn ==
  /\ "turn" \notin changed /\ changed' = changed \cup {"turn"}
  /\ box' = box + 1 /\ pic' = pic + 1
  /\ size' = IF KeepsMeasures /\ row THEN <<box + 1, pic + 1>> ELSE NoSize
  /\ UNCHANGED <<crops, sharp, run>>

Repair ==
  /\ row /\ "repair" \notin changed /\ changed' = changed \cup {"repair"}
  /\ box' = box + 1
  /\ \/ UNCHANGED <<named, files, sharp>>
     \/ /\ named' = 3 /\ files' = (files \ {named}) \cup {3}
        /\ sharp' = IF KeepsMeasures THEN 3 ELSE 0
  /\ size' = IF KeepsMeasures THEN <<box + 1, pic>> ELSE NoSize
  /\ UNCHANGED <<row, scan, cut, deleted, broken, cutBox, cutPic, pic, run>>

Reframe ==
  /\ "reframe" \notin changed /\ changed' = changed \cup {"reframe"}
  /\ pic' = pic + 1
  /\ size' = IF KeepsMeasures /\ row THEN <<box, pic + 1>> ELSE NoSize
  /\ UNCHANGED <<crops, box, sharp, run>>

Reshape ==
  /\ "reshape" \notin changed /\ changed' = changed \cup {"reshape"}
  /\ pic' = pic + 1 /\ size' = NoSize
  /\ UNCHANGED <<crops, box, sharp, run>>

Unmeasured == size = NoSize \/ (named # 0 /\ sharp = 0)

Measure ==
  /\ mpc = "idle" /\ mpc' = "picture" /\ seenPic' = pic
  /\ UNCHANGED <<crops, place, measures, sizePic, seenBox, seenCrop, wantSize,
                 readSharp>>

MeasureSize ==
  /\ mpc = "picture" /\ mpc' = "size" /\ sizePic' = pic
  /\ UNCHANGED <<crops, place, measures, seenPic, seenBox, seenCrop, wantSize,
                 readSharp>>

MeasureFace ==
  /\ mpc = "size"
  /\ IF row /\ Unmeasured
     THEN /\ mpc' = "face" /\ seenBox' = box /\ seenCrop' = named
          /\ wantSize' = (size = NoSize)
          /\ readSharp' = IF sharp = 0 /\ named \in files THEN named ELSE 0
     ELSE /\ mpc' = "done"
          /\ UNCHANGED <<seenBox, seenCrop, wantSize, readSharp>>
  /\ UNCHANGED <<crops, place, measures, seenPic, sizePic>>

MeasureSave ==
  /\ mpc = "face" /\ mpc' = "done"
  /\ LET stores == /\ row
                   /\ (LocksPicture => pic = seenPic)
                   /\ (ChecksFace => box = seenBox /\ named = seenCrop)
     IN /\ size' = IF stores /\ wantSize THEN <<seenBox, sizePic>> ELSE size
        /\ sharp' = IF stores /\ readSharp # 0 THEN readSharp ELSE sharp
  /\ UNCHANGED <<crops, place, seenPic, sizePic, seenBox, seenCrop, wantSize,
                 readSharp>>

Quiet == scan = "done" /\ cut = "done"

Next == Write \/ Insert \/ Commit \/ Fail \/ Cut \/ CutSave \/ Delete
        \/ Turn \/ Repair \/ Reframe \/ Reshape
        \/ Measure \/ MeasureSize \/ MeasureFace \/ MeasureSave
        \/ (Quiet /\ UNCHANGED vars)

Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Write \/ Insert \/ Commit) /\ WF_vars(Cut \/ CutSave)

NamedCropIsThere == named # 0 => named \in files
NoCropWithoutFace == Quiet => files \subseteq {named}
JobGoesOn == ~broken
FaceGetsItsCrop == <>(Quiet /\ (row => named # 0))

\* What a row keeps is always of the box it has, on the thumbnail it is on, and
\* of the crop it names.
MeasuresOfItsFace ==
  /\ size # NoSize => size = <<box, pic>>
  /\ sharp # 0 => sharp = named

\* A turn, an edit and the turned-face repair keep a face measured.
MeasuresKept ==
  [][(row /\ row' /\ changed' \ changed # {"reshape"})
       => /\ (size # NoSize => size' # NoSize)
          /\ (sharp # 0 => sharp' # 0)]_vars

\* What measure_faces stores is of the box the row has, on the thumbnail it is
\* on, and of the crop it names, when the transaction commits.
MeasuredOnItsFace ==
  [][(mpc = "face" /\ mpc' = "done")
       => /\ (size' # size => size' = <<box, pic>>)
          /\ (sharp' # sharp => sharp' = named)]_vars
=============================================================================
