---------------------------- MODULE ContentCheck ----------------------------
(***************************************************************************)
(* Check file contents (directory_watcher/content_check.py) against a      *)
(* worker that is killed and against the incremental scans after it.       *)
(*                                                                         *)
(* Replace     another program puts new contents into the file and keeps   *)
(*             its old modification time.                                  *)
(* Rekey       the check hashes the file and moves its row to the new      *)
(*             contents (rekey_replaced_file); the photo to read again is  *)
(*             remembered in the job's memory.                             *)
(* Queue       the job ends and queues a scan of those photos.             *)
(* Kill        the worker dies; the job runs again from the start.         *)
(* Rescan      the queued scan reads the photo's metadata.                 *)
(* Scan        an incremental scan. What the row recorded of the file's    *)
(*             modification time (indexed_mtimes.py) decides: "seen"       *)
(*             leaves it alone, "never" reads it, and "none", a row        *)
(*             without a record, is judged by the modification time, which *)
(*             is old: the scan records it as seen and leaves it alone.    *)
(*                                                                         *)
(* Marked: the rekey itself marks the photo's files as never read. Without *)
(* it the new row has no record (the code before 1.8.0).                   *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS MaxReplaced, MaxKills, Marked

VARIABLES disk, hash, read, record, job, rescan, kills

vars == <<disk, hash, read, record, job, rescan, kills>>

Init ==
  /\ disk = 0 /\ hash = 0 /\ read = 0
  /\ record = "seen" /\ job = "idle" /\ rescan = FALSE /\ kills = 0

Replace ==
  /\ disk < MaxReplaced /\ disk' = disk + 1
  /\ UNCHANGED <<hash, read, record, job, rescan, kills>>

Rekey ==
  /\ job = "idle" /\ hash # disk
  /\ hash' = disk /\ job' = "found"
  /\ record' = IF Marked THEN "never" ELSE "none"
  /\ UNCHANGED <<disk, read, rescan, kills>>

Queue ==
  /\ job = "found"
  /\ job' = "idle" /\ rescan' = TRUE
  /\ UNCHANGED <<disk, hash, read, record, kills>>

Kill ==
  /\ job = "found" /\ kills < MaxKills
  /\ job' = "idle" /\ kills' = kills + 1
  /\ UNCHANGED <<disk, hash, read, record, rescan>>

Reads == read' = disk /\ hash' = disk /\ record' = "seen"

Rescan ==
  /\ rescan /\ rescan' = FALSE /\ Reads
  /\ UNCHANGED <<disk, job, kills>>

Scan ==
  /\ record # "seen"
  /\ IF record = "never" THEN Reads
     ELSE record' = "seen" /\ UNCHANGED <<read, hash>>
  /\ UNCHANGED <<disk, job, rescan, kills>>

Next == Replace \/ Rekey \/ Queue \/ Kill \/ Rescan \/ Scan

Spec ==
  /\ Init /\ [][Next]_vars
  /\ WF_vars(Rekey) /\ WF_vars(Queue) /\ WF_vars(Rescan) /\ WF_vars(Scan)

TypeOK == hash <= disk /\ read <= disk /\ record \in {"seen", "never", "none"}

ReadAgain == <>[](read = disk)
=============================================================================
