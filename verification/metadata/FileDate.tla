------------------------------ MODULE FileDate ------------------------------
(* The date of a photo whose file names none: the last default date rule     *)
(* reads the file's modified time, and everything that moves that time or    *)
(* brings a better date.                                                     *)
EXTENDS Naturals

CONSTANTS
  Times,           \* dates, 1 the earliest
  MaxSteps,        \* changes of the file
  KeepsEarliest,   \* photo_datetime._earliest_file_time, in a scan
  ReapplyKeeps,    \* the same in reapply_date_rules
  DeviceBeatsFile  \* apply_device_timestamp_fallback asks dated_by_file_time

None == 0

VARIABLES
  mtime,    \* the file's modified time
  tag,      \* the date in the file's tags
  set,      \* Photo.timestamp: by hand, or the uploading device's time
  byHand,   \* the date the user typed
  shown,    \* Photo.exif_timestamp
  source,   \* Photo.exif_timestamp_source
  device,   \* "due": the upload still has to hand over its time
  steps

vars == <<mtime, tag, set, byHand, shown, source, device, steps>>

TypeOK ==
  /\ mtime \in Times
  /\ tag \in Times \cup {None}
  /\ set \in Times \cup {None}
  /\ byHand \in Times \cup {None}
  /\ shown \in Times \cup {None}
  /\ source \in {"none", "file", "tag", "set"}
  /\ device \in {"due", "done"}
  /\ steps \in 0..MaxSteps

Init ==
  /\ mtime \in Times
  /\ tag \in Times \cup {None}
  /\ set = None
  /\ byHand = None
  /\ shown = None
  /\ source = "none"
  /\ device \in {"due", "done"}
  /\ steps = 0

(* ExifTool writes a rating or a name into the file, a copy, a restore of    *)
(* the old time: the modified time is another one.                          *)
FileTimeMoves ==
  /\ steps < MaxSteps
  /\ \E t \in Times \ {mtime}: mtime' = t
  /\ steps' = steps + 1
  /\ UNCHANGED <<tag, set, byHand, shown, source, device>>

(* Another program writes a date into the file.                             *)
TagAppears ==
  /\ steps < MaxSteps
  /\ tag = None
  /\ \E t \in Times: tag' = t
  /\ steps' = steps + 1
  /\ UNCHANGED <<mtime, set, byHand, shown, source, device>>

(* photo_datetime.extract_date_time, from an import or a rescan.            *)
Scan ==
  /\ IF set # None
       THEN shown' = set /\ source' = "set"
     ELSE IF tag # None
       THEN shown' = tag /\ source' = "tag"
     ELSE /\ shown' = IF KeepsEarliest /\ source = "file" /\ shown < mtime
                        THEN shown ELSE mtime
          /\ source' = "file"
  /\ UNCHANGED <<mtime, tag, set, byHand, device, steps>>

(* photo_datetime.reapply_date_rules, which the user starts.                 *)
Reapply ==
  /\ source # "none"
  /\ set = None
  /\ IF tag # None
       THEN shown' = tag /\ source' = "tag"
     ELSE /\ shown' = IF ReapplyKeeps /\ source = "file" /\ shown < mtime
                        THEN shown ELSE mtime
          /\ source' = "file"
  /\ UNCHANGED <<mtime, tag, set, byHand, device, steps>>

(* file_handlers.apply_device_timestamp_fallback, once, after the import.   *)
DeviceTime ==
  /\ device = "due"
  /\ source # "none"
  /\ device' = "done"
  /\ IF source = "file" /\ DeviceBeatsFile
       THEN \E t \in Times:
              set' = t /\ shown' = t /\ source' = "set"
       ELSE UNCHANGED <<set, shown, source>>
  /\ UNCHANGED <<mtime, tag, byHand, steps>>

(* metadata.edits.set_capture_time.                                         *)
UserSets ==
  /\ steps < MaxSteps
  /\ source # "none"
  /\ \E t \in Times: set' = t /\ byHand' = t /\ shown' = t
  /\ source' = "set"
  /\ steps' = steps + 1
  /\ UNCHANGED <<mtime, tag, device>>

Next ==
  FileTimeMoves \/ TagAppears \/ Scan \/ Reapply \/ DeviceTime \/ UserSets

Spec == Init /\ [][Next]_vars

(* A photo dated by its file never moves to a later day by itself.          *)
NeverLater == [][source = "file" /\ source' = "file" => shown' <= shown]_vars

HandDateWins == byHand # None => shown = byHand

FileTimeIsTheLastResort == source = "file" => set = None

(* The step that hands over the time leaves no photo on its file's date.    *)
DeviceTimeWins == [][device = "due" /\ device' = "done" => source' # "file"]_vars

TagBeatsFile ==
  [][source' = "file" /\ (shown' # shown \/ source # "file") => tag = None]_vars
=============================================================================
