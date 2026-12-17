---------------------------- MODULE MovieDuplicate ----------------------------
(* POST /api/movies/<id>/duplicate/ (api/movies/store.py duplicate_movie),
   with the source movie's music changed at the same time.

   DLock      one transaction: the source's row under select_for_update, its
              music_file read.
   DLink      files.link_or_copy of that music file into the copy's own
              folder under a new name; a file gone meanwhile raises.
   DCommit    Movie.objects.create of the copy with the music read, and the
              commit. With CommitFirst (a mutation) the row is committed
              first and the file linked after it.
   DFail      any exception before the commit (a full disk, the database):
              the transaction rolls back and, with Cleanup, the copy's folder
              is removed.
   DCrash     the process is killed before the commit: nothing runs after.
   SrcClear   store.clear_music or set_music on the source: under the same
              row lock, its old file removed after its commit. *)
EXTENDS Naturals

CONSTANTS Cleanup, CommitFirst

VARIABLES dpc, readMusic, srcMusic, copyRow, copyMusic, copyFile

vars == <<dpc, readMusic, srcMusic, copyRow, copyMusic, copyFile>>

Holding == dpc \in {"locked", "linked"}

TypeOK ==
  /\ dpc \in {"idle", "locked", "linked", "committed", "done", "crashed"}
  /\ readMusic \in BOOLEAN /\ srcMusic \in BOOLEAN
  /\ copyRow \in BOOLEAN /\ copyMusic \in BOOLEAN /\ copyFile \in BOOLEAN

Init ==
  /\ dpc = "idle" /\ readMusic = FALSE /\ srcMusic \in BOOLEAN
  /\ copyRow = FALSE /\ copyMusic = FALSE /\ copyFile = FALSE

DLock ==
  /\ dpc = "idle"
  /\ dpc' = "locked" /\ readMusic' = srcMusic
  /\ UNCHANGED <<srcMusic, copyRow, copyMusic, copyFile>>

DLink ==
  /\ ~CommitFirst /\ dpc = "locked" /\ readMusic /\ srcMusic
  /\ dpc' = "linked" /\ copyFile' = TRUE
  /\ UNCHANGED <<readMusic, srcMusic, copyRow, copyMusic>>

DCommit ==
  /\ IF CommitFirst THEN dpc = "locked"
     ELSE dpc = "linked" \/ (dpc = "locked" /\ ~readMusic)
  /\ copyRow' = TRUE /\ copyMusic' = readMusic
  /\ dpc' = IF CommitFirst /\ readMusic THEN "committed" ELSE "done"
  /\ UNCHANGED <<readMusic, srcMusic, copyFile>>

DLinkAfter ==
  /\ dpc = "committed"
  /\ copyFile' = srcMusic
  /\ dpc' = "done"
  /\ UNCHANGED <<readMusic, srcMusic, copyRow, copyMusic>>

DFail ==
  /\ Holding
  /\ dpc' = "done"
  /\ copyFile' = IF Cleanup THEN FALSE ELSE copyFile
  /\ UNCHANGED <<readMusic, srcMusic, copyRow, copyMusic>>

DCrash ==
  /\ Holding
  /\ dpc' = "crashed"
  /\ UNCHANGED <<readMusic, srcMusic, copyRow, copyMusic, copyFile>>

SrcClear ==
  /\ ~Holding
  /\ srcMusic' = ~srcMusic
  /\ UNCHANGED <<dpc, readMusic, copyRow, copyMusic, copyFile>>

Next == DLock \/ DLink \/ DCommit \/ DLinkAfter \/ DFail \/ DCrash \/ SrcClear

Spec == Init /\ [][Next]_vars

\* A copy that says it has music has its own file.
CopyMusicOnDisk == (copyRow /\ copyMusic) => copyFile
\* A failed duplicate leaves no file: one is there only with its row, while the duplicate runs, or after a kill.
NoStrayFile == copyFile => (copyRow \/ Holding \/ dpc = "crashed")
=============================================================================
