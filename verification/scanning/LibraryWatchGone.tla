-------------------------- MODULE LibraryWatchGone --------------------------
(* Deleted photos are marked missing by themselves, and only they: one photo *)
(* at place A of a library folder on a drive. The check is the one of        *)
(* LibraryWatch, which says how it is started. Backend:                      *)
(* apps/backend/api/directory_watcher/.                                      *)
(*  Move, Delete : somebody moves the file to place B of the library, or     *)
(*              deletes it, here or on another computer.                     *)
(*  Leave, Swap, Return : the drive is unplugged, another drive gets its     *)
(*              letter or name, it is back. Return is followed by a look.    *)
(*  Begin     : check_library reads the library folder only when it is there *)
(*              and on its own drive (_readable_roots).                      *)
(*  List(p)   : LibrarySurvey lists one folder after the other. A folder on *)
(*              an unplugged drive cannot be listed (survey.skipped), one    *)
(*              on another drive may look empty.                             *)
(*  Compare   : a new file is scanned first (_start_scan), and the check     *)
(*              runs again after it. A recorded file that is not in its      *)
(*              folder is asked for (gone_files), unless a folder could not  *)
(*              be listed, or its library folder is no longer there on its   *)
(*              own drive (_on_roots_still_there).                           *)
(*  Scan      : the scan finds the known photo at its new place.             *)
(*  Stat      : plan_removal asks for the file itself (on_disk).             *)
(*  Ask       : after that it asks whether the drive is the right one        *)
(*              (MountWatch.check, LibraryDrives.away), and gives up if not. *)
(*  Mark      : detach_removed.                                              *)
(* Design "code" is the code, every other one breaks one step of it:         *)
(*  "trusting"  marks what it did not find and never asks for the drive      *)
(*  "unsure"    does not ask after the listing whether the folder is still   *)
(*              there on its own drive                                       *)
(*  "hurried"   marks what is gone before it scans what is new               *)
(*  "blind"     a missing file is never looked for                           *)
(*  "listless"  asks for what is gone although a folder could not be listed  *)
(* Left out: the own drive coming back while another one that has the same  *)
(* folders is listed (Return is not taken in the middle of a listing then:   *)
(* that is two swaps of drives within one listing); a drive that leaves and  *)
(* is back between Stat and Ask (those are milliseconds apart, plugging in   *)
(* takes seconds), the limit for the share                                   *)
(* of a library (ScanMissing), and a scan that starts between Ask and Mark:  *)
(* mark_missing looks for one under the lock of the user.                    *)
EXTENDS Naturals
CONSTANTS Design, MaxLeaves
Places == {"A", "B"}
VARIABLES file, drive, leaves, noted, step, listed, seen, lost, known,
          missing, raced, unlisted
vars == <<file, drive, leaves, noted, step, listed, seen, lost, known,
          missing, raced, unlisted>>
world == <<file, drive, leaves>>

TypeOK ==
  /\ file \in Places \cup {"gone"} /\ drive \in {"own", "none", "other"}
  /\ leaves \in 0..MaxLeaves /\ noted \in BOOLEAN
  /\ step \in {"none", "list", "scan", "stat", "ask", "mark"}
  /\ listed \subseteq Places /\ seen \subseteq Places /\ lost \in BOOLEAN
  /\ known \in Places /\ missing \in BOOLEAN /\ raced \in BOOLEAN
  /\ unlisted \in BOOLEAN

Init == /\ file = "A" /\ drive = "own" /\ leaves = 0 /\ noted = FALSE
        /\ step = "none" /\ listed = {} /\ seen = {} /\ lost = FALSE
        /\ known = "A" /\ missing = FALSE /\ raced = FALSE
        /\ unlisted = FALSE

Change(to) ==
  /\ file = "A" /\ file' = to /\ noted' = TRUE
  /\ raced' = (raced \/ step = "list")
  /\ UNCHANGED <<drive, leaves, step, listed, seen, lost, known, missing,
                 unlisted>>
Move == Change("B")
Delete == Change("gone")
Leave == /\ drive = "own" /\ leaves < MaxLeaves /\ leaves' = leaves + 1
         /\ drive' = "none"
         /\ UNCHANGED <<file, noted, step, listed, seen, lost, known, missing,
                        raced, unlisted>>
