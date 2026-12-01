---------------------------- MODULE RotateRegen ----------------------------
(* Two rotations of one unedited photo at once, a fold of the rotation into
   the file's own EXIF Orientation, a thumbnail rebuild, and the repair task
   that renders what a failed or killed render left stale.  The web lightbox
   sends one POST /api/photosedit/rotate/ per click without waiting, each
   request in its own thread or web process (views/photos.py
   RotatePhotoView.post, metadata/photo_writer.py rotate_photo).  With
   media-file write-back on, write_orientation_to_disk folds
   local_orientation into the file under the per-photo file claim
   (_fold_rotation_into_file); a Write Metadata job or a queued retry folds
   the same way outside any rotation (process 3).  A rescan rebuild, a probe
   repair or an editor save rebuilds the thumbnails through
   render.regenerate_thumbnails (process 4).  The repair task
   (render.repair_thumbnails, process 5) runs the tasks queued with each
   render request.

   Quarter turns 0..3 stand for the D4 orientations.  The photo is shown at
   (disk + orient) % 4: the file's own orientation, then local_orientation.
   fence is Thumbnail.render_version, rendered Thumbnail.rendered_version,
   pub Thumbnail.revision (the public ?v= of the grid), bytesAt[v] the
   picture that went out under ?v= v.

   Load(r)      _get_rotatable_photo: the row as the request loaded it.
   Turn(r)      _turn: one short transaction (PhotoEdit, Photo, then
                Thumbnail; BEGIN IMMEDIATE on SQLite) composes the turn on
                local_orientation and requests a render
                (render.request_thumbnails: fence + 1 and a repair task for
                it, queued in the same transaction).  LockedCompose = FALSE
                composes on the loaded value; TurnBumpsPublic also moves ?v=.
   FoldWrite(p) under the file claim: read local_orientation (FoldRereads;
                else the request's in-memory value) and write the file.
   FoldReset(p) _adopt_written_orientation: one short transaction (Photo,
                then Thumbnail): local_orientation := what is left on top of
                the fold (FoldRereads; else 1), and a render request.
   SkipFold(r)  the claim is busy: the fold is queued (process 3 stands for it).
   RegenStart   regenerate_thumbnails: RescanStaged requests a render under
                the Photo row lock; else (the code before 1.8.0) it reads the
                row, writes the files in place (RegenWrite) and then bumps
                the revision (RegenBump).
   RepairStart  repair_thumbnails(version): nothing when rendered >= version,
                else render for the row as it is now.
   Render(p)    stage_static_thumbnails, outside any transaction.
   RenderFail(p) the render raises or the worker dies (CanFail): nothing is
                published; the repair task is still queued.
   Publish(p)   publish_static_thumbnails: Photo, then Thumbnail row locked;
                only while render_version is the one rendered for (Fenced;
                FenceOnOrient compares local_orientation instead) replace
                the files, set rendered_version and move ?v=; else drop.
   FoldRenders = FALSE: a fold outside a rotation does not render after. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Turn1, Turn2, Fold, LibraryFold, LockedCompose, FoldRereads,
          FoldRenders, Fenced, FenceOnOrient, Rescan, RescanStaged, CanFail,
          Repair, TurnBumpsPublic

Reqs == {1, 2}
Lib == 3
Regen == 4
Rep == 5
Procs == Reqs \cup (IF LibraryFold THEN {Lib} ELSE {})
              \cup (IF Rescan THEN {Regen} ELSE {})
              \cup (IF Repair THEN {Rep} ELSE {})
Turn == [r \in Reqs |-> IF r = 1 THEN Turn1 ELSE Turn2]
NONE == 9
MaxVer == 14

VARIABLES orient, disk, thumb, fence, rendered, pub, bytesAt, tasks, claim,
          pc, loaded, rL, rVer, stage, fL

vars == <<orient, disk, thumb, fence, rendered, pub, bytesAt, tasks, claim,
          pc, loaded, rL, rVer, stage, fL>>

Shown == (disk + orient) % 4

TypeOK ==
  /\ orient \in 0..3 /\ disk \in 0..3 /\ thumb \in 0..3
  /\ fence \in 0..MaxVer /\ rendered \in 0..MaxVer /\ pub \in 0..MaxVer
  /\ tasks \subseteq 0..MaxVer /\ claim \in Procs \cup {0}

Init ==
  /\ orient = 0 /\ disk = 0 /\ thumb = 0
  /\ fence = 0 /\ rendered = 0 /\ pub = 0
  /\ bytesAt = [v \in 0..MaxVer |-> IF v = 0 THEN 0 ELSE NONE]
  /\ tasks = {} /\ claim = 0
  /\ pc = [p \in Procs |-> "start"]
  /\ loaded = [p \in Procs |-> 0]
  /\ rL = [p \in Procs |-> 0]
  /\ rVer = [p \in Procs |-> 0]
  /\ stage = [p \in Procs |-> NONE]
  /\ fL = [p \in Procs |-> 0]

Request == /\ fence' = fence + 1
           /\ tasks' = IF Repair THEN tasks \cup {fence + 1} ELSE tasks

Load(r) ==
  /\ pc[r] = "start"
  /\ loaded' = [loaded EXCEPT ![r] = orient]
  /\ pc' = [pc EXCEPT ![r] = "loaded"]
  /\ UNCHANGED <<orient, disk, thumb, fence, rendered, pub, bytesAt, tasks,
                 claim, rL, rVer, stage, fL>>

Turn_(r) ==
  /\ pc[r] = "loaded"
  /\ LET o == ((IF LockedCompose THEN orient ELSE loaded[r]) + Turn[r]) % 4
     IN /\ orient' = o
        /\ rL' = [rL EXCEPT ![r] = o]
  /\ Request
  /\ rVer' = [rVer EXCEPT ![r] = fence + 1]
  /\ pub' = IF TurnBumpsPublic THEN pub + 1 ELSE pub
  /\ pc' = [pc EXCEPT ![r] = IF Fold THEN "turned" ELSE "folded"]
  /\ UNCHANGED <<disk, thumb, rendered, bytesAt, claim, loaded, stage, fL>>

FoldWrite(p) ==
  /\ IF p = Lib THEN pc[p] = "start" ELSE pc[p] = "turned"
  /\ claim = 0
  /\ LET f == IF FoldRereads \/ p = Lib THEN orient ELSE rL[p]
     IN /\ fL' = [fL EXCEPT ![p] = f]
        /\ disk' = (disk + f) % 4
  /\ claim' = p
  /\ pc' = [pc EXCEPT ![p] = "folding"]
  /\ UNCHANGED <<orient, thumb, fence, rendered, pub, bytesAt, tasks, loaded,
                 rL, rVer, stage>>

FoldReset(p) ==
  /\ pc[p] = "folding"
  /\ LET left == IF FoldRereads THEN (orient + 4 - fL[p]) % 4 ELSE 0
         moved == left # orient
         renders == moved /\ (p # Lib \/ FoldRenders)
     IN /\ orient' = left
        /\ IF moved THEN Request ELSE UNCHANGED <<fence, tasks>>
        /\ rL' = IF moved THEN [rL EXCEPT ![p] = left] ELSE rL
        /\ rVer' = IF moved THEN [rVer EXCEPT ![p] = fence + 1] ELSE rVer
        /\ pc' = [pc EXCEPT ![p] = IF p = Lib /\ ~renders THEN "done" ELSE "folded"]
        /\ claim' = IF renders THEN claim ELSE 0
  /\ UNCHANGED <<disk, thumb, rendered, pub, bytesAt, loaded, stage, fL>>

SkipFold(r) ==
  /\ pc[r] = "turned" /\ claim # 0
  /\ pc' = [pc EXCEPT ![r] = "folded"]
  /\ UNCHANGED <<orient, disk, thumb, fence, rendered, pub, bytesAt, tasks,
                 claim, loaded, rL, rVer, stage, fL>>

RegenStart ==
  /\ pc[Regen] = "start"
  /\ rL' = [rL EXCEPT ![Regen] = orient]
  /\ IF RescanStaged
       THEN /\ Request
            /\ rVer' = [rVer EXCEPT ![Regen] = fence + 1]
            /\ pc' = [pc EXCEPT ![Regen] = "folded"]
       ELSE /\ UNCHANGED <<fence, tasks, rVer>>
            /\ pc' = [pc EXCEPT ![Regen] = "inplace"]
  /\ UNCHANGED <<orient, disk, thumb, rendered, pub, bytesAt, claim, loaded,
                 stage, fL>>

RegenWrite ==
  /\ pc[Regen] = "inplace"
  /\ thumb' = (disk + rL[Regen]) % 4
  /\ pc' = [pc EXCEPT ![Regen] = "written"]
  /\ UNCHANGED <<orient, disk, fence, rendered, pub, bytesAt, tasks, claim,
                 loaded, rL, rVer, stage, fL>>

RegenBump ==
  /\ pc[Regen] = "written"
  /\ fence' = fence + 1
  /\ pub' = pub + 1
  /\ bytesAt' = [bytesAt EXCEPT ![pub + 1] = thumb]
  /\ pc' = [pc EXCEPT ![Regen] = "done"]
  /\ UNCHANGED <<orient, disk, thumb, rendered, tasks, claim, loaded, rL,
                 rVer, stage, fL>>

RepairStart ==
  /\ pc[Rep] \in {"start", "done"}
  /\ \E v \in tasks :
       /\ tasks' = tasks \ {v}
       /\ IF rendered >= v
            THEN /\ pc' = [pc EXCEPT ![Rep] = "done"]
                 /\ UNCHANGED <<rL, rVer>>
            ELSE /\ rL' = [rL EXCEPT ![Rep] = orient]
                 /\ rVer' = [rVer EXCEPT ![Rep] = fence]
                 /\ pc' = [pc EXCEPT ![Rep] = "folded"]
  /\ UNCHANGED <<orient, disk, thumb, fence, rendered, pub, bytesAt, claim,
                 loaded, stage, fL>>

Render(p) ==
  /\ pc[p] = "folded"
  /\ stage' = [stage EXCEPT ![p] = (disk + rL[p]) % 4]
  /\ pc' = [pc EXCEPT ![p] = "rendered"]
  /\ UNCHANGED <<orient, disk, thumb, fence, rendered, pub, bytesAt, tasks,
                 claim, loaded, rL, rVer, fL>>

RenderFail(p) ==
  /\ CanFail /\ p \in Reqs /\ pc[p] = "folded"
  /\ pc' = [pc EXCEPT ![p] = "done"]
  /\ claim' = IF claim = p THEN 0 ELSE claim
  /\ UNCHANGED <<orient, disk, thumb, fence, rendered, pub, bytesAt, tasks,
                 loaded, rL, rVer, stage, fL>>

Current(p) ==
  IF ~Fenced THEN TRUE
  ELSE IF FenceOnOrient THEN orient = rL[p]
  ELSE fence = rVer[p]

Publish(p) ==
  /\ pc[p] = "rendered"
  /\ IF Current(p)
       THEN /\ thumb' = stage[p]
            /\ rendered' = rVer[p]
            /\ pub' = pub + 1
            /\ bytesAt' = [bytesAt EXCEPT ![pub + 1] = stage[p]]
       ELSE UNCHANGED <<thumb, rendered, pub, bytesAt>>
  /\ claim' = IF claim = p THEN 0 ELSE claim
  /\ pc' = [pc EXCEPT ![p] = "done"]
  /\ UNCHANGED <<orient, disk, fence, tasks, loaded, rL, rVer, stage, fL>>

Next ==
  \/ \E r \in Reqs : Load(r) \/ Turn_(r) \/ SkipFold(r)
  \/ \E p \in Procs : FoldWrite(p) \/ FoldReset(p) \/ Render(p)
                      \/ RenderFail(p) \/ Publish(p)
  \/ (Rescan /\ (RegenStart \/ RegenWrite \/ RegenBump))
  \/ (Repair /\ RepairStart)

Spec == Init /\ [][Next]_vars

AllDone ==
  /\ \A p \in Procs : pc[p] = "done" \/ (p = Rep /\ pc[p] = "start")
  /\ tasks = {}

TotalTurn == (Turn1 + Turn2) % 4

\* Every click counts: without folds, both turns are in local_orientation.
NoLostTurn == AllDone /\ ~Fold /\ ~LibraryFold => orient = TotalTurn

\* Folding moves the rotation into the file without changing what is shown.
ShownTurn == AllDone => Shown = TotalTurn

\* Once everything is done, the thumbnails show the photo as it is shown.
ThumbnailsMatch == AllDone => thumb = Shown

\* ?v= moves only with new bytes, and the bytes change only with a new ?v=:
\* what a browser keeps for a year under the current ?v= is on disk.
VersionMatchesBytes == bytesAt[pub] = thumb
=============================================================================
