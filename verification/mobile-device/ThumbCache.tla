------------------------------ MODULE ThumbCache ------------------------------
(***************************************************************************)
(* The mobile thumbnail cache: thumb_cache rows plus files in the cache    *)
(* directory, one file per photo (apps/mobile/src/sync/thumb-prefetch.ts,  *)
(* the policy in sync/thumbs.ts).                                          *)
(*                                                                         *)
(* prefetchThumb for a photo with no row:                                  *)
(*   Download   FileSystem.downloadAsync to the final path.                *)
(*   Select     evictForCap: total + incoming over the cap picks the least *)
(*              recently used row (selectEvictions).                       *)
(*   EvictFirst, EvictSecond  with Fixed removeThumb(victim) then          *)
(*              files.remove(victim); without, the file first.             *)
(*   Record     recordThumb.                                               *)
(* Each is its own await, and the app can be killed between any two.       *)
(* Clear is the settings "Clear cache": with Fixed clearThumbCacheFiles    *)
(* deletes every row and then the files those rows named; without, only   *)
(* the rows. With Fixed the first prefetch after a start runs              *)
(* sweepThumbFiles, which deletes files without a row and rows without a   *)
(* file, before any download.                                              *)
(* Every file is one unit of size; Cap counts units. The model leaves out  *)
(* which row is least recently used (touchThumbs).                         *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, Cap, MaxKills, MaxClears, Fixed

VARIABLES rows, files, pc, cur, victim, kills, clears

vars == <<rows, files, pc, cur, victim, kills, clears>>

None == "none"

TypeOK ==
  /\ rows \subseteq Photos
  /\ files \subseteq Photos
  /\ pc \in {"idle", "downloaded", "selected", "fileGone", "rowGone"}
  /\ cur \in Photos \cup {None}
  /\ victim \in Photos \cup {None}
  /\ kills \in 0..MaxKills
  /\ clears \in 0..MaxClears

Init ==
  /\ rows = {} /\ files = {}
  /\ pc = "idle" /\ cur = None /\ victim = None
  /\ kills = 0 /\ clears = 0

Download(p) ==
  /\ pc = "idle" /\ p \notin rows
  /\ files' = files \cup {p}
  /\ pc' = "downloaded" /\ cur' = p
  /\ UNCHANGED <<rows, victim, kills, clears>>

Select ==
  /\ pc = "downloaded"
  /\ IF Cardinality(rows) + 1 > Cap /\ rows \ {cur} # {}
     THEN \E v \in rows \ {cur} : victim' = v /\ pc' = "selected"
     ELSE victim' = None /\ pc' = "rowGone"
  /\ UNCHANGED <<rows, files, cur, kills, clears>>

EvictFirst ==
  /\ pc = "selected"
  /\ IF Fixed THEN rows' = rows \ {victim} /\ UNCHANGED files
              ELSE files' = files \ {victim} /\ UNCHANGED rows
  /\ pc' = "fileGone"
  /\ UNCHANGED <<cur, victim, kills, clears>>

EvictSecond ==
  /\ pc = "fileGone"
  /\ IF Fixed THEN files' = files \ {victim} /\ UNCHANGED rows
              ELSE rows' = rows \ {victim} /\ UNCHANGED files
  /\ pc' = "rowGone"
  /\ UNCHANGED <<cur, victim, kills, clears>>

Record ==
  /\ pc = "rowGone"
  /\ rows' = rows \cup {cur}
  /\ pc' = "idle" /\ cur' = None /\ victim' = None
  /\ UNCHANGED <<files, kills, clears>>

\* The OS kills the app; on the next start the fixed build sweeps the
\* directory for files without a row.
KillAndRestart ==
  /\ kills < MaxKills /\ pc # "idle"
  /\ pc' = "idle" /\ cur' = None /\ victim' = None
  /\ kills' = kills + 1
  /\ files' = IF Fixed THEN files \cap rows ELSE files
  /\ UNCHANGED <<rows, clears>>

Clear ==
  /\ clears < MaxClears /\ pc = "idle"
  /\ rows' = {}
  /\ files' = IF Fixed THEN files \ rows ELSE files
  /\ clears' = clears + 1
  /\ UNCHANGED <<pc, cur, victim, kills>>

Next ==
  \/ \E p \in Photos : Download(p)
  \/ Select \/ EvictFirst \/ EvictSecond \/ Record \/ KillAndRestart \/ Clear

Spec == Init /\ [][Next]_vars

\* A row the grid reads always names a file that exists (useThumbSource
\* takes the row's path as the tile's source and never falls back).
NoDanglingRow == rows \subseteq files

\* The same, between prefetches: what survives a kill.
NoDanglingRowAtRest == pc = "idle" => rows \subseteq files

\* The cache directory stays within the cap (plus the one being fetched).
DiskWithinCap == Cardinality(files) <= Cap + 1
===============================================================================
