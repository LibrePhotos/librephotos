---------------------------- MODULE RotateRegen ----------------------------
(* Two rotations of one unedited photo at once, and a fold of the rotation
   into the file's own EXIF Orientation.  The web lightbox sends one
   POST /api/photosedit/rotate/ per click without waiting, each request in
   its own thread or web process (views/photos.py RotatePhotoView.post,
   metadata/photo_writer.py rotate_photo).  With media-file write-back on,
   write_orientation_to_disk folds local_orientation into the file under the
   per-photo file claim (_fold_rotation_into_file); a Write Metadata job or a
   queued retry folds the same way outside any rotation (process 3).

   Quarter turns 0..3 stand for the D4 orientations.  The photo is shown at
   (disk + orient) % 4: the file's own orientation, then local_orientation.

   Load(r)      _get_rotatable_photo: the row as the request loaded it.
   Turn(r)      _turn: in one short transaction (PhotoEdit, Thumbnail, Photo
                rows locked; BEGIN IMMEDIATE on SQLite) compose the turn on
                local_orientation and bump Thumbnail.revision (ver); the
                request renders for (orient, ver) as they are after it.
                LockedCompose = FALSE composes on the loaded value instead.
   FoldWrite(p) under the file claim: read local_orientation (FoldRereads;
                else the request's in-memory value) and write the file.
   FoldReset(p) _adopt_written_orientation: in one short transaction,
                local_orientation := what is left of it on top of the fold
                (FoldRereads; else 1, unconditionally), ver + 1; the claim
                is released after the render that follows.
   SkipFold(r)  the claim is busy: the fold is queued (process 3 stands for it).
   Render(p)    stage_static_thumbnails: render to staged files, outside any
                transaction, from the file as it is now and the request's
                local_orientation.
   Publish(p)   publish_static_thumbnails: Thumbnail row locked; only if
                revision is still the one rendered for (Fenced; FenceOnOrient
                compares local_orientation instead), os.replace the staged
                files into place and bump revision; else drop them.  A
                change that moves the fence renders after itself, so a
                dropped render is never needed.
   FoldRenders = FALSE: a fold outside a rotation does not render after. *)
EXTENDS Naturals

CONSTANTS Turn1, Turn2, Fold, LibraryFold, LockedCompose, FoldRereads,
          FoldRenders, Fenced, FenceOnOrient

Reqs == {1, 2}
Lib == 3
Procs == IF LibraryFold THEN Reqs \cup {Lib} ELSE Reqs
Turn == [r \in Reqs |-> IF r = 1 THEN Turn1 ELSE Turn2]
NONE == 9
MaxVer == 12

VARIABLES orient, disk, thumb, ver, claim, pc, loaded, rL, rVer, stage, fL

vars == <<orient, disk, thumb, ver, claim, pc, loaded, rL, rVer, stage, fL>>

Shown == (disk + orient) % 4

TypeOK ==
  /\ orient \in 0..3 /\ disk \in 0..3 /\ thumb \in 0..3
  /\ ver \in 0..MaxVer /\ claim \in Procs \cup {0}
  /\ pc \in [Procs -> {"start", "loaded", "turned", "folding", "folded",
                       "rendered", "done"}]

Init ==
  /\ orient = 0 /\ disk = 0 /\ thumb = 0 /\ ver = 0 /\ claim = 0
  /\ pc = [p \in Procs |-> "start"]
  /\ loaded = [p \in Procs |-> 0]
  /\ rL = [p \in Procs |-> 0]
  /\ rVer = [p \in Procs |-> 0]
  /\ stage = [p \in Procs |-> NONE]
  /\ fL = [p \in Procs |-> 0]

Load(r) ==
  /\ pc[r] = "start"
  /\ loaded' = [loaded EXCEPT ![r] = orient]
  /\ pc' = [pc EXCEPT ![r] = "loaded"]
  /\ UNCHANGED <<orient, disk, thumb, ver, claim, rL, rVer, stage, fL>>

Turned(r, o) ==
  /\ orient' = o
  /\ ver' = ver + 1
  /\ rL' = [rL EXCEPT ![r] = o]
  /\ rVer' = [rVer EXCEPT ![r] = ver + 1]
  /\ pc' = [pc EXCEPT ![r] = IF Fold THEN "turned" ELSE "folded"]

Turn_(r) ==
  /\ pc[r] = "loaded"
  /\ Turned(r, ((IF LockedCompose THEN orient ELSE loaded[r]) + Turn[r]) % 4)
  /\ UNCHANGED <<disk, thumb, claim, loaded, stage, fL>>

FoldWrite(p) ==
  /\ IF p = Lib THEN pc[p] = "start" ELSE pc[p] = "turned"
  /\ claim = 0
  /\ LET f == IF FoldRereads \/ p = Lib THEN orient ELSE rL[p]
     IN /\ fL' = [fL EXCEPT ![p] = f]
        /\ disk' = (disk + f) % 4
  /\ claim' = p
  /\ pc' = [pc EXCEPT ![p] = "folding"]
  /\ UNCHANGED <<orient, thumb, ver, loaded, rL, rVer, stage>>

FoldReset(p) ==
  /\ pc[p] = "folding"
  /\ LET left == IF FoldRereads THEN (orient + 4 - fL[p]) % 4 ELSE 0
         moved == left # orient
     IN /\ orient' = left
        /\ ver' = IF moved THEN ver + 1 ELSE ver
        /\ rL' = IF moved \/ p = Lib THEN [rL EXCEPT ![p] = left] ELSE rL
        /\ rVer' = IF moved \/ p = Lib
                     THEN [rVer EXCEPT ![p] = IF moved THEN ver + 1 ELSE ver]
                     ELSE rVer
        /\ pc' = [pc EXCEPT ![p] = IF p = Lib /\ ~(FoldRenders /\ moved)
                                     THEN "done" ELSE "folded"]
        /\ claim' = IF moved /\ (p # Lib \/ FoldRenders) THEN claim ELSE 0
  /\ UNCHANGED <<disk, thumb, loaded, stage, fL>>

