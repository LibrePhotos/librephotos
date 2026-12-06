-------------------------- MODULE LibraryWatchGone --------------------------
(* Deleted photos are marked missing by themselves, and only they: one photo *)
(* at place A of a library folder on a drive. The check is the one of        *)
(* LibraryWatch, which says how it is started. Backend:                      *)
(* apps/backend/api/directory_watcher/.                                      *)
(*  Move, Delete : somebody moves the file to place B of the library, or     *)
(*              deletes it, here or on another computer. A move by copying   *)
(*              writes the file at B for a while.                            *)
(*  Settle    : the copy is written.                                         *)
(*  Stream, StreamEnds : another file at A is written, for example a         *)
(*              recording, and is written to the end. EndlessSpec leaves out *)
(*              that a write ends.                                           *)
(*  Leave, Swap, Return : the drive is unplugged, another drive gets its     *)
(*              letter or name, it is back. Return is followed by a look.    *)
(*  Begin     : check_library reads the library folder only when it is there *)
(*              and on its own drive (_readable_roots).                      *)
(*  List(p)   : LibrarySurvey lists one folder after the other. A folder on *)
(*              an unplugged drive cannot be listed (survey.skipped), one    *)
(*              on another drive may look empty. A file still being written  *)
(*              is unsettled (_unsettled).                                   *)
(*  Compare   : a new file is scanned first (_start_scan), and the check     *)
(*              runs again after it. A recorded file that is not in its      *)
(*              folder is asked for (gone_files), unless a folder could not  *)
(*              be listed, or its library folder is no longer there on its   *)
(*              own drive (_on_roots_still_there). While a file is           *)
(*              unsettled and one is gone, the whole library is checked      *)
(*              again as one check per user, and nothing is asked for        *)
(*              (_wait_for_writes), up to MaxWaits times in a row; then what *)
(*              is gone is asked for.                                        *)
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
(*  "split"     waits for an unsettled file in its own folder only, and      *)
(*              checks the folder of what is gone again by itself            *)
(*  "unbounded" waits for as long as a file is written                       *)
(* Left out: the own drive coming back while another one that has the same  *)
(* folders is listed (Return is not taken in the middle of a listing then:   *)
(* that is two swaps of drives within one listing); a drive that leaves and  *)
(* is back between Stat and Ask (those are milliseconds apart, plugging in   *)
(* takes seconds), the limit for the share                                   *)
(* of a library (ScanMissing), and a scan that starts between Ask and Mark,  *)
(* or comes and goes during the check: mark_missing looks for one under the  *)
(* lock of the user.                                                         *)
EXTENDS Naturals
CONSTANTS Design, MaxLeaves, MaxWaits
Places == {"A", "B"}
VARIABLES file, drive, leaves, noted, step, listed, seen, lost, known,
          missing, raced, unlisted, writing, busy, stream, streamed, waited,
          outlasted
vars == <<file, drive, leaves, noted, step, listed, seen, lost, known,
          missing, raced, unlisted, writing, busy, stream, streamed, waited,
          outlasted>>
world == <<file, drive, leaves, writing, stream>>
waits == <<waited, outlasted>>

TypeOK ==
  /\ file \in Places \cup {"gone"} /\ drive \in {"own", "none", "other"}
  /\ leaves \in 0..MaxLeaves /\ noted \in BOOLEAN
  /\ step \in {"none", "list", "scan", "stat", "ask", "mark"}
  /\ listed \subseteq Places /\ seen \subseteq Places /\ lost \in BOOLEAN
  /\ known \in Places /\ missing \in BOOLEAN /\ raced \in BOOLEAN
  /\ unlisted \in BOOLEAN /\ writing \in BOOLEAN /\ busy \in BOOLEAN
  /\ stream \in BOOLEAN /\ streamed \in BOOLEAN
  /\ waited \in 0..MaxWaits /\ outlasted \in BOOLEAN

Init == /\ file = "A" /\ drive = "own" /\ leaves = 0 /\ noted = FALSE
        /\ step = "none" /\ listed = {} /\ seen = {} /\ lost = FALSE
        /\ known = "A" /\ missing = FALSE /\ raced = FALSE
        /\ unlisted = FALSE /\ writing = FALSE /\ busy = FALSE
        /\ stream = FALSE /\ streamed = FALSE /\ waited = 0
        /\ outlasted = FALSE

Change(to, slow) ==
  /\ file = "A" /\ file' = to /\ noted' = TRUE /\ writing' = slow
  /\ raced' = (raced \/ step = "list")
  /\ UNCHANGED <<drive, leaves, step, listed, seen, lost, known, missing,
                 unlisted, busy, stream, streamed, waits>>
Move == \E slow \in BOOLEAN : Change("B", slow)
Delete == Change("gone", FALSE)
Settle == /\ writing /\ writing' = FALSE
          /\ UNCHANGED <<file, drive, leaves, noted, step, listed, seen, lost,
                         known, missing, raced, unlisted, busy, stream,
                         streamed, waits>>
Stream == /\ ~stream /\ stream' = TRUE /\ noted' = TRUE
          /\ UNCHANGED <<file, drive, leaves, step, listed, seen, lost, known,
                         missing, raced, unlisted, writing, busy, streamed,
                         waits>>
StreamEnds == /\ stream /\ stream' = FALSE
              /\ UNCHANGED <<file, drive, leaves, noted, step, listed, seen,
                             lost, known, missing, raced, unlisted, writing,
                             busy, streamed, waits>>
