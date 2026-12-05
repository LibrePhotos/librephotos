---------------------------- MODULE LibraryWatch ----------------------------
(* New photos appear by themselves: one file of a library folder, the events *)
(* the system sends about it, the checks they lead to and the scan they      *)
(* start. Everything is in apps/backend/api/directory_watcher/.              *)
(*  Write     : somebody writes the file, also while LibrePhotos is closed   *)
(*              or the drive is in another computer. A watched folder sends  *)
(*              an event, or the system lost it and says so (Hints.lost).    *)
(*  Quiet     : the last write is long enough ago (QUIET_SECONDS).           *)
(*  Watch     : FolderWatch._follow_root starts the events of a folder that  *)
(*              is there, and only then plans a look at all of it.           *)
(*  Look      : _look_when_due notes the whole folder.                       *)
(*  HandOver  : _hand_over queues a "main" check_library for what is noted,  *)
(*              when no main check waits and no scan runs.                   *)
(*  Survey(k) : check k reads what is on the disk (LibrarySurvey). "main" is *)
(*              a check of what was handed over and the check after a scan,  *)
(*              "again" the check of a folder whose file was still being     *)
(*              written (unsettled_key). Both may run at the same time.      *)
(*  Decide(k) : it compares that with the library and, in one transaction,   *)
(*              queues a scan of what differs and the main check after it.   *)
(*              While a scan is queued the queue refuses a second one        *)
(*              (JobAlreadyRunning) and the check is queued again. What is   *)
(*              still being written is checked again by "again", when no     *)
(*              scan starts. What a scan has tried and what still differs is *)
(*              given up (LibraryLook). A check without a scan forgets what  *)
(*              the scan it saw tried, once that scan has ended.             *)
(*  ScanStart, ScanEnd : scan_photos(scan_files=...) reads the file, or does *)
(*              not find it, or cannot read it (Broken).                     *)
(*  OwnWrite  : LibrePhotos writes into the file itself after the scan and   *)
(*              notes that (record_own_write). It changes stamp, not v. One  *)
(*              that lands between Survey and Decide costs one scan for      *)
(*              nothing; MaxRaces bounds how often that happens.             *)
(*  Leave, Return : the drive is unplugged and plugged in; events end.       *)
(*  Kill      : Quit, a crash or a power cut: what was noted is gone, a task *)
(*              is handed out again (QueueLease).                            *)
(* Hog: another folder of the library may hold a file that is never done,    *)
(* such as a recording that runs for hours: its "again" check is always      *)
(* queued.                                                                   *)
(* Design "code" is the code, every other one breaks one step of it:         *)
(*  "lookFirst"  looks at the folder before its events start                 *)
(*  "lossy"      ignores that events were lost                               *)
(*  "hasty"      forgets a file that is still being written                  *)
(*  "unnoted"    does not note its own writes                                *)
(*  "stubborn"   never gives a file up                                       *)
(*  "absent"     gives up a file a scan did not find on an unplugged drive   *)
(*  "late"       as the code, but a check that overlaps the return of the    *)
(*               drive still stores what it gives up                         *)
(*  "blocking"   counts the "again" checks as waiting checks, so a hand-over *)
(*               waits for them                                              *)
(*  "counted"    asks for no check of a folder while one of it is at work    *)
(* A check that is queued while one of its kind is at work is behind it;    *)
(* waiting_dedupe_keys sees only the queued ones.                            *)
(* Left out: the regular looks (once a day, every hour, every 6 hours), which *)
(* only repeat Look; the daily retry of given-up files, which only empties   *)
(* givenUp like a Return; other drives (ScanOtherDrive); deleted files. Two  *)
(* queued main checks are one: they would compare the same.                  *)
EXTENDS Naturals
CONSTANTS Design, MaxWrites, MaxLeaves, MaxKills, MaxRaces, Hog
None == 99
Versions == 0..MaxWrites
Kinds == {"main", "again"}
VARIABLES v, stamp, quiet, broken, here, leaves, kills,
          watch, due, noted,
          check, saw, sawQuiet, sawGone, overlapped, behind,
          scan, got, lib, libStamp, trying, stale, givenUp, owes, races
disk == <<v, stamp, quiet, broken, here, leaves, kills>>
watcher == <<watch, due, noted>>
task == <<check, saw, sawQuiet, sawGone, overlapped, behind>>
work == <<scan, got, lib, libStamp, trying, stale, givenUp, owes, races>>
vars == <<disk, watcher, task, work>>

