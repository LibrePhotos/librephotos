---------------------------- MODULE LibraryWatch ----------------------------
(* New photos appear by themselves: one file of a library folder, the events *)
(* the system sends about it, the check they lead to and the scan it starts. *)
(* Everything is in apps/backend/api/directory_watcher/.                     *)
(*  Write     : somebody writes the file, also while LibrePhotos is closed   *)
(*              or the drive is in another computer. A watched folder sends  *)
(*              an event, or the system lost it and says so (Hints.lost).    *)
(*  Quiet     : the last write is long enough ago (QUIET_SECONDS).           *)
(*  Watch     : FolderWatch._follow_root starts the events of a folder that  *)
(*              is there, and only then plans a look at all of it.           *)
(*  Look      : _look_when_due notes the whole folder.                       *)
(*  HandOver  : _hand_over queues check_library for what is noted, when no   *)
(*              check waits and no scan runs.                                *)
(*  Survey    : check_library reads what is on the disk (LibrarySurvey).     *)
(*  Decide    : it compares that with the library and, in one transaction,   *)
(*              queues a scan of what differs and the check after it. What   *)
(*              is still being written is checked again. What a scan has     *)
(*              tried and what still differs is given up (LibraryLook).      *)
(*  ScanStart, ScanEnd : scan_photos(scan_files=...) reads the file, or does *)
(*              not find it, or cannot read it (Broken).                     *)
(*  OwnWrite  : LibrePhotos writes into the file itself after the scan and   *)
(*              notes that (record_own_write). It changes stamp, not v. One  *)
(*              that lands between Survey and Decide costs one scan for      *)
(*              nothing; MaxRaces bounds how often that happens.             *)
(*  Leave, Return : the drive is unplugged and plugged in; events end.       *)
(*  Kill      : Quit, a crash or a power cut: what was noted is gone, a task *)
(*              is handed out again (QueueLease).                            *)
(* Design "code" is the code, every other one breaks one step of it:         *)
(*  "lookFirst"  looks at the folder before its events start                 *)
(*  "lossy"      ignores that events were lost                               *)
(*  "hasty"      forgets a file that is still being written                  *)
(*  "unnoted"    does not note its own writes                                *)
(*  "stubborn"   never gives a file up                                       *)
(*  "absent"     gives up a file a scan did not find on an unplugged drive   *)
(*  "late"       as the code, but a check that overlaps the return of the    *)
(*               drive still stores what it gives up                         *)
(* Left out: the regular looks (once a day, every hour, every 6 hours), which *)
(* only repeat Look, other drives (ScanOtherDrive) and deleted files.        *)
EXTENDS Naturals
CONSTANTS Design, MaxWrites, MaxLeaves, MaxKills, MaxRaces
None == 99
Versions == 0..MaxWrites
VARIABLES v, stamp, quiet, broken, here, leaves, kills,
          watch, due, noted,
          check, saw, sawQuiet, sawGone, overlapped,
          scan, got, lib, libStamp, trying, stale, givenUp, owes, races
disk == <<v, stamp, quiet, broken, here, leaves, kills>>
watcher == <<watch, due, noted>>
task == <<check, saw, sawQuiet, sawGone, overlapped>>
work == <<scan, got, lib, libStamp, trying, stale, givenUp, owes, races>>
vars == <<disk, watcher, task, work>>

Seen == (Versions \X {0, 1}) \cup {<<None, None>>}
TypeOK ==
  /\ v \in Versions /\ stamp \in {0, 1} /\ quiet \in BOOLEAN
  /\ broken \in 1..(MaxWrites + 1) /\ here \in BOOLEAN
  /\ leaves \in 0..MaxLeaves /\ kills \in 0..MaxKills
  /\ watch \in BOOLEAN /\ due \in BOOLEAN /\ noted \in BOOLEAN
  /\ check \in {"none", "queued", "surveyed"} /\ saw \in Seen
  /\ sawQuiet \in BOOLEAN /\ overlapped \in BOOLEAN
  /\ scan \in {"none", "queued", "running"} /\ got \in Seen
  /\ lib \in Versions /\ libStamp \in {0, 1}
  /\ trying \in Versions \cup {None} /\ stale \in BOOLEAN
  /\ givenUp \subseteq Versions /\ owes \in BOOLEAN
  /\ sawGone \subseteq Versions /\ races \in 0..MaxRaces

Init ==
  /\ v = 0 /\ stamp = 0 /\ quiet = TRUE /\ broken \in 1..(MaxWrites + 1)
  /\ here = TRUE /\ leaves = 0 /\ kills = 0
  /\ watch = FALSE /\ due = (Design = "lookFirst") /\ noted = FALSE
  /\ check = "none" /\ saw = <<None, None>> /\ sawQuiet = TRUE
  /\ overlapped = FALSE
  /\ scan = "none" /\ got = <<None, None>> /\ lib = 0 /\ libStamp = 0
  /\ trying = None /\ stale = FALSE /\ givenUp = {} /\ owes = FALSE
  /\ sawGone = {} /\ races = 0

Write ==
  /\ v < MaxWrites /\ v' = v + 1 /\ quiet' = FALSE
  /\ \E lost \in BOOLEAN :
       noted' = (noted \/ (watch /\ (~lost \/ Design # "lossy")))
  /\ UNCHANGED <<stamp, broken, here, leaves, kills, watch, due, task, work>>
Quiet == /\ ~quiet /\ quiet' = TRUE
         /\ UNCHANGED <<v, stamp, broken, here, leaves, kills, watcher, task, work>>