Swap == /\ drive = "none" /\ drive' = "other"
        /\ UNCHANGED <<file, leaves, noted, step, listed, seen, lost, known,
                       missing, raced, unlisted>>
Return == /\ drive # "own" /\ step # "ask" /\ ~(step = "list" /\ drive = "other")
          /\ drive' = "own" /\ noted' = TRUE
          /\ UNCHANGED <<file, leaves, step, listed, seen, lost, known,
                         missing, raced, unlisted>>

There(p) == drive = "own" /\ file = p
Begin == /\ step = "none" /\ noted /\ noted' = FALSE
         /\ step' = IF drive = "own" THEN "list" ELSE "none"
         /\ listed' = {} /\ seen' = {} /\ lost' = FALSE /\ unlisted' = FALSE
         /\ UNCHANGED <<world, known, missing, raced>>
List(p) == /\ step = "list" /\ p \notin listed /\ listed' = listed \cup {p}
           /\ seen' = IF There(p) THEN seen \cup {p} ELSE seen
           /\ unlisted' = (unlisted \/ drive = "none")
           /\ UNCHANGED <<world, noted, step, lost, known, missing, raced>>
Compare ==
  /\ step = "list" /\ listed = Places
  /\ LET new == seen \ {known} # {} \/ (missing /\ seen # {})
         away == /\ known \notin seen /\ ~missing /\ Design # "blind"
                 /\ (~unlisted \/ Design = "listless")
                 /\ (drive = "own" \/ Design \in {"unsure", "trusting"})
     IN step' = IF away /\ (~new \/ Design = "hurried")
                THEN "stat"
                ELSE IF new THEN "scan" ELSE "none"
  /\ UNCHANGED <<world, noted, listed, seen, lost, known, missing, raced,
                 unlisted>>
Scan == /\ step = "scan" /\ step' = "none" /\ noted' = TRUE
        /\ IF drive = "own" /\ file \in Places
           THEN known' = file /\ missing' = FALSE
           ELSE UNCHANGED <<known, missing>>
        /\ UNCHANGED <<world, listed, seen, lost, raced, unlisted>>
Stat == /\ step = "stat" /\ lost' = ~There(known)
        /\ step' = IF There(known) THEN "none"
                   ELSE IF Design = "trusting" THEN "mark"
                   ELSE "ask"
        /\ UNCHANGED <<world, noted, listed, seen, known, missing, raced,
                       unlisted>>
Ask == /\ step = "ask"
       /\ step' = IF drive # "own" THEN "none" ELSE "mark"
       /\ UNCHANGED <<world, noted, listed, seen, lost, known, missing, raced,
                      unlisted>>
Mark == /\ step = "mark" /\ missing' = lost
        /\ step' = IF Design = "hurried" /\ seen # {} THEN "scan" ELSE "none"
        /\ UNCHANGED <<world, noted, listed, seen, lost, known, raced,
                       unlisted>>

Next == \/ Move \/ Delete \/ Leave \/ Swap \/ Return \/ Begin \/ Compare
        \/ Scan \/ Stat \/ Ask \/ Mark \/ \E p \in Places : List(p)
Spec == /\ Init /\ [][Next]_vars /\ WF_vars(Return) /\ WF_vars(Begin)
        /\ WF_vars(Compare) /\ WF_vars(Scan) /\ WF_vars(Stat) /\ WF_vars(Ask)
        /\ WF_vars(Mark) /\ \A p \in Places : WF_vars(List(p))

(* A photo whose file is where it was is never marked missing, whether its   *)
(* drive is there, away or replaced by another one.                          *)
NeverWhileThere == missing => file # known
(* A moved photo is not marked missing either, unless the move fell into the *)
(* listing of the two places; InTheEnd says that this passes.                *)
NeverWhileMoved == missing /\ ~raced => file = "gone"
(* In the end the library is right.                                          *)
InTheEnd == <>[](/\ missing <=> file = "gone"
                 /\ file # "gone" => known = file)
=============================================================================
