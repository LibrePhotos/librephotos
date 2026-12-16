----------------------- MODULE AppWindowMacPasswords ------------------------
(* The key in a password field of the Mac app's window.                       *)
(* librephotos/macos_window.py CocoaScreen.passwords_wanted, open_passwords.  *)
(* due: passwords_due. timers: callLater runs still to come. front: the       *)
(* window is there, LibrePhotos is the active app, the window is key and the  *)
(* web view has the keyboard. ours: the window shows a LibrePhotos page.      *)
(* list: the Mac's Passwords list is open. stray: it was asked for while the  *)
(* window was not in front or showed another page. presses, opens: counters.  *)
(* Guard: a press while one waits does nothing. Recheck: open_passwords looks *)
(* at front and ours again before it asks.                                    *)
EXTENDS Naturals
CONSTANTS MaxPresses, Guard, Recheck
VARIABLES due, timers, front, ours, list, stray, presses, opens
vars == <<due, timers, front, ours, list, stray, presses, opens>>

TypeOK == /\ due \in BOOLEAN /\ timers \in 0..MaxPresses
          /\ front \in BOOLEAN /\ ours \in BOOLEAN /\ list \in BOOLEAN
          /\ stray \in BOOLEAN /\ presses \in 0..MaxPresses
          /\ opens \in 0..MaxPresses
Init == /\ due = FALSE /\ timers = 0 /\ front = TRUE /\ ours = TRUE
        /\ list = FALSE /\ stray = FALSE /\ presses = 0 /\ opens = 0

(* A click on the key: the page posts its message, passwords_wanted runs.     *)
Press == /\ front /\ ours /\ ~list /\ presses < MaxPresses
         /\ presses' = presses + 1
         /\ IF Guard /\ due
            THEN UNCHANGED <<due, timers>>
            ELSE due' = TRUE /\ timers' = timers + 1
         /\ UNCHANGED <<front, ours, list, stray, opens>>
(* callLater's task: open_passwords. The list takes the front.                *)
Fire == /\ timers > 0
        /\ timers' = timers - 1 /\ due' = FALSE
        /\ IF ~Recheck \/ (front /\ ours)
           THEN /\ list' = TRUE /\ front' = FALSE /\ opens' = opens + 1
                /\ stray' = (stray \/ ~front \/ ~ours)
           ELSE UNCHANGED <<list, front, opens, stray>>
        /\ UNCHANGED <<ours, presses>>
(* A login was picked, or the list was closed.                                *)
ListCloses == /\ list /\ list' = FALSE /\ front' = TRUE
              /\ UNCHANGED <<due, timers, ours, stray, presses, opens>>
(* Cmd+Tab, Cmd+W, Quit or a dialog takes the front, and gives it back.       *)
Leave == /\ front /\ front' = FALSE
         /\ UNCHANGED <<due, timers, ours, list, stray, presses, opens>>
Return == /\ ~front /\ ~list /\ front' = TRUE
          /\ UNCHANGED <<due, timers, ours, list, stray, presses, opens>>
(* The window goes to a page of another origin, or back.                      *)
Navigate == /\ ours' = ~ours
            /\ UNCHANGED <<due, timers, front, list, stray, presses, opens>>

Next == Press \/ Fire \/ ListCloses \/ Leave \/ Return \/ Navigate
Spec == Init /\ [][Next]_vars /\ WF_vars(Fire)

(* The list is asked for only over a LibrePhotos page that is in front.       *)
NeverStray == ~stray
(* A double click asks once.                                                  *)
OneAtATime == timers <= 1
(* Every press is answered, so the key works again.                           *)
KeyWorksAgain == due ~> ~due
=============================================================================
