---- MODULE MoveClaim ----
(* Promise: a move or rename of a photo's file never loses a write to that
   file and never pulls the file away from under a rescan read
   (api/metadata/file_claim.py: every ExifTool write and the rescan read of
   the photo's file take the one per-photo file claim, Photo.file_writer).
   Stated as: once everything is done, the file the row points at holds the
   writer's edit, the rescan found the file, and no empty placeholder is
   left in the target folder.

   One photo, its file at S, moved to T.

   Writer (an ExifTool write-back: write_holding_file,
   write_unwritten_keywords, the rating write):
     WLoad   the photo row is loaded with its main file's path (the request,
             the job's argument)
     WClaim  claim_file: one conditional UPDATE on Photo.file_writer; a busy
             claim queues a retry for the claim's end, so the step waits.
             With FreshPath (the code) claim_file reloads main_file, so the
             path is the one recorded when the claim was taken; without it
             the path loaded before the claim is used.
     WWrite  ExifTool writes a new file next to the path and renames it over
             the path; on a missing file it fails and the edit is not
             written (logged, not retried). Then the claim is released.
   Reader (the rescan read of a scan, extract_exif_data, for an owner who
   writes to files): RLoad, RClaim, RRead. RClaim takes the claim with
   FILE_READ_LEASE when it is free; when it is busy the read goes on
   without it (it only imports no keyword), at the path loaded before. So
   the claim alone does not keep a read off a move: with ScanExclusive
   (the code) a scan and a move or rename of the same owner refuse each
   other (_refused_types in api/jobs/queue.py, run_in_request), so the
   reader runs only while no mover works.
   Mover (api/photos/files.py move_photo_files / rename_photo_files):
     MClaim  _holding_file: claim_file with the move's 10-minute lease, the
             token is the PendingMove holder; busy -> FileBusyError and the
             photo is queued again (moves.requeue_busy_moves), so the step
             waits. With MoverClaims = FALSE (the code before this round)
             there is no claim.
     MLink   no_replace.place: os.link (a second name of the same bytes; a
             later ExifTool rename at S gives S new bytes and leaves T as
             it was), or the copy of a cross-device move. When the source
             vanished: with LinkOnlyOnRefusal (the code) the fallback runs
             only for errors that say "cannot link" and nothing is left at
             T; without it (the code before this round) the fallback made
             the empty placeholder at T and left it there.
     MUnlink the source name is removed
     MRecord the transaction that records File.path = T, deletes the
             pending move and releases the claim
   VanishSource  another app deletes the source before the mover links it.

   Not modelled: the pending-move journal, its sweep and a kill
   (MoveKill), the claim's lease end (the mover renews it with the journal,
   also during a long copy). *)
EXTENDS Naturals

CONSTANTS MoverClaims, FreshPath, Writer, Reader, Vanish, LinkOnlyOnRefusal,
          ScanExclusive

Locs == {"S", "T"}
Bytes == {"none", "old", "new", "empty"}

VARIABLES row, disk, claim, wpc, wpath, rpc, rpath, mpc, vanished

vars == <<row, disk, claim, wpc, wpath, rpc, rpath, mpc, vanished>>

TypeOK ==
  /\ row \in Locs
  /\ disk \in [Locs -> Bytes]
  /\ claim \in {"none", "w", "r", "m"}
  /\ wpc \in {"load", "claim", "write", "done", "lost"}
  /\ wpath \in Locs
  /\ rpc \in {"load", "claim", "read", "done", "missing"}
  /\ rpath \in Locs
  /\ mpc \in {"claim", "link", "unlink", "record", "done", "failed"}
  /\ vanished \in BOOLEAN

Init ==
  /\ row = "S"
  /\ disk = [l \in Locs |-> IF l = "S" THEN "old" ELSE "none"]
  /\ claim = "none"
  /\ wpc = IF Writer THEN "load" ELSE "done"
  /\ wpath = "S"
  /\ rpc = IF Reader THEN "load" ELSE "done"
  /\ rpath = "S"
  /\ mpc = "claim"
  /\ vanished = FALSE

OnDisk(l) == disk[l] \in {"old", "new"}

WLoad ==
  /\ wpc = "load"
  /\ wpath' = row /\ wpc' = "claim"
  /\ UNCHANGED <<row, disk, claim, rpc, rpath, mpc, vanished>>

