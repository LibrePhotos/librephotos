------------------------------ MODULE FaceScan ------------------------------
(* Scan Faces reads a photo's picture for seconds while the photo changes.

   One photo with one person on it.  A view is what a big thumbnail shows:
   the picture (pic), how often it was turned (turn, modulo 2) and whether an
   edit crops it (crop).  want is the view the photo should show, shown the
   view of the thumbnail on disk, file whether that thumbnail is there; wantV,
   shownV and rev are Thumbnail.render_version, rendered_version and revision
   (the one in the thumbnail's address).  repair is the queued task that makes
   the thumbnails of wantV if nobody else does, ahead a thumbnail on disk that
   the database does not know of yet.  pending is Thumbnail.unrendered_turn:
   the turns the boxes have not followed yet (turn), and whether the size of
   the thumbnail they are on was read when the first of them was asked for
   (size).  A face row keeps the picture it was found on (of), the view its box
   is in (box), the face model of its encoding (model), whether the user
   labelled it (label) and whether PhotoEdit.face_boxes has its box on the
   uncropped picture (kept).

   Boxes are in pixels, so moving one needs the size of the thumbnail it is on.
   That is read from the file, or was recorded with a turn.  odd is a photo
   whose thumbnail is not as high as BIG_THUMBNAIL_HEIGHT says: one turned by a
   quarter, or a video.  off is a box scaled by a wrong size, adrift one that
   was left as it is because its size is not known.

   Load(t)      api/faces/photo_faces.py extract_faces -> load_photo,
                picture_of: the photo, its file and thumbnail versions and the
                face model.  A photo without a thumbnail, and with
                WaitsForRender one whose thumbnails are being made, is left for
                the next scan.  With StopsWaiting only while the repair task is
                there: a photo that cannot be rendered is read as it is shown.
   Detect(t)    the face service reads the thumbnail on disk as it is then.
   Store(t)     _save_scan, one transaction under the Photo row lock: with
                Guard the picture is checked again (lock_picture), with
                ModelGuard the face model; a stale answer is dropped and
                faces_scanned_at emptied (AsksAgain).  With FreshBoxes the
                boxes to compare with are read under the lock, else they are
                the ones Load saw.
   Kill(t)      the worker dies; the queue runs the chunk again.
   Draw         the user draws a box on the picture the browser shows.
   Post         AddFaceView gets it, with SendsRevision together with the
                revision of that picture: another one is answered with 409, as
                is a photo whose thumbnails are being made.
   DrawSave     saved seconds later, with DrawGuard only on the picture that
                was there when the request came.
   Label        relabel_faces of a face that is there.
   Rekey        the file is another picture (api/directory_watcher/
                file_handlers.py rekey_replaced_file): the faces and the
                thumbnails go, the photo is unscanned, new ones are asked for.
   Turn         api/metadata/photo_writer.py _turn: with TurnsBoxes the turn
                is recorded (Thumbnail.unrendered_turn).
   Again        Regenerate thumbnails.
   Publish      api/thumbnails/render.py publish_thumbnails: the thumbnails of
                want are in place and the boxes turned by what was recorded
                (api/thumbnails/face_turns.py turn_face_boxes), one
                transaction under the Photo row lock.  With ConsumesTurn also
                when the thumbnail before it is gone.  With LeavesUnknown a
                box on a lost thumbnail of unknown size stays when the framing
                does, is turned when the picture is (the new thumbnail, turned
                back, has the old size) and otherwise only moves when the
                edit keeps its box on the uncropped picture.  Without it the
                size is guessed from BIG_THUMBNAIL_HEIGHT.
   CutOff       a kill after the files were put in place, before the commit.
   GiveUp       the repair task failed, or was killed for the last time.
   Lose         the big thumbnail is gone from the disk.
   Build        the scan makes the thumbnails a photo does not have
                (generate_thumbnail).  With CountsFirstBuild the picture gets a
                revision of its own when it is not the one last recorded.
   Fill         the same when only the small one is missing: with OnlyNewBig
                the boxes stay as they are.
   Edit         api/editing/renditions.py _store: a crop saved or reverted,
                its thumbnails and its boxes in one transaction.
   Switch       the admin picks another face model.
   Scan         the next incremental Scan Faces takes an unscanned photo.

   strayModel: a face was stored with the encoding of a model that was no
   longer selected. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Tasks, Changes, MaxTurns, Guard, WaitsForRender, StopsWaiting,
          FreshBoxes, AsksAgain, TurnsBoxes, ConsumesTurn, OnlyNewBig,
          CountsFirstBuild, ModelGuard, DrawGuard, SendsRevision,
          LeavesUnknown

VARIABLES want, wantV, shown, shownV, rev, file, repair, ahead, pending, faces,
          scanned, model, pc, seen, left, turns, drawn, named, strayModel, nextId,
          odd

Picture == <<want, wantV, shown, shownV, rev, file, repair, ahead, pending>>
Scans == <<pc, seen>>
User == <<turns, drawn, named>>
vars == <<Picture, faces, scanned, model, Scans, left, User, strayModel, nextId, odd>>

Views == [pic : {1, 2}, turn : {0, 1}, crop : BOOLEAN]
First == [pic |-> 1, turn |-> 0, crop |-> FALSE]
Nothing == [v |-> <<0, 0, 0>>, model |-> "a", boxes |-> {}, found |-> First]
NoTurn == [on |-> FALSE, turn |-> 0, size |-> FALSE]
Versions == <<wantV, shownV, rev>>

TypeOK ==
  /\ want \in Views /\ shown \in Views
  /\ wantV \in Nat /\ shownV \in 0..wantV /\ rev \in Nat
  /\ pending \in [on : BOOLEAN, turn : {0, 1}, size : BOOLEAN]
  /\ {file, repair, ahead, scanned, odd} \subseteq BOOLEAN /\ model \in {"a", "b"}
  /\ pc \in [Tasks -> {"idle", "loaded", "detected", "done"}]
  /\ left \subseteq Changes /\ turns \in 0..MaxTurns
  /\ drawn.pc \in {"none", "drawing", "posted", "done"} /\ named \in 0..2

Init ==
  /\ want = First /\ shown = First /\ wantV = 0 /\ shownV = 0 /\ rev = 0
  /\ file = TRUE /\ repair = FALSE /\ ahead = FALSE /\ pending = NoTurn
  /\ faces = {} /\ scanned = FALSE /\ model = "a"
  /\ pc = [t \in Tasks |-> "idle"] /\ seen = [t \in Tasks |-> Nothing]
  /\ left = Changes /\ turns = 0
  /\ drawn = [pc |-> "none", rev |-> 0, v |-> <<0, 0, 0>>, on |-> First]
  /\ named = 0 /\ strayModel = FALSE /\ nextId = 1 /\ odd \in BOOLEAN

BeingRendered == shownV < wantV /\ (StopsWaiting => repair)

Placed == {f.box : f \in {g \in faces : ~g.adrift}}

Finish(t) == /\ pc' = [pc EXCEPT ![t] = "done"]
             /\ seen' = [seen EXCEPT ![t] = Nothing]

Load(t) ==
  /\ pc[t] = "idle"
  /\ IF ~file \/ (WaitsForRender /\ BeingRendered)
     THEN /\ Finish(t)
          /\ scanned' = FALSE
     ELSE /\ pc' = [pc EXCEPT ![t] = "loaded"]
          /\ seen' = [seen EXCEPT ![t] = [v |-> Versions, model |-> model,
                        boxes |-> Placed, found |-> First]]
          /\ UNCHANGED scanned
  /\ UNCHANGED <<Picture, faces, model, left, User, strayModel, nextId>>

