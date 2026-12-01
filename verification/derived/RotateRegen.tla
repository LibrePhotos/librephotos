---------------------------- MODULE RotateRegen ----------------------------
(* Two rotations of one unedited photo at once: the web lightbox sends one
   POST /api/photosedit/rotate/ per click without waiting
   (usePhotoRotation.rotate), and each request runs in its own thread
   (ASGI ThreadSensitiveContext) or web process (views/photos.py
   RotatePhotoView.post, metadata/photo_writer.py rotate_photo and
   _turn_and_render, thumbnails/render.py).  Up to 1.7 there was no lock
   and no transaction on the path.

   Load(r)    _get_rotatable_photo: the Photo row, its local_orientation.
   Save(r)    rotate_photo: compose_orientation(loaded, angle), then
              photo.save(update_fields=["local_orientation", ...]).
   Delete(r)  regenerate_thumbnails -> delete_thumbnail_files: every file.
   Plan(r)    generate_thumbnail -> _create_missing_static_thumbnails: the
              files not on disk now (does_static_thumbnail_exist).
   WriteBig(r) create_static_thumbnails: the big webp, rendered with the
              request's in-memory photo.local_orientation.
   WriteSq(r) the square: resized from the in-memory big when this request
              rendered it, else read from the big FILE (_load_big_thumbnail),
              whatever request wrote that.
   Orientation is quarter turns 0..3; the angle of request r is Turn[r] (Turn1, Turn2).
   Locked = TRUE: Load..WriteSq under one Photo row lock, the code since
   1.8.0 (_turn_and_render: select_for_update in atomic(); BEGIN IMMEDIATE
   on SQLite).  Locked = FALSE is the code before it.
   LockSaveOnly = TRUE: the lock covers Load+Save only (the mutation). *)
EXTENDS Naturals, FiniteSets

CONSTANTS Turn1, Turn2, Locked, LockSaveOnly

Reqs == {1, 2}
Turn == [r \in Reqs |-> IF r = 1 THEN Turn1 ELSE Turn2]

Files == {"big", "sq"}
GONE == 9

VARIABLES orient, thumb, pc, loaded, missing, holder

vars == <<orient, thumb, pc, loaded, missing, holder>>

TypeOK ==
  /\ orient \in 0..3
  /\ thumb \in [Files -> 0..3 \cup {GONE}]
  /\ pc \in [Reqs -> {"start", "loaded", "saved", "deleted", "planned", "bigdone", "done"}]
  /\ loaded \in [Reqs -> 0..3]

Init ==
  /\ orient = 0
  /\ thumb = [f \in Files |-> 0]
  /\ pc = [r \in Reqs |-> "start"]
  /\ loaded = [r \in Reqs |-> 0]
  /\ missing = [r \in Reqs |-> {}]
  /\ holder = 0

UsesLock == Locked \/ LockSaveOnly

Load(r) ==
  /\ pc[r] = "start"
  /\ IF UsesLock THEN holder = 0 /\ holder' = r ELSE UNCHANGED holder
  /\ loaded' = [loaded EXCEPT ![r] = orient]
  /\ pc' = [pc EXCEPT ![r] = "loaded"]
  /\ UNCHANGED <<orient, thumb, missing>>

Save(r) ==
  /\ pc[r] = "loaded"
  /\ orient' = (loaded[r] + Turn[r]) % 4
  /\ loaded' = [loaded EXCEPT ![r] = (loaded[r] + Turn[r]) % 4]
  /\ IF LockSaveOnly THEN holder' = 0 ELSE UNCHANGED holder
  /\ pc' = [pc EXCEPT ![r] = "saved"]
  /\ UNCHANGED <<thumb, missing>>

Delete(r) ==
  /\ pc[r] = "saved"
  /\ thumb' = [f \in Files |-> GONE]
  /\ pc' = [pc EXCEPT ![r] = "deleted"]
  /\ UNCHANGED <<orient, loaded, missing, holder>>

Plan(r) ==
  /\ pc[r] = "deleted"
  /\ missing' = [missing EXCEPT ![r] = {f \in Files : thumb[f] = GONE}]
  /\ pc' = [pc EXCEPT ![r] = "planned"]
  /\ UNCHANGED <<orient, thumb, loaded, holder>>

WriteBig(r) ==
  /\ pc[r] = "planned"
  /\ IF "big" \in missing[r] THEN thumb' = [thumb EXCEPT !["big"] = loaded[r]]
                             ELSE UNCHANGED thumb
  /\ pc' = [pc EXCEPT ![r] = "bigdone"]
  /\ UNCHANGED <<orient, loaded, missing, holder>>

Release(r) == IF Locked THEN holder' = 0 ELSE UNCHANGED holder

WriteSq(r) ==
  /\ pc[r] = "bigdone"
  /\ IF "sq" \in missing[r]
       THEN thumb' = [thumb EXCEPT !["sq"] = IF "big" \in missing[r] THEN loaded[r] ELSE thumb["big"]]
       ELSE UNCHANGED thumb
  /\ pc' = [pc EXCEPT ![r] = "done"]
  /\ Release(r)
  /\ UNCHANGED <<orient, loaded, missing>>

Next == \E r \in Reqs : Load(r) \/ Save(r) \/ Delete(r) \/ Plan(r) \/ WriteBig(r) \/ WriteSq(r)

Spec == Init /\ [][Next]_vars

AllDone == \A r \in Reqs : pc[r] = "done"

TotalTurn == LET RECURSIVE Sum(_) Sum(S) == IF S = {} THEN 0 ELSE LET x == CHOOSE x \in S : TRUE IN Turn[x] + Sum(S \ {x})
             IN Sum(Reqs) % 4

\* Every click counts: after both answered 200, the photo turned by both.
NoLostTurn == AllDone => orient = TotalTurn

\* The thumbnails show the orientation the photo has.
ThumbnailsMatch == AllDone => \A f \in Files : thumb[f] = orient
=============================================================================
