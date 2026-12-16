--------------------------- MODULE LivePhotoPair ---------------------------
(***************************************************************************)
(* A still and a video of the same name in one folder: one photo when the  *)
(* video is the still's moving half (Live = TRUE), two when it is not.     *)
(* Every user who scans the folder has photos of their own, but the row of *)
(* the video file, with its mark "checked", is one for all.                *)
(*                                                                         *)
(* UploadStill  create_new_image(still) by the uploader.                   *)
(* Look, Place  create_new_image(video): looks for the still's photo, then *)
(*              joins it or makes a photo of its own.                      *)
(* Scan         handle_file_group with both files: split_group, one photo  *)
(*              per part, settle.                                          *)
(* ScanBlind    the same while the video cannot be read.                   *)
(* Start        repair_live_photos, after every scan and upload import.    *)
(* Repair       a hidden video leaves the still and gets its own photo, or *)
(*              a video's own photo is merged; then settle.                *)
(* Fail         the file cannot be read, the group fails or the worker     *)
(*              dies; the next scan or upload starts the repair again.     *)
(*                                                                         *)
(* Rule = "half": moves_with. "name": the name alone (before 1.9.0).       *)
(* Repairs = FALSE: the repair leaves videos alone (before 1.9.0).         *)
(* Settle = "all": checked once every user's photos are as they should be. *)
(*          "one": once this user's are. "always": whatever came of it.    *)
(* Unmarks = FALSE: a scan that cannot read the video leaves the mark.     *)
(* Atomic = FALSE: the video leaves the still in a transaction of its own. *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Users, Uploader, Live, Rule, Repairs, Old, Settle, Unmarks, Atomic

VARIABLES still, attached, own, checked, up, seen, due, rep, faults

vars == <<still, attached, own, checked, up, seen, due, rep, faults>>

Files == {"still", "video"}

TypeOK ==
  /\ still \in [Users -> BOOLEAN] /\ attached \in [Users -> BOOLEAN]
  /\ own \in [Users -> BOOLEAN] /\ due \in [Users -> BOOLEAN]
  /\ rep \in [Users -> {"idle", "run"}]
  /\ checked \in BOOLEAN /\ seen \in BOOLEAN
  /\ up \in [Files -> {"todo", "looked", "done"}]
  /\ faults \in 0..1

Init ==
  /\ checked = FALSE /\ seen = FALSE /\ faults = 0
  /\ rep = [u \in Users |-> "idle"]
  /\ due = [u \in Users |-> Old]
  /\ still = [u \in Users |-> Old]
  /\ IF Old
       THEN /\ attached \in [Users -> BOOLEAN] /\ own \in [Users -> BOOLEAN]
            /\ \A u \in Users : attached[u] \/ own[u]
            /\ up = [f \in Files |-> "done"]
       ELSE /\ attached = [u \in Users |-> FALSE]
            /\ own = [u \in Users |-> FALSE]
            /\ up = [f \in Files |-> "todo"]

Joins == Rule = "name" \/ Live

Settled(u, att, ow) ==
  LET Right(v) == (att[v] \/ ow[v]) => (att[v] = Joins /\ ow[v] = ~Joins)
  IN CASE Settle = "all" -> \A v \in Users : Right(v)
       [] Settle = "one" -> Right(u)
       [] OTHER -> TRUE

UploadStill ==
  /\ up["still"] = "todo"
  /\ up' = [up EXCEPT !["still"] = "done"]
  /\ still' = [still EXCEPT ![Uploader] = TRUE]
  /\ due' = [due EXCEPT ![Uploader] = TRUE]
  /\ UNCHANGED <<attached, own, checked, seen, rep, faults>>

Look ==
  /\ up["video"] = "todo"
  /\ up' = [up EXCEPT !["video"] = "looked"] /\ seen' = still[Uploader]
  /\ UNCHANGED <<still, attached, own, checked, due, rep, faults>>

Place ==
  /\ up["video"] = "looked"
  /\ up' = [up EXCEPT !["video"] = "done"]
  /\ due' = [due EXCEPT ![Uploader] = TRUE]
  /\ IF seen /\ Joins
       THEN attached' = [attached EXCEPT ![Uploader] = TRUE] /\ UNCHANGED own
       ELSE own' = [own EXCEPT ![Uploader] = TRUE] /\ UNCHANGED attached
  /\ UNCHANGED <<still, checked, seen, rep, faults>>

OnDisk == \A f \in Files : up[f] = "done"

Scan(u) ==
  /\ OnDisk
  /\ still' = [still EXCEPT ![u] = TRUE]
  /\ IF Joins
       THEN attached' = [attached EXCEPT ![u] = TRUE] /\ UNCHANGED own
       ELSE /\ attached' = [attached EXCEPT ![u] = FALSE]
            /\ own' = [own EXCEPT ![u] = TRUE]
  /\ checked' = Settled(u, attached', own')
  /\ due' = [due EXCEPT ![u] = TRUE]
  /\ UNCHANGED <<up, seen, rep, faults>>

ScanBlind(u) ==
  /\ OnDisk /\ faults = 0 /\ faults' = 1
  /\ still' = [still EXCEPT ![u] = TRUE]
  /\ IF attached[u]
       THEN UNCHANGED <<attached, own>>
       ELSE /\ attached' = [attached EXCEPT ![u] = FALSE]
            /\ own' = [own EXCEPT ![u] = TRUE]
  /\ due' = [due EXCEPT ![u] = TRUE]
  /\ checked' = (checked /\ ~Unmarks)
  /\ UNCHANGED <<up, seen, rep>>

Start(u) ==
  /\ Repairs /\ rep[u] = "idle" /\ due[u]
  /\ rep' = [rep EXCEPT ![u] = "run"] /\ due' = [due EXCEPT ![u] = FALSE]
  /\ UNCHANGED <<still, attached, own, checked, up, seen, faults>>

Candidate(u) == ~checked /\ still[u] /\ (attached[u] \/ own[u])

Repair(u) ==
  /\ rep[u] = "run" /\ rep' = [rep EXCEPT ![u] = "idle"]
  /\ IF Candidate(u)
       THEN /\ attached' = [attached EXCEPT ![u] = Joins]
            /\ own' = [own EXCEPT ![u] = ~Joins]
            /\ checked' = Settled(u, attached', own')
       ELSE UNCHANGED <<attached, own, checked>>
  /\ UNCHANGED <<still, up, seen, due, faults>>

Fail(u) ==
  /\ rep[u] = "run" /\ faults = 0 /\ faults' = 1
  /\ rep' = [rep EXCEPT ![u] = "idle"]
  /\ due' = [due EXCEPT ![u] = TRUE]
  /\ attached' = IF ~Atomic /\ Candidate(u) /\ ~Joins
                   THEN [attached EXCEPT ![u] = FALSE] ELSE attached
  /\ checked' = (checked \/ (Settle = "always" /\ Candidate(u)))
  /\ UNCHANGED <<still, own, up, seen>>

Uploads == UploadStill \/ Look \/ Place
Worker(u) == Start(u) \/ Repair(u)
Next ==
  \/ Uploads
  \/ \E u \in Users : Scan(u) \/ ScanBlind(u) \/ Worker(u) \/ Fail(u)

Spec ==
  /\ Init /\ [][Next]_vars
  /\ WF_vars(UploadStill) /\ WF_vars(Look) /\ WF_vars(Place)
  /\ \A u \in Users : WF_vars(Worker(u))

(* A Live Photo ends as one photo, for everybody who has it.               *)
OnePhoto ==
  Live => \A u \in Users : <>[](still[u] => (attached[u] /\ ~own[u]))

(* Any other video ends as an item of its own, and leaves the photo.       *)
TwoItems ==
  ~Live => \A u \in Users : <>[](still[u] => (own[u] /\ ~attached[u]))
=============================================================================