Seen == (Versions \X {0, 1}) \cup {<<None, None>>}
TypeOK ==
  /\ v \in Versions /\ stamp \in {0, 1} /\ quiet \in BOOLEAN
  /\ broken \in 1..(MaxWrites + 1) /\ here \in BOOLEAN
  /\ leaves \in 0..MaxLeaves /\ kills \in 0..MaxKills
  /\ watch \in BOOLEAN /\ due \in BOOLEAN /\ noted \in BOOLEAN
  /\ check \in [Kinds -> {"none", "queued", "surveyed"}]
  /\ saw \in [Kinds -> Seen] /\ sawQuiet \in [Kinds -> BOOLEAN]
  /\ sawGone \in [Kinds -> SUBSET Versions]
  /\ overlapped \in [Kinds -> BOOLEAN] /\ behind \in [Kinds -> BOOLEAN]
  /\ scan \in {"none", "queued", "running"} /\ got \in Seen
  /\ lib \in Versions /\ libStamp \in {0, 1}
  /\ trying \in Versions \cup {None} /\ stale \in BOOLEAN
  /\ givenUp \subseteq Versions /\ owes \in BOOLEAN /\ races \in 0..MaxRaces

Init ==
  /\ v = 0 /\ stamp = 0 /\ quiet = TRUE /\ broken \in 1..(MaxWrites + 1)
  /\ here = TRUE /\ leaves = 0 /\ kills = 0
  /\ watch = FALSE /\ due = (Design = "lookFirst") /\ noted = FALSE
  /\ check = [k \in Kinds |-> "none"] /\ saw = [k \in Kinds |-> <<None, None>>]
  /\ sawQuiet = [k \in Kinds |-> TRUE] /\ sawGone = [k \in Kinds |-> {}]
  /\ overlapped = [k \in Kinds |-> FALSE] /\ behind = [k \in Kinds |-> FALSE]
  /\ scan = "none" /\ got = <<None, None>> /\ lib = 0 /\ libStamp = 0
  /\ trying = None /\ stale = FALSE /\ givenUp = {} /\ owes = FALSE
  /\ races = 0

Write ==
  /\ v < MaxWrites /\ v' = v + 1 /\ quiet' = FALSE
  /\ \E lost \in BOOLEAN :
       noted' = (noted \/ (watch /\ (~lost \/ Design # "lossy")))
  /\ UNCHANGED <<stamp, broken, here, leaves, kills, watch, due, task,
                 work>>
Quiet == /\ ~quiet /\ quiet' = TRUE
         /\ UNCHANGED <<v, stamp, broken, here, leaves, kills, watcher,
                        task, work>>

Leave == /\ here /\ leaves < MaxLeaves
         /\ here' = FALSE /\ leaves' = leaves + 1 /\ watch' = FALSE
         /\ due' = (Design = "lookFirst")
         /\ UNCHANGED <<v, stamp, quiet, broken, kills, noted, task, work>>
Return == /\ ~here /\ here' = TRUE
          /\ UNCHANGED <<v, stamp, quiet, broken, leaves, kills, watcher,
                         task, work>>
Kill == /\ kills < MaxKills /\ kills' = kills + 1
        /\ watch' = FALSE /\ due' = (Design = "lookFirst") /\ noted' = FALSE
        /\ check' = [k \in Kinds |-> IF check[k] = "none" THEN "none"
                                                         ELSE "queued"]
        /\ behind' = [k \in Kinds |-> FALSE]
        /\ scan' = IF scan = "none" THEN "none" ELSE "queued"
        /\ UNCHANGED <<v, stamp, quiet, broken, here, leaves, saw,
                       sawQuiet, sawGone, overlapped, got, lib, libStamp,
                       trying, stale, givenUp, owes, races>>

Watch ==
  /\ here /\ ~watch /\ watch' = TRUE
  /\ due' = (Design # "lookFirst")
  /\ IF Design = "absent" THEN UNCHANGED <<givenUp, stale, overlapped>>
     ELSE /\ givenUp' = {} /\ stale' = TRUE
          /\ overlapped' = [k \in Kinds |-> TRUE]
  /\ UNCHANGED <<disk, noted, check, saw, sawQuiet, sawGone, behind, scan,
                 got, lib, libStamp, trying, owes, races>>
Look == /\ due /\ here /\ (watch \/ Design = "lookFirst")
        /\ noted' = TRUE /\ due' = FALSE
        /\ UNCHANGED <<disk, watch, task, work>>
HandOver == /\ noted /\ check["main"] = "none" /\ scan = "none"
            /\ Design = "blocking" => check["again"] = "none" /\ ~Hog
            /\ noted' = FALSE /\ check' = [check EXCEPT !["main"] = "queued"]
            /\ UNCHANGED <<disk, watch, due, saw, sawQuiet, sawGone,
                           overlapped, behind, work>>