Leave == /\ drive = "own" /\ leaves < MaxLeaves /\ leaves' = leaves + 1
         /\ drive' = "none"
         /\ UNCHANGED <<file, noted, step, listed, seen, lost, known, missing,
                        raced, unlisted, writing, busy, stream, streamed,
                        waits>>
Swap == /\ drive = "none" /\ drive' = "other"
        /\ UNCHANGED <<file, leaves, noted, step, listed, seen, lost, known,
                       missing, raced, unlisted, writing, busy, stream,
                       streamed, waits>>
Return == /\ drive # "own" /\ step # "ask" /\ ~(step = "list" /\ drive = "other")
          /\ drive' = "own" /\ noted' = TRUE
          /\ UNCHANGED <<file, leaves, step, listed, seen, lost, known,
                         missing, raced, unlisted, writing, busy, stream,
                         streamed, waits>>

There(p) == drive = "own" /\ file = p
Begin == /\ step = "none" /\ noted /\ noted' = FALSE
         /\ step' = IF drive = "own" THEN "list" ELSE "none"
         /\ listed' = {} /\ seen' = {} /\ lost' = FALSE /\ unlisted' = FALSE
         /\ busy' = FALSE /\ streamed' = FALSE
         /\ UNCHANGED <<world, known, missing, raced, waits>>
List(p) == /\ step = "list" /\ p \notin listed /\ listed' = listed \cup {p}
           /\ seen' = IF There(p) THEN seen \cup {p} ELSE seen
           /\ unlisted' = (unlisted \/ drive = "none")
           /\ busy' = (busy \/ (There(p) /\ writing))
           /\ streamed' = (streamed \/ (p = "A" /\ drive = "own" /\ stream))
           /\ UNCHANGED <<world, noted, step, lost, known, missing, raced,
                          waits>>
Compare ==
  /\ step = "list" /\ listed = Places
  /\ LET fresh == seen \ {known} # {} \/ (missing /\ seen # {})
         new == fresh /\ ~busy
         unsettled == (fresh /\ busy) \/ streamed
         away == /\ known \notin seen /\ ~missing /\ Design # "blind"
                 /\ (~unlisted \/ Design = "listless")
                 /\ (drive = "own" \/ Design \in {"unsure", "trusting"})
         holds == unsettled /\ away /\ ~new /\ Design # "split"
         wait == holds /\ (waited < MaxWaits \/ Design = "unbounded")
     IN /\ step' = IF wait THEN "none"
                   ELSE IF away /\ (~new \/ Design = "hurried")
                   THEN "stat"
                   ELSE IF new THEN "scan" ELSE "none"
        /\ noted' = (noted \/ unsettled)
        /\ waited' = IF wait /\ waited < MaxWaits THEN waited + 1
                    ELSE IF wait THEN waited ELSE 0
        /\ outlasted' = (outlasted \/ (holds /\ ~wait /\ busy))
  /\ UNCHANGED <<world, listed, seen, lost, known, missing, raced,
                 unlisted, busy, streamed>>
Scan == /\ step = "scan" /\ step' = "none" /\ noted' = TRUE
        /\ IF drive = "own" /\ file \in Places
           THEN known' = file /\ missing' = FALSE
           ELSE UNCHANGED <<known, missing>>
        /\ UNCHANGED <<world, listed, seen, lost, raced, unlisted, busy,
                       streamed, waits>>
Stat == /\ step = "stat" /\ lost' = ~There(known)
        /\ step' = IF There(known) THEN "none"
                   ELSE IF Design = "trusting" THEN "mark"
                   ELSE "ask"
        /\ UNCHANGED <<world, noted, listed, seen, known, missing, raced,
                       unlisted, busy, streamed, waits>>
Ask == /\ step = "ask"
       /\ step' = IF drive # "own" THEN "none" ELSE "mark"
       /\ UNCHANGED <<world, noted, listed, seen, lost, known, missing, raced,
                      unlisted, busy, streamed, waits>>
Mark == /\ step = "mark" /\ missing' = lost
        /\ step' = IF Design = "hurried" /\ seen # {} THEN "scan" ELSE "none"
        /\ UNCHANGED <<world, noted, listed, seen, lost, known, raced,
                       unlisted, busy, streamed, waits>>

Next == \/ Move \/ Delete \/ Settle \/ Stream \/ StreamEnds \/ Leave \/ Swap \/ Return \/ Begin \/ Compare
        \/ Scan \/ Stat \/ Ask \/ Mark \/ \E p \in Places : List(p)
EndlessSpec ==
  /\ Init /\ [][Next]_vars /\ WF_vars(Return) /\ WF_vars(Begin)
  /\ WF_vars(Compare) /\ WF_vars(Scan) /\ WF_vars(Stat) /\ WF_vars(Ask)
  /\ WF_vars(Mark) /\ \A p \in Places : WF_vars(List(p))
Spec == EndlessSpec /\ WF_vars(Settle) /\ WF_vars(StreamEnds)

(* A photo whose file is where it was is never marked missing, whether its   *)
(* drive is there, away or replaced by another one.                          *)
NeverWhileThere == missing => file # known
(* A moved photo is not marked missing either, unless the move fell into the *)
(* listing of the two places, or its copy was still being written when the  *)
(* check stopped waiting; InTheEnd says that both pass.                      *)
NeverWhileMoved == missing /\ ~raced /\ ~outlasted => file = "gone"
(* A deleted photo is marked missing, also while a file is written forever.  *)
Marked == file = "gone" ~> missing
(* In the end the library is right.                                          *)
InTheEnd == <>[](/\ missing <=> file = "gone"
                 /\ file # "gone" => known = file)
=============================================================================
