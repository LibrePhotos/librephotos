---------------------------- MODULE StartFailure ----------------------------
(* What the open start-up page and the next click see when a start of the    *)
(* standalone app fails, dies or is quit.                                    *)
(* librephotos/standalone.py run_app, end_failed_start, Startup.fail,        *)
(* failure_was_read, open, start_again_if_asked; startup_page.py's script.   *)
(* p: the first start. "work": database, services, server. "stopping": its   *)
(* services stop (up to WORKERS_STOP_SECONDS) after a failure. "ended": it   *)
(* waits for a visible page to read the failure (FAILURE_READ_SECONDS).      *)
(* "box": a message box, which the user may never close. "quit": Quit was    *)
(* chosen and the services stop. "gone": no process.                         *)
(* page: the tab the browser opened; hidden = it is in the background and    *)
(* does not count as read.                                                   *)
(* next: another click on the icon. On macOS the system hands it to the app  *)
(* that still runs (reopen); elsewhere it is a second process that waits for *)
(* the data folder's lock.                                                   *)
(* All TRUE is the code since 1.8.0. Before: a late failure was never        *)
(* on the page, the box held the lock, the page waited for ever for an       *)
(* answer, and the Mac app had no reopen handler.                            *)
EXTENDS Naturals
CONSTANTS Mac, KeepsPageOnFailure, LetsGoBeforeBox, PageNotices, HandlesReopen, Patience
VARIABLES p, served, lock, page, hidden, misses, read, next
vars == <<p, served, lock, page, hidden, misses, read, next>>

TypeOK == /\ p \in {"work", "up", "stopping", "ended", "box", "quit", "gone"}
          /\ served \in {"waiting", "failed", "app", "nothing"}
          /\ lock \in BOOLEAN /\ hidden \in BOOLEAN /\ read \in BOOLEAN
          /\ page \in {"waiting", "failed", "gone", "app"}
          /\ misses \in 0..Patience
          /\ next \in {"none", "waiting", "shown", "started"}
Init == /\ p = "work" /\ served = "waiting" /\ lock = TRUE /\ page = "waiting"
        /\ hidden \in BOOLEAN /\ misses = 0 /\ read = FALSE /\ next = "none"

Succeed == /\ p = "work" /\ p' = "up" /\ served' = "app"
           /\ UNCHANGED <<lock, page, hidden, misses, read, next>>
Fail == /\ p = "work" /\ p' = "stopping"
        /\ served' = IF KeepsPageOnFailure THEN "failed" ELSE "nothing"
        /\ UNCHANGED <<lock, page, hidden, misses, read, next>>
Stopped == /\ p = "stopping" /\ p' = "ended"
           /\ UNCHANGED <<served, lock, page, hidden, misses, read, next>>
Read == /\ p = "ended" /\ read /\ p' = "gone" /\ served' = "nothing" /\ lock' = FALSE
        /\ UNCHANGED <<page, hidden, misses, read, next>>
NotRead == /\ p = "ended" /\ ~read /\ p' = "box" /\ served' = "nothing"
           /\ lock' = ~LetsGoBeforeBox
           /\ UNCHANGED <<page, hidden, misses, read, next>>
CloseBox == /\ p = "box" /\ p' = "gone" /\ lock' = FALSE
            /\ UNCHANGED <<served, page, hidden, misses, read, next>>
Quit == /\ p \in {"work", "up"} /\ p' = "quit" /\ served' = "nothing"
        /\ UNCHANGED <<lock, page, hidden, misses, read, next>>
Quitted == /\ p = "quit" /\ p' = "gone" /\ lock' = FALSE
           /\ UNCHANGED <<served, page, hidden, misses, read, next>>
Crash == /\ p # "gone" /\ p' = "gone" /\ served' = "nothing" /\ lock' = FALSE
         /\ UNCHANGED <<page, hidden, misses, read, next>>

Poll == /\ page # "app" /\ next # "started"
        /\ IF served = "nothing"
           THEN /\ misses' = IF misses < Patience THEN misses + 1 ELSE misses
                /\ page' = IF PageNotices /\ page = "waiting" /\ misses' = Patience
                           THEN "gone" ELSE page
                /\ UNCHANGED read
           ELSE /\ misses' = 0 /\ page' = served
                /\ read' = (read \/ (served = "failed" /\ ~hidden))
        /\ UNCHANGED <<p, served, lock, hidden, next>>

Click == /\ next = "none" /\ next' = "waiting"
         /\ UNCHANGED <<p, served, lock, page, hidden, misses, read>>
HandedOver == Mac /\ p # "gone"
Answered == /\ next = "waiting"
            /\ p \in {"work", "up"} /\ (HandedOver => HandlesReopen)
            /\ next' = "shown" /\ UNCHANGED <<p, served, lock, page, hidden, misses, read>>
StartsAgain == /\ next = "waiting" /\ ~lock
               /\ ~Mac \/ HandlesReopen \/ p = "gone"
               /\ next' = "started" /\ UNCHANGED <<p, served, lock, page, hidden, misses, read>>
Lost == /\ next = "waiting" /\ HandedOver /\ ~HandlesReopen /\ next' = "none"
        /\ UNCHANGED <<p, served, lock, page, hidden, misses, read>>

Next == Succeed \/ Fail \/ Stopped \/ Read \/ NotRead \/ CloseBox \/ Quit \/ Quitted
        \/ Crash \/ Poll \/ Click \/ Answered \/ StartsAgain \/ Lost
Spec == Init /\ [][Next]_vars
        /\ WF_vars(Succeed \/ Fail) /\ WF_vars(Stopped) /\ WF_vars(Read \/ NotRead)
        /\ WF_vars(Quitted) /\ WF_vars(Poll) /\ WF_vars(Answered \/ StartsAgain \/ Lost)

PageEnds == <>(page # "waiting" \/ next = "started")
ClickEnds == (next = "waiting") ~> (next \in {"shown", "started"})
OneAtATime == next = "started" => ~lock
NoFalseAlarm == page = "gone" => p # "up"
=============================================================================