SkipFold(r) ==
  /\ pc[r] = "turned" /\ claim # 0
  /\ pc' = [pc EXCEPT ![r] = "folded"]
  /\ UNCHANGED <<orient, disk, thumb, ver, claim, loaded, rL, rVer, stage, fL>>

Render(p) ==
  /\ pc[p] = "folded"
  /\ stage' = [stage EXCEPT ![p] = (disk + rL[p]) % 4]
  /\ pc' = [pc EXCEPT ![p] = "rendered"]
  /\ UNCHANGED <<orient, disk, thumb, ver, claim, loaded, rL, rVer, fL>>

Current(p) ==
  IF ~Fenced THEN TRUE
  ELSE IF FenceOnOrient THEN orient = rL[p]
  ELSE ver = rVer[p]

Publish(p) ==
  /\ pc[p] = "rendered"
  /\ IF Current(p)
       THEN thumb' = stage[p] /\ ver' = ver + 1
       ELSE UNCHANGED <<thumb, ver>>
  /\ claim' = IF claim = p THEN 0 ELSE claim
  /\ pc' = [pc EXCEPT ![p] = "done"]
  /\ UNCHANGED <<orient, disk, loaded, rL, rVer, stage, fL>>

Next ==
  \/ \E r \in Reqs : Load(r) \/ Turn_(r) \/ SkipFold(r)
  \/ \E p \in Procs : FoldWrite(p) \/ FoldReset(p) \/ Render(p) \/ Publish(p)

Spec == Init /\ [][Next]_vars

AllDone == \A p \in Procs : pc[p] = "done"

TotalTurn == (Turn1 + Turn2) % 4

\* Every click counts: without folds, both turns are in local_orientation.
NoLostTurn == AllDone /\ ~Fold /\ ~LibraryFold => orient = TotalTurn

\* Folding moves the rotation into the file without changing what is shown.
ShownTurn == AllDone => (disk + orient) % 4 = TotalTurn

\* The thumbnails show the photo as it is shown.
ThumbnailsMatch == AllDone => thumb = Shown
=============================================================================
