--------------------------- MODULE LabelFileRead ---------------------------
(* A photo's colour label (or pick flag) and a rescan that reads it from    *)
(* the file (#3004). Both fields go the same way; the model has one.        *)
(* Code (apps/backend/api/models/photo_metadata.py,                         *)
(* apps/backend/api/metadata/edits.py):                                     *)
(*  Label(v)      edits.set_label -> _label_batch: the row under            *)
(*                select_for_update, the UPDATE and the MetadataEdit in     *)
(*                one transaction; a photo that has v already is skipped    *)
(*  ScanTake      PhotoMetadata._apply_file_labels with Locked: the row     *)
(*                under select_for_update, the edit history                 *)
(*                (_labels_to_take) and the UPDATE in one transaction       *)
(*  ScanRead,     without Locked (mutation): the history is read first and  *)
(*  ScanWrite     the UPDATE runs later, WHERE the label is still the one   *)
(*                the scan loaded                                           *)
(*  Restore       edits._revert_all: the "_all" row and the file's label    *)
(* Promise UserLabelSurvives: a label the user set after the last restore   *)
(* is the photo's label, whatever the file says.                            *)
EXTENDS Naturals

CONSTANTS Labels, FileLabel, MaxEdits, MaxScans, Locked

VARIABLES label, edited, lastUser, scanPc, snap, sawEdited, edits, scans
vars == <<label, edited, lastUser, scanPc, snap, sawEdited, edits, scans>>

Init == /\ label \in Labels /\ edited = FALSE /\ lastUser = label
        /\ scanPc = "idle" /\ snap = label /\ sawEdited = FALSE
        /\ edits = 0 /\ scans = 0

Label(v) == /\ edits < MaxEdits /\ v # label
            /\ label' = v /\ edited' = TRUE /\ lastUser' = v
            /\ edits' = edits + 1
            /\ UNCHANGED <<scanPc, snap, sawEdited, scans>>

ScanTake == /\ Locked /\ scanPc = "idle" /\ scans < MaxScans
            /\ label' = IF edited THEN label ELSE FileLabel
            /\ scans' = scans + 1
            /\ UNCHANGED <<edited, lastUser, scanPc, snap, sawEdited, edits>>

ScanRead == /\ ~Locked /\ scanPc = "idle" /\ scans < MaxScans
            /\ scanPc' = "read" /\ snap' = label /\ sawEdited' = edited
            /\ scans' = scans + 1
            /\ UNCHANGED <<label, edited, lastUser, edits>>

ScanWrite == /\ scanPc = "read"
             /\ label' = IF ~sawEdited /\ label = snap THEN FileLabel ELSE label
             /\ scanPc' = "idle"
             /\ UNCHANGED <<edited, lastUser, snap, sawEdited, edits, scans>>

Restore == /\ edits < MaxEdits
           /\ label' = FileLabel /\ edited' = FALSE /\ edits' = edits + 1
           /\ UNCHANGED <<lastUser, scanPc, snap, sawEdited, scans>>

Next == \/ \E v \in Labels : Label(v)
        \/ ScanTake \/ ScanRead \/ ScanWrite \/ Restore

Spec == Init /\ [][Next]_vars

TypeOK == /\ label \in Labels /\ lastUser \in Labels /\ snap \in Labels
          /\ edited \in BOOLEAN /\ sawEdited \in BOOLEAN
          /\ scanPc \in {"idle", "read"}

UserLabelSurvives == edited => label = lastUser
=============================================================================
