--------------------------- MODULE LivePhotoPair ---------------------------
(***************************************************************************)
(* A still and a video of the same name in one folder: one photo when the  *)
(* video is the still's moving half (Live = TRUE), two when it is not.     *)
(*                                                                         *)
(* UploadStill  create_new_image(still): a photo of its own.               *)
(* Look, Place  create_new_image(video): looks for the still's photo, then *)
(*              joins it or makes a photo of its own.                      *)
(* Scan         handle_file_group with both files: split_group, then one   *)
(*              photo per part. The video goes to the still's photo even   *)
(*              when it is a photo of its own too.                         *)
(* Repair       repair_live_photos, after every scan and every upload      *)
(*              import: a hidden video leaves the still (Release), and     *)
(*              gets its photo (Show); a video's own photo is merged.      *)
(* Crash        the worker dies between Release and Show; the next scan    *)
(*              finds a file that no photo holds.                          *)
(* Unreadable   a file cannot be read for the moment: nothing is decided.  *)
(*                                                                         *)
(* Rule = "half": moves_with. "name": the name alone (before 1.9.0).       *)
(* Repairs = FALSE: the repair leaves videos alone (before 1.9.0).         *)
(* MarkTwice = TRUE: the scan marks a video that two photos hold.          *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Live, Rule, Repairs, MarkTwice, Old

VARIABLES still, attached, own, checked, up, seen, due, rep, crashes, blind

vars == <<still, attached, own, checked, up, seen, due, rep, crashes, blind>>

TypeOK ==
  /\ still \in BOOLEAN /\ attached \in BOOLEAN /\ own \in BOOLEAN
  /\ checked \in BOOLEAN /\ seen \in BOOLEAN /\ due \in BOOLEAN
  /\ up \in [{"still", "video"} -> {"todo", "looked", "done"}]
  /\ rep \in {"idle", "run", "show"}
  /\ crashes \in 0..1 /\ blind \in 0..1

Init ==
  /\ IF Old
       THEN /\ still = TRUE
            /\ attached \in BOOLEAN /\ own \in BOOLEAN /\ (attached \/ own)
            /\ up = [f \in {"still", "video"} |-> "done"]
       ELSE /\ still = FALSE /\ attached = FALSE /\ own = FALSE
            /\ up = [f \in {"still", "video"} |-> "todo"]
  /\ checked = FALSE /\ seen = FALSE /\ due = Old /\ rep = "idle"
  /\ crashes = 0 /\ blind = 0

Joins == Rule = "name" \/ Live

UploadStill ==
  /\ up["still"] = "todo"
  /\ up' = [up EXCEPT !["still"] = "done"]
  /\ still' = TRUE /\ due' = TRUE
  /\ UNCHANGED <<attached, own, checked, seen, rep, crashes, blind>>

Look ==
  /\ up["video"] = "todo"
  /\ up' = [up EXCEPT !["video"] = "looked"] /\ seen' = still
  /\ UNCHANGED <<still, attached, own, checked, due, rep, crashes, blind>>

Place ==
  /\ up["video"] = "looked"
  /\ up' = [up EXCEPT !["video"] = "done"] /\ due' = TRUE
  /\ IF attached \/ own THEN UNCHANGED <<attached, own>>
     ELSE IF seen /\ Joins THEN attached' = TRUE /\ UNCHANGED own
     ELSE own' = TRUE /\ UNCHANGED attached
  /\ UNCHANGED <<still, checked, seen, rep, crashes, blind>>

OnDisk == up["still"] = "done" /\ up["video"] = "done"

Orphan == OnDisk /\ ~attached /\ ~own

Scan ==
  /\ OnDisk /\ rep # "show"
  /\ still' = TRUE
  /\ IF Joins
       THEN /\ attached' = TRUE /\ UNCHANGED own
            /\ checked' = (checked \/ MarkTwice \/ ~own)
       ELSE attached' = FALSE /\ own' = TRUE /\ checked' = TRUE
  /\ due' = TRUE
  /\ UNCHANGED <<up, seen, rep, crashes, blind>>

Start ==
  /\ Repairs /\ rep = "idle" /\ due
  /\ rep' = "run" /\ due' = FALSE
  /\ UNCHANGED <<still, attached, own, checked, up, seen, crashes, blind>>

Unreadable ==
  /\ rep = "run" /\ blind = 0 /\ blind' = 1
  /\ rep' = "idle" /\ due' = TRUE
  /\ UNCHANGED <<still, attached, own, checked, up, seen, crashes>>

Repair ==
  /\ rep = "run"
  /\ IF checked \/ ~still \/ ~(attached \/ own)
       THEN rep' = "idle" /\ UNCHANGED <<attached, own, checked>>
     ELSE IF Joins
       THEN /\ attached' = TRUE /\ own' = FALSE
            /\ checked' = TRUE /\ rep' = "idle"
     ELSE IF attached
       THEN attached' = FALSE /\ rep' = "show" /\ UNCHANGED <<own, checked>>
       ELSE checked' = TRUE /\ rep' = "idle" /\ UNCHANGED <<attached, own>>
  /\ UNCHANGED <<still, up, seen, due, crashes, blind>>

Show ==
  /\ rep = "show"
  /\ own' = TRUE /\ checked' = TRUE /\ rep' = "idle"
  /\ UNCHANGED <<still, attached, up, seen, due, crashes, blind>>

Crash ==
  /\ rep \in {"run", "show"} /\ crashes = 0 /\ crashes' = 1
  /\ rep' = "idle" /\ due' = TRUE
  /\ UNCHANGED <<still, attached, own, checked, up, seen, blind>>

Uploads == UploadStill \/ Look \/ Place
Worker == Start \/ Repair \/ Show
Next == Uploads \/ Scan \/ Worker \/ Unreadable \/ Crash

Spec ==
  /\ Init /\ [][Next]_vars
  /\ WF_vars(UploadStill) /\ WF_vars(Look) /\ WF_vars(Place)
  /\ WF_vars(Worker) /\ WF_vars(Orphan /\ Scan)

(* A Live Photo ends as one photo.                                         *)
OnePhoto == Live => <>[](still /\ attached /\ ~own)

(* Any other video ends as an item of its own, and leaves the photo.       *)
TwoItems == ~Live => <>[](still /\ own /\ ~attached)
=============================================================================