Detect(t) ==
  /\ pc[t] = "loaded"
  /\ IF file
     THEN /\ pc' = [pc EXCEPT ![t] = "detected"]
          /\ seen' = [seen EXCEPT ![t].found = shown]
     ELSE Finish(t)
  /\ UNCHANGED <<Picture, faces, scanned, model, left, User, strayModel, nextId>>

Current(t) == /\ Guard => seen[t].v = Versions
              /\ ModelGuard => seen[t].model = model

Store(t) ==
  /\ pc[t] = "detected"
  /\ LET there == IF FreshBoxes THEN Placed ELSE seen[t].boxes
     IN IF ~Current(t)
        THEN /\ scanned' = ~AsksAgain
             /\ UNCHANGED <<faces, strayModel, nextId>>
        ELSE /\ scanned' = TRUE
             /\ IF seen[t].found \in there
                THEN UNCHANGED <<faces, strayModel, nextId>>
                ELSE /\ faces' = faces \cup
                          {[id |-> nextId, of |-> seen[t].found.pic,
                            box |-> seen[t].found, model |-> seen[t].model,
                            label |-> FALSE, kept |-> FALSE, off |-> FALSE,
                            adrift |-> FALSE]}
                     /\ strayModel' = (strayModel \/ seen[t].model # model)
                     /\ nextId' = nextId + 1
  /\ Finish(t)
  /\ UNCHANGED <<Picture, model, left, User>>