Survey(k) ==
  /\ check[k] = "queued" /\ scan = "none"
  /\ check' = [check EXCEPT ![k] = "surveyed"]
  /\ saw' = [saw EXCEPT ![k] = IF here THEN <<v, stamp>> ELSE <<None, None>>]
  /\ sawQuiet' = [sawQuiet EXCEPT ![k] = quiet]
  /\ overlapped' = [overlapped EXCEPT ![k] = FALSE]
  /\ sawGone' = [sawGone EXCEPT ![k] =
                   IF trying # None /\ ~stale /\ Design # "stubborn"
                   THEN givenUp \cup {trying} ELSE givenUp]
  /\ UNCHANGED <<disk, watcher, behind, work>>

Other(k) == IF k = "main" THEN "again" ELSE "main"

Decide(k) ==
  LET s == saw[k]
      wanted == s # <<None, None>> /\ s # <<lib, libStamp>>
      gone == (sawGone[k] \cap {s[1]}) \ {lib}
      keeps == ~overlapped[k] \/ Design = "late"
      wants == wanted /\ sawQuiet[k] /\ s[1] \notin gone
      busy == wants /\ scan # "none"
      starts == wants /\ scan = "none"
      again == wanted /\ ~sawQuiet[k] /\ s[1] \notin gone /\ Design # "hasty"
      o == Other(k)
      follows == IF k = "main" THEN starts \/ busy ELSE busy \/ again
      asks == IF k = "main" THEN again ELSE starts
  IN /\ check[k] = "surveyed"
     /\ check' = [check EXCEPT
                    ![k] = IF follows \/ behind[k] THEN "queued" ELSE "none",
                    ![o] = IF asks /\ check[o] = "none" THEN "queued"
                           ELSE check[o]]
     /\ behind' = [behind EXCEPT
                     ![k] = FALSE,
                     ![o] = \/ behind[o]
                            \/ asks /\ check[o] = "surveyed" /\ Design # "counted"]
     /\ scan' = IF starts THEN "queued" ELSE scan
     /\ trying' = CASE busy -> trying
                    [] starts /\ keeps -> s[1]
                    [] keeps /\ scan = "none" /\ trying \in sawGone[k] -> None
                    [] keeps -> trying
                    [] OTHER -> None
     /\ givenUp' = IF keeps /\ ~busy THEN gone ELSE givenUp
     /\ saw' = [saw EXCEPT ![k] = <<None, None>>]
     /\ sawGone' = [sawGone EXCEPT ![k] = {}]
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
Surveyed == \E k \in Kinds : check[k] = "surveyed"
OwnWrite ==
  /\ owes /\ here /\ scan = "none" /\ owes' = FALSE
  /\ Surveyed => races < MaxRaces
  /\ races' = IF Surveyed THEN races + 1 ELSE races
  /\ IF <<lib, libStamp>> = <<v, stamp>>
     THEN /\ stamp' = 1 - stamp
          /\ libStamp' = IF Design = "unnoted" THEN libStamp ELSE 1 - stamp
          /\ noted' = (noted \/ watch)
     ELSE UNCHANGED <<stamp, libStamp, noted>>
  /\ UNCHANGED <<v, quiet, broken, here, leaves, kills, watch, due, task,
                 scan, got, lib, trying, stale, givenUp>>

Next == \/ Write \/ Quiet \/ Leave \/ Return \/ Kill \/ Watch \/ Look
        \/ HandOver \/ ScanStart \/ ScanEnd \/ OwnWrite
        \/ \E k \in Kinds : Survey(k) \/ Decide(k)
Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Quiet) /\ WF_vars(Return) /\ WF_vars(Watch) /\ WF_vars(Look)
        /\ WF_vars(HandOver)
        /\ \A k \in Kinds : WF_vars(Survey(k)) /\ WF_vars(Decide(k))
        /\ WF_vars(ScanStart) /\ WF_vars(ScanEnd) /\ WF_vars(OwnWrite)

(* Every change is in the library in the end, unless the file is broken.     *)
InTheEnd == <>[](v = broken \/ <<lib, libStamp>> = <<v, stamp>>)
(* It comes to rest: no own write and no broken file keeps it busy. The      *)
(* checks of a file that is never done are not part of it: they repeat       *)
(* every minute and only list its folder.                                    *)
AtRest == <>[](scan = "none" /\ \A k \in Kinds : check[k] = "none")
(* A scan is always followed by a main check: it finds what the scan could   *)
(* not read and what changed meanwhile.                                      *)
CheckAfterScan == scan # "none" => check["main"] # "none"
=============================================================================
