---------------------------- MODULE RotateRepeat ----------------------------
(* One quarter turn the user asked for, from the photo as it was loaded, and
   what reaches POST /api/photosedit/rotate/ for it: the request (1), the same
   request sent again after its answer was lost (2), and a turn from another
   device that loaded the photo at the same moment (3).  Each request names
   the turn it starts from (views/photos.py RotatePhotoView.post,
   metadata/photo_writer.py _turn, editing/renditions.py rotate_edit).

   Guard = "state" is the code: the request carries the turn_state it saw
   (photos/turn_state.py), compared under the row locks with
   Thumbnail.render_version (an edit's version for a photo shown with an
   edit), which every turn and every fold moves.  "orientation" compares
   local_orientation instead, "none" turns whatever the photo shows.

   Fold: with media-file write-back the turn moves into the file's own EXIF
   Orientation, local_orientation goes back to 1, and a render is requested
   (_adopt_written_orientation). *)
EXTENDS Naturals

CONSTANTS Guard, Fold

Requests == {1, 2, 3}

VARIABLES disk, orient, fence, waiting

vars == <<disk, orient, fence, waiting>>

Shown == (disk + orient) % 4

Init ==
  /\ disk = 0 /\ orient = 0 /\ fence = 0
  /\ waiting = Requests

StartsFromSeen ==
  CASE Guard = "state" -> fence = 0
    [] Guard = "orientation" -> orient = 0
    [] OTHER -> TRUE

Receive(r) ==
  /\ r \in waiting
  /\ waiting' = waiting \ {r}
  /\ IF StartsFromSeen
       THEN /\ orient' = (orient + 1) % 4
            /\ fence' = fence + 1
       ELSE UNCHANGED <<orient, fence>>
  /\ UNCHANGED disk

FoldIntoFile ==
  /\ Fold /\ orient # 0
  /\ disk' = (disk + orient) % 4
  /\ orient' = 0
  /\ fence' = fence + 1
  /\ UNCHANGED waiting

Next == FoldIntoFile \/ \E r \in Requests : Receive(r)

Spec == Init /\ [][Next]_vars

TypeOK == disk \in 0..3 /\ orient \in 0..3 /\ fence \in 0..8

TurnedOnce == Shown \in {0, 1}
=============================================================================