Kill(t) ==
  /\ "kill" \in left /\ pc[t] \in {"loaded", "detected"}
  /\ left' = left \ {"kill"}
  /\ pc' = [pc EXCEPT ![t] = "idle"] /\ seen' = [seen EXCEPT ![t] = Nothing]
  /\ UNCHANGED <<Picture, faces, scanned, model, User, strayModel, nextId>>

Scan(t) ==
  /\ ~scanned /\ pc[t] = "done"
  /\ pc' = [pc EXCEPT ![t] = "idle"]
  /\ UNCHANGED <<Picture, faces, scanned, model, seen, left, User, strayModel,
                 nextId>>

Draw ==
  /\ "draw" \in left /\ file
  /\ left' = left \ {"draw"}
  /\ drawn' = [drawn EXCEPT !.pc = "drawing", !.rev = rev, !.on = shown]
  /\ UNCHANGED <<Picture, faces, scanned, model, Scans, turns, named, strayModel,
                 nextId>>

Post ==
  /\ drawn.pc = "drawing"
  /\ drawn' = IF ~file \/ BeingRendered \/ (SendsRevision /\ drawn.rev # rev)
              THEN [drawn EXCEPT !.pc = "done"]
              ELSE [drawn EXCEPT !.pc = "posted", !.v = Versions]
  /\ UNCHANGED <<Picture, faces, scanned, model, Scans, left, turns, named,
                 strayModel, nextId>>