WClaim ==
  /\ wpc = "claim" /\ claim = "none"
  /\ claim' = "w"
  /\ wpath' = IF FreshPath THEN row ELSE wpath
  /\ wpc' = "write"
  /\ UNCHANGED <<row, disk, rpc, rpath, mpc, vanished>>

WWrite ==
  /\ wpc = "write"
  /\ IF OnDisk(wpath)
       THEN /\ disk' = [disk EXCEPT ![wpath] = "new"] /\ wpc' = "done"
       ELSE /\ wpc' = "lost" /\ UNCHANGED disk
  /\ claim' = IF claim = "w" THEN "none" ELSE claim
  /\ UNCHANGED <<row, wpath, rpc, rpath, mpc, vanished>>

MoverIdle == mpc \in {"claim", "done", "failed"}

RLoad ==
  /\ rpc = "load"
  /\ ScanExclusive => MoverIdle
  /\ rpath' = row /\ rpc' = "claim"
  /\ UNCHANGED <<row, disk, claim, wpc, wpath, mpc, vanished>>

RClaim ==
  /\ rpc = "claim"
  /\ IF claim = "none"
       THEN /\ claim' = "r"
            /\ rpath' = IF FreshPath THEN row ELSE rpath
       ELSE UNCHANGED <<claim, rpath>>
  /\ rpc' = "read"
  /\ UNCHANGED <<row, disk, wpc, wpath, mpc, vanished>>

RRead ==
  /\ rpc = "read"
  /\ rpc' = IF OnDisk(rpath) THEN "done" ELSE "missing"
  /\ claim' = IF claim = "r" THEN "none" ELSE claim
  /\ UNCHANGED <<row, disk, wpc, wpath, rpath, mpc, vanished>>

Release == IF MoverClaims THEN "none" ELSE claim

MClaim ==
  /\ mpc = "claim"
  /\ ScanExclusive => rpc \in {"load", "done", "missing"}
  /\ MoverClaims => claim = "none"
  /\ claim' = IF MoverClaims THEN "m" ELSE claim
  /\ mpc' = "link"
  /\ UNCHANGED <<row, disk, wpc, wpath, rpc, rpath, vanished>>

MLink ==
  /\ mpc = "link"
  /\ IF OnDisk("S")
       THEN /\ disk' = [disk EXCEPT !["T"] = disk["S"]] /\ mpc' = "unlink"
            /\ UNCHANGED claim
       ELSE /\ disk' = IF LinkOnlyOnRefusal THEN disk
                       ELSE [disk EXCEPT !["T"] = "empty"]
            /\ mpc' = "failed" /\ claim' = Release
  /\ UNCHANGED <<row, wpc, wpath, rpc, rpath, vanished>>

MUnlink ==
  /\ mpc = "unlink"
  /\ disk' = [disk EXCEPT !["S"] = "none"]
  /\ mpc' = "record"
  /\ UNCHANGED <<row, claim, wpc, wpath, rpc, rpath, vanished>>

MRecord ==
  /\ mpc = "record"
  /\ row' = "T" /\ claim' = Release /\ mpc' = "done"
  /\ UNCHANGED <<disk, wpc, wpath, rpc, rpath, vanished>>

VanishSource ==
  /\ Vanish /\ ~vanished /\ mpc \in {"claim", "link"}
  /\ disk' = [disk EXCEPT !["S"] = "none"] /\ vanished' = TRUE
  /\ UNCHANGED <<row, claim, wpc, wpath, rpc, rpath, mpc>>

Settled ==
  /\ wpc \in {"done", "lost"} /\ rpc \in {"done", "missing"}
  /\ mpc \in {"done", "failed"}

Rest == Settled /\ UNCHANGED vars

Next ==
  \/ WLoad \/ WClaim \/ WWrite
  \/ RLoad \/ RClaim \/ RRead
  \/ MClaim \/ MLink \/ MUnlink \/ MRecord
  \/ VanishSource
  \/ Rest

Spec == Init /\ [][Next]_vars

EditKept ==
  (Writer /\ Settled /\ ~vanished) =>
    /\ wpc = "done"
    /\ disk[row] = "new"
    /\ \A l \in Locs : l # row => disk[l] = "none"

ReadFindsFile == rpc # "missing"

NoPlaceholder == \A l \in Locs : disk[l] # "empty"
====
