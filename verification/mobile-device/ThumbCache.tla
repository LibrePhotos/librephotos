------------------------------ MODULE ThumbCache ------------------------------
(***************************************************************************)
(* The mobile thumbnail cache: thumb_cache rows plus files in the cache    *)
(* directory, one file per photo (apps/mobile/src/sync/thumb-prefetch.ts,  *)
(* the policy in sync/thumbs.ts, the SQL in packages/local-db).            *)
(*                                                                         *)
(* prefetchThumb for a photo with no row:                                  *)
(*   Download   FileSystem.downloadAsync to the photo's path.              *)
(*   Select     evictForCap: total + incoming over the cap picks the least *)
(*              recently used row (selectEvictions).                       *)
(*   EvictFirst, EvictSecond  with Fixed removeThumb(victim) then          *)
(*              files.remove(victim); without, the file first.             *)
(*   Record     recordThumb.                                               *)
(* Each is its own await, and the app can be killed between any two.       *)
(* Settings "Clear cache" can be tapped at any time:                       *)
(*   ClearMode "returning" (the code): clearThumbRows is one               *)
(*     DELETE ... RETURNING file_path, then the files it returned are      *)
(*     deleted one by one.                                                 *)
(*   ClearMode "split": a SELECT of the paths, then a separate DELETE.     *)
(*   ClearMode "rowsOnly" (the code before this fix): the rows go and the  *)
(*     files stay.                                                         *)
(* With Locked (the code) a prefetch and a clear hold one lock in          *)
(* thumb-prefetch.ts (withThumbLock) from the download to the record and   *)
(* from the DELETE to the last file: a clear waits for the prefetch in     *)
(* flight, and the next prefetch waits for the clear.                      *)
(* With Fixed the first prefetch after a start runs sweepThumbFiles, which *)
(* deletes files without a row and rows without a file, before any         *)
(* download.                                                               *)
(* Every file is one unit of size; Cap counts units. The model leaves out  *)
(* which row is least recently used (touchThumbs).                         *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, Cap, MaxKills, MaxClears, Fixed, ClearMode, Locked

VARIABLES rows, files, pc, cur, victim, kills, clears, cs, clearing, holder

vars == <<rows, files, pc, cur, victim, kills, clears, cs, clearing, holder>>

None == "none"

TypeOK ==
  /\ rows \subseteq Photos
  /\ files \subseteq Photos
  /\ pc \in {"idle", "downloaded", "selected", "fileGone", "rowGone"}
  /\ cur \in Photos \cup {None}
  /\ victim \in Photos \cup {None}
  /\ kills \in 0..MaxKills
  /\ clears \in 0..MaxClears
  /\ cs \in {"idle", "read", "deleted"}
  /\ clearing \subseteq Photos
  /\ holder \in {"none", "prefetch", "clear"}

Init ==
  /\ rows = {} /\ files = {}
  /\ pc = "idle" /\ cur = None /\ victim = None
  /\ kills = 0 /\ clears = 0
  /\ cs = "idle" /\ clearing = {} /\ holder = "none"

Free == ~Locked \/ holder = "none"

Download(p) ==
  /\ pc = "idle" /\ p \notin rows /\ Free
  /\ files' = files \cup {p}
  /\ pc' = "downloaded" /\ cur' = p
  /\ holder' = IF Locked THEN "prefetch" ELSE holder
  /\ UNCHANGED <<rows, victim, kills, clears, cs, clearing>>

Select ==
  /\ pc = "downloaded"
  /\ IF Cardinality(rows) + 1 > Cap /\ rows \ {cur} # {}
     THEN \E v \in rows \ {cur} : victim' = v /\ pc' = "selected"
     ELSE victim' = None /\ pc' = "rowGone"
  /\ UNCHANGED <<rows, files, cur, kills, clears, cs, clearing, holder>>

EvictFirst ==
  /\ pc = "selected"
  /\ IF Fixed THEN rows' = rows \ {victim} /\ UNCHANGED files
              ELSE files' = files \ {victim} /\ UNCHANGED rows
  /\ pc' = "fileGone"
  /\ UNCHANGED <<cur, victim, kills, clears, cs, clearing, holder>>

EvictSecond ==
  /\ pc = "fileGone"
  /\ IF Fixed THEN files' = files \ {victim} /\ UNCHANGED rows
              ELSE rows' = rows \ {victim} /\ UNCHANGED files
  /\ pc' = "rowGone"
  /\ UNCHANGED <<cur, victim, kills, clears, cs, clearing, holder>>

Record ==
  /\ pc = "rowGone"
  /\ rows' = rows \cup {cur}
  /\ pc' = "idle" /\ cur' = None /\ victim' = None
  /\ holder' = IF holder = "prefetch" THEN "none" ELSE holder
  /\ UNCHANGED <<files, kills, clears, cs, clearing>>

\* "split" only: the SELECT of the paths.
ClearRead ==
  /\ ClearMode = "split" /\ cs = "idle" /\ clears < MaxClears /\ Free
  /\ clearing' = rows /\ cs' = "read" /\ clears' = clears + 1
  /\ holder' = IF Locked THEN "clear" ELSE holder
  /\ UNCHANGED <<rows, files, pc, cur, victim, kills>>

\* The DELETE: with "returning" it is also the read of the paths.
ClearRows ==
  /\ IF ClearMode = "split"
     THEN cs = "read" /\ UNCHANGED <<clearing, clears, holder>>
     ELSE /\ cs = "idle" /\ clears < MaxClears /\ Free
          /\ clearing' = IF ClearMode = "returning" THEN rows ELSE {}
          /\ clears' = clears + 1
          /\ holder' = IF Locked THEN "clear" ELSE holder
  /\ rows' = {} /\ cs' = "deleted"
  /\ UNCHANGED <<files, pc, cur, victim, kills>>

ClearFiles ==
  /\ cs = "deleted"
  /\ files' = files \ clearing
  /\ cs' = "idle" /\ clearing' = {}
  /\ holder' = IF holder = "clear" THEN "none" ELSE holder
  /\ UNCHANGED <<rows, pc, cur, victim, kills, clears>>

\* The OS kills the app; on the next start the fixed build sweeps the
\* directory for files without a row.
KillAndRestart ==
  /\ kills < MaxKills /\ (pc # "idle" \/ cs # "idle")
  /\ pc' = "idle" /\ cur' = None /\ victim' = None
  /\ cs' = "idle" /\ clearing' = {} /\ holder' = "none"
  /\ kills' = kills + 1
  /\ files' = IF Fixed THEN files \cap rows ELSE files
  /\ UNCHANGED <<rows, clears>>

Next ==
  \/ \E p \in Photos : Download(p)
  \/ Select \/ EvictFirst \/ EvictSecond \/ Record \/ KillAndRestart
  \/ ClearRead \/ ClearRows \/ ClearFiles

Spec == Init /\ [][Next]_vars

\* A row the grid reads always names a file that exists (useThumbSource
\* takes the row's path as the tile's source and never falls back).
NoDanglingRow == rows \subseteq files

\* The same, between prefetches and clears: what survives a kill.
NoDanglingRowAtRest == (pc = "idle" /\ cs = "idle") => rows \subseteq files

\* Between prefetches and clears no file is left that no row names.
NoOrphanFileAtRest == (pc = "idle" /\ cs = "idle") => files \subseteq rows

\* The cache directory stays within the cap (plus the one being fetched).
DiskWithinCap == Cardinality(files) <= Cap + 1
===============================================================================
