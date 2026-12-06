------------------------------ MODULE RawMerge ------------------------------
(***************************************************************************)
(* The repair after a scan (directory_watcher/repair_jobs.py): a photo     *)
(* that is only a RAW file, beside a photo of the same name that is a      *)
(* JPEG, becomes a file of that photo and its own row is deleted, while    *)
(* the user works on either of them.                                       *)
(*                                                                         *)
(* Give(p, g)  the user gives photo p something: an album, a tag, a        *)
(*             rating, a caption, a name on a face, a share, an edit.      *)
(* Trash(p)    p goes to the trash, or comes back.                         *)
(* Look        the job picks the pair (find_matching_jpeg_photo).          *)
(* Merge       the files move and the RAW photo's row is deleted.          *)
(*                                                                         *)
(* Check = "locked": the rows are locked, and the job leaves the pair      *)
(* alone if the RAW photo has something the JPEG lacks or is trashed       *)
(* where the other is not. "looked": the same, as the pair was when it was *)
(* picked. "none": every pair is merged (the code before 1.8.0).           *)
(* Known are the gifts the job looks for; the test lists every field and   *)
(* relation of a photo, so that a new one is not forgotten.                *)
(***************************************************************************)
EXTENDS FiniteSets

CONSTANTS Gifts, Known, Check

VARIABLES has, trashed, raw, job, mergeable, lost

vars == <<has, trashed, raw, job, mergeable, lost>>

Photos == {"raw", "jpeg"}

Init ==
  /\ has \in [Photos -> SUBSET Gifts]
  /\ trashed \in [Photos -> BOOLEAN]
  /\ raw = TRUE /\ job = "idle" /\ mergeable = FALSE /\ lost = {}

There(p) == p = "jpeg" \/ raw

Give(p, g) ==
  /\ There(p) /\ g \notin has[p]
  /\ has' = [has EXCEPT ![p] = @ \cup {g}]
  /\ UNCHANGED <<trashed, raw, job, mergeable, lost>>

Trash(p) ==
  /\ There(p)
  /\ trashed' = [trashed EXCEPT ![p] = ~@]
  /\ UNCHANGED <<has, raw, job, mergeable, lost>>

Same == has["raw"] \cap Known \subseteq has["jpeg"] /\ trashed["raw"] = trashed["jpeg"]

Look ==
  /\ raw /\ job = "idle"
  /\ job' = "picked" /\ mergeable' = Same
  /\ UNCHANGED <<has, trashed, raw, lost>>

Merge ==
  /\ job = "picked"
  /\ job' = "idle"
  /\ LET merges == CASE Check = "locked" -> Same [] Check = "looked" -> mergeable [] OTHER -> TRUE
     IN /\ raw' = ~merges
        /\ lost' = IF merges
                     THEN (has["raw"] \ has["jpeg"])
                            \cup (IF trashed["raw"] # trashed["jpeg"] THEN {"state"} ELSE {})
                     ELSE lost
  /\ UNCHANGED <<has, trashed, mergeable>>

Next ==
  \/ Look \/ Merge
  \/ \E p \in Photos : Trash(p) \/ \E g \in Gifts : Give(p, g)

Spec == Init /\ [][Next]_vars

TypeOK == has \in [Photos -> SUBSET Gifts] /\ raw \in BOOLEAN /\ job \in {"idle", "picked"}

NothingLost == lost = {}
=============================================================================