Leave == /\ here /\ leaves < MaxLeaves
         /\ here' = FALSE /\ leaves' = leaves + 1 /\ watch' = FALSE
         /\ due' = (Design = "lookFirst")
         /\ UNCHANGED <<v, stamp, quiet, broken, kills, noted, task, work>>
Return == /\ ~here /\ here' = TRUE
          /\ UNCHANGED <<v, stamp, quiet, broken, leaves, kills, watcher, task, work>>
Kill == /\ kills < MaxKills /\ kills' = kills + 1
        /\ watch' = FALSE /\ due' = (Design = "lookFirst") /\ noted' = FALSE
        /\ check' = IF check = "none" THEN "none" ELSE "queued"
        /\ scan' = IF scan = "none" THEN "none" ELSE "queued"
        /\ UNCHANGED <<v, stamp, quiet, broken, here, leaves, saw, sawQuiet,
                       sawGone, overlapped, got, lib, libStamp, trying, stale,
                       givenUp, owes, races>>

Watch ==
  /\ here /\ ~watch /\ watch' = TRUE
  /\ due' = (Design # "lookFirst")
  /\ IF Design = "absent" THEN UNCHANGED <<givenUp, stale, overlapped>>
     ELSE givenUp' = {} /\ stale' = TRUE /\ overlapped' = TRUE
  /\ UNCHANGED <<disk, noted, check, saw, sawQuiet, sawGone, scan, got, lib,
                 libStamp, trying, owes, races>>
Look == /\ due /\ here /\ (watch \/ Design = "lookFirst")
        /\ noted' = TRUE /\ due' = FALSE
        /\ UNCHANGED <<disk, watch, task, work>>
HandOver == /\ noted /\ check = "none" /\ scan = "none"
            /\ noted' = FALSE /\ check' = "queued"
            /\ UNCHANGED <<disk, watch, due, saw, sawQuiet, sawGone, overlapped, work>>

Survey == /\ check = "queued" /\ scan = "none" /\ check' = "surveyed"
          /\ saw' = IF here THEN <<v, stamp>> ELSE <<None, None>>
          /\ sawQuiet' = quiet /\ overlapped' = FALSE
          /\ sawGone' = IF trying # None /\ ~stale /\ Design # "stubborn"
                        THEN givenUp \cup {trying} ELSE givenUp
          /\ UNCHANGED <<disk, watcher, work>>
Decide ==
  LET wanted == saw # <<None, None>> /\ saw # <<lib, libStamp>>
      gone == (sawGone \cap {saw[1]}) \ {lib}
      keeps == ~overlapped \/ Design = "late"
      starts == wanted /\ sawQuiet /\ saw[1] \notin gone
      again == wanted /\ ~sawQuiet /\ saw[1] \notin gone /\ Design # "hasty"
  IN /\ check = "surveyed"
     /\ scan' = IF starts THEN "queued" ELSE "none"
     /\ check' = IF starts \/ again THEN "queued" ELSE "none"
     /\ trying' = IF starts /\ keeps THEN saw[1] ELSE None
     /\ givenUp' = IF keeps THEN gone ELSE givenUp
     /\ saw' = <<None, None>> /\ sawGone' = {}
     /\ UNCHANGED <<disk, watcher, sawQuiet, overlapped, got, lib, libStamp,
                    stale, owes, races>>

ScanStart == /\ scan = "queued" /\ scan' = "running" /\ stale' = FALSE
             /\ got' = IF here THEN <<v, stamp>> ELSE <<None, None>>
             /\ UNCHANGED <<disk, watcher, task, lib, libStamp, trying, givenUp,
                            owes, races>>
ScanEnd == /\ scan = "running" /\ scan' = "none"
           /\ LET read == got # <<None, None>> /\ got[1] # broken
              IN /\ lib' = IF read THEN got[1] ELSE lib
                 /\ libStamp' = IF read THEN got[2] ELSE libStamp
                 /\ owes' = (owes \/ read)
           /\ got' = <<None, None>>
           /\ UNCHANGED <<disk, watcher, task, trying, stale, givenUp, races>>
OwnWrite ==
  /\ owes /\ here /\ scan = "none" /\ owes' = FALSE
  /\ check = "surveyed" => races < MaxRaces
  /\ races' = IF check = "surveyed" THEN races + 1 ELSE races
  /\ IF <<lib, libStamp>> = <<v, stamp>>
     THEN /\ stamp' = 1 - stamp
          /\ libStamp' = IF Design = "unnoted" THEN libStamp ELSE 1 - stamp
          /\ noted' = (noted \/ watch)
     ELSE UNCHANGED <<stamp, libStamp, noted>>
  /\ UNCHANGED <<v, quiet, broken, here, leaves, kills, watch, due, task, scan,
                 got, lib, trying, stale, givenUp>>

Next == \/ Write \/ Quiet \/ Leave \/ Return \/ Kill \/ Watch \/ Look
        \/ HandOver \/ Survey \/ Decide \/ ScanStart \/ ScanEnd \/ OwnWrite
Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Quiet) /\ WF_vars(Return) /\ WF_vars(Watch) /\ WF_vars(Look)
        /\ WF_vars(HandOver) /\ WF_vars(Survey) /\ WF_vars(Decide)
        /\ WF_vars(ScanStart) /\ WF_vars(ScanEnd) /\ WF_vars(OwnWrite)

(* Every change is in the library in the end, unless the file is broken.     *)
InTheEnd == <>[](v = broken \/ <<lib, libStamp>> = <<v, stamp>>)
(* It comes to rest: no own write and no broken file keeps it busy.          *)
AtRest == <>[](scan = "none" /\ check = "none")
(* A check and a scan never work at the same time.                           *)
OneAtATime == check = "surveyed" => scan = "none"
=============================================================================