DrawSave ==
  /\ drawn.pc = "posted"
  /\ drawn' = [drawn EXCEPT !.pc = "done"]
  /\ IF (DrawGuard /\ drawn.v # Versions) \/ drawn.on \in Placed
     THEN UNCHANGED <<faces, named, nextId>>
     ELSE /\ faces' = faces \cup
               {[id |-> nextId, of |-> drawn.on.pic, box |-> drawn.on,
                 model |-> model, label |-> TRUE, kept |-> FALSE,
                 off |-> FALSE, adrift |-> FALSE]}
          /\ named' = drawn.on.pic
          /\ nextId' = nextId + 1
  /\ UNCHANGED <<Picture, scanned, model, Scans, left, turns, strayModel>>

Label ==
  /\ "label" \in left
  /\ \E f \in faces :
       /\ faces' = (faces \ {f}) \cup {[f EXCEPT !.label = TRUE]}
       /\ named' = f.of
  /\ left' = left \ {"label"}
  /\ UNCHANGED <<Picture, scanned, model, Scans, turns, drawn, strayModel, nextId>>

Rekey ==
  /\ "rekey" \in left /\ left' = left \ {"rekey"}
  /\ want' = [want EXCEPT !.pic = 2, !.crop = FALSE]
  /\ wantV' = wantV + 1 /\ repair' = TRUE /\ file' = FALSE /\ ahead' = FALSE
  /\ faces' = {} /\ scanned' = FALSE
  /\ UNCHANGED <<shown, shownV, rev, pending, model, Scans, User, strayModel,
                 nextId>>

Turn ==
  /\ turns < MaxTurns /\ ~want.crop
  /\ turns' = turns + 1
  /\ want' = [want EXCEPT !.turn = 1 - @]
  /\ wantV' = wantV + 1 /\ repair' = TRUE
  /\ pending' = IF TurnsBoxes
                 THEN [on |-> TRUE, turn |-> 1 - pending.turn,
                       size |-> IF pending.on THEN pending.size ELSE file]
                 ELSE NoTurn
  /\ UNCHANGED <<shown, shownV, rev, file, ahead, faces, scanned, model, Scans,
                 left, drawn, named, strayModel, nextId>>

Again ==
  /\ "again" \in left /\ left' = left \ {"again"}
  /\ wantV' = wantV + 1 /\ repair' = TRUE
  /\ UNCHANGED <<want, shown, shownV, rev, file, ahead, pending, faces, scanned,
                 model, Scans, User, strayModel, nextId>>

Turned(v) == [v EXCEPT !.turn = (v.turn + pending.turn) % 2]
SizeKnown == IF pending.on THEN pending.size ELSE file

Moved(f, crop) ==
  LET there == [f EXCEPT !.box = [Turned(f.box) EXCEPT !.crop = crop]] IN
  CASE f.adrift -> f
    [] ~f.adrift /\ SizeKnown -> [there EXCEPT !.kept = crop]
    [] ~f.adrift /\ ~SizeKnown /\ ~LeavesUnknown ->
         [there EXCEPT !.kept = crop, !.off = odd]
    [] ~f.adrift /\ ~SizeKnown /\ LeavesUnknown ->
         IF (f.box.crop = crop /\ (pending.on => ~crop)) \/ f.kept
         THEN [there EXCEPT !.kept = f.kept /\ crop]
         ELSE [f EXCEPT !.adrift = TRUE]

MoveBoxes(crop) ==
  IF file \/ ConsumesTurn
  THEN /\ faces' = {Moved(f, crop) : f \in faces}
       /\ pending' = NoTurn
  ELSE UNCHANGED <<faces, pending>>

Publish ==
  /\ repair /\ shownV < wantV
  /\ shown' = want /\ shownV' = wantV /\ rev' = rev + 1
  /\ file' = TRUE /\ repair' = FALSE /\ ahead' = FALSE
  /\ MoveBoxes(want.crop)
  /\ UNCHANGED <<want, wantV, scanned, model, Scans, left, User, strayModel,
                 nextId>>

CutOff ==
  /\ "cut" \in left /\ repair /\ shownV < wantV
  /\ left' = left \ {"cut"}
  /\ shown' = want /\ file' = TRUE /\ ahead' = TRUE
  /\ UNCHANGED <<want, wantV, shownV, rev, repair, pending, faces, scanned,
                 model, Scans, User, strayModel, nextId>>

GiveUp ==
  /\ "giveup" \in left /\ repair /\ ~ahead
  /\ left' = left \ {"giveup"}
  /\ repair' = FALSE
  /\ UNCHANGED <<want, wantV, shown, shownV, rev, file, ahead, pending, faces,
                 scanned, model, Scans, User, strayModel, nextId>>

Lose ==
  /\ "lose" \in left /\ file /\ left' = left \ {"lose"}
  /\ file' = FALSE /\ ahead' = FALSE
  /\ UNCHANGED <<want, wantV, shown, shownV, rev, repair, pending, faces,
                 scanned, model, Scans, User, strayModel, nextId>>

Build ==
  /\ ~file /\ file' = TRUE
  /\ shown' = want
  /\ \E whole \in BOOLEAN :
       /\ shownV' = IF whole THEN wantV ELSE shownV
       /\ repair' = (repair /\ ~whole)
  /\ rev' = IF CountsFirstBuild /\ shownV < wantV THEN rev + 1 ELSE rev
  /\ MoveBoxes(want.crop)
  /\ UNCHANGED <<want, wantV, ahead, scanned, model, Scans, left, User,
                 strayModel, nextId>>

Fill ==
  /\ "fill" \in left /\ file /\ left' = left \ {"fill"}
  /\ IF OnlyNewBig THEN UNCHANGED <<faces, pending>> ELSE MoveBoxes(want.crop)
  /\ UNCHANGED <<want, wantV, shown, shownV, rev, file, repair, ahead, scanned,
                 model, Scans, User, strayModel, nextId>>

Edit ==
  /\ {"crop", "revert"} \cap left # {}
  /\ want.crop => "crop" \notin left
  /\ left' = left \ {IF want.crop THEN "revert" ELSE "crop"}
  /\ IF want.crop THEN "revert" \in left ELSE "crop" \in left
  /\ LET cropped == [want EXCEPT !.crop = ~@] IN
     /\ want' = cropped /\ shown' = cropped
     /\ MoveBoxes(cropped.crop)
  /\ wantV' = wantV + 1 /\ shownV' = wantV + 1 /\ rev' = rev + 1
  /\ file' = TRUE /\ repair' = FALSE /\ ahead' = FALSE
  /\ UNCHANGED <<scanned, model, Scans, User, strayModel, nextId>>

Switch ==
  /\ "switch" \in left /\ left' = left \ {"switch"}
  /\ model' = "b"
  /\ UNCHANGED <<Picture, faces, scanned, Scans, User, strayModel, nextId>>

Step(t) == Load(t) \/ Detect(t) \/ Store(t)

Change ==
  \/ \E t \in Tasks : Step(t) \/ Kill(t) \/ Scan(t)
  \/ Draw \/ Post \/ DrawSave \/ Label \/ Rekey \/ Turn \/ Again \/ Publish
  \/ CutOff \/ GiveUp \/ Lose \/ Build \/ Fill \/ Edit \/ Switch

Next ==
  \/ (Change /\ UNCHANGED odd)
  \/ (scanned /\ (\A t \in Tasks : pc[t] = "done") /\ UNCHANGED vars)

Fair(A) == WF_vars(A /\ UNCHANGED odd)

Spec == /\ Init /\ [][Next]_vars
        /\ Fair(Publish) /\ Fair(Build) /\ Fair(Post) /\ Fair(DrawSave)
        /\ \A t \in Tasks : Fair(Step(t)) /\ Fair(Scan(t))

FacesOfThePicture == \A f \in faces : f.of = want.pic
BoxesOnThePicture ==
  file /\ ~ahead => \A f \in faces : f.adrift \/ (f.box = shown /\ ~f.off)
LeftAloneOnlyByAnEdit ==
  (\E f \in faces : f.adrift) => Changes \cap {"crop", "revert"} \cap left
                                   # Changes \cap {"crop", "revert"}
OneFacePerPerson == Cardinality({f \in faces : ~f.adrift}) <= 1
LabelKept == named = want.pic => \E f \in faces : f.label
CurrentModel == ~strayModel

ShowsTheLast == shown = want \/ (shownV < wantV /\ ~repair)

EventuallyItsFaces ==
  <>[](/\ scanned /\ file /\ ShowsTheLast
       /\ \E f \in faces : f.of = want.pic /\ (f.box = shown \/ f.adrift))
=============================================================================
