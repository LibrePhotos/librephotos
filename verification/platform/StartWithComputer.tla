------------------------- MODULE StartWithComputer -------------------------
(* The question asked once: open LibrePhotos by itself when the computer     *)
(* starts?                                                                   *)
(* api/runtime/start_with_computer.py should_ask, answer;                    *)
(* api/views/desktop_app.py StartWithComputerView;                           *)
(* components/desktopapp/DesktopAppExtras.tsx, StartWithComputerModal.tsx;   *)
(* librephotos/tray.py Tray._toggle_autostart.                               *)
(* tab[t]: "away", "asks" (the question is open), "set" (the server turns    *)
(*         the entry on), "mark" (the server stores that it was asked).      *)
(* on    : the computer's entry. asked: START_WITH_COMPUTER_ASKED.           *)
(* wish  : what the user last said in plain words, "none" before that.       *)
(* heard : an answer was stored. again: the question opened after that.      *)
(* no, off, refused: some No, some turning off, some entry the computer did  *)
(*         not let LibrePhotos write.                                        *)
(* SetFirst   : the entry is written before the answer is stored.            *)
(* NoIsStored : No ends the question too.                                    *)
(* NoLeavesIt : No leaves the entry as it is, it does not turn it off.       *)
CONSTANTS Tabs, SetFirst, NoIsStored, NoLeavesIt
VARIABLES tab, on, asked, wish, heard, again, no, off, refused
vars == <<tab, on, asked, wish, heard, again, no, off, refused>>

TypeOK == /\ tab \in [Tabs -> {"away", "asks", "set", "mark"}]
          /\ wish \in {"none", "on", "off"}
          /\ {on, asked, heard, again, no, off, refused} \subseteq BOOLEAN
Init == /\ tab = [t \in Tabs |-> "away"] /\ wish = "none"
        /\ on = FALSE /\ asked = FALSE /\ heard = FALSE /\ again = FALSE
        /\ no = FALSE /\ off = FALSE /\ refused = FALSE

Open(t) == /\ tab[t] = "away" /\ ~on /\ ~asked
           /\ tab' = [tab EXCEPT ![t] = "asks"]
           /\ again' = (again \/ heard)
           /\ UNCHANGED <<on, asked, wish, heard, no, off, refused>>
Yes(t) == /\ tab[t] = "asks"
          /\ tab' = [tab EXCEPT ![t] = IF SetFirst THEN "set" ELSE "mark"]
          /\ UNCHANGED <<on, asked, wish, heard, again, no, off, refused>>
No(t) == /\ tab[t] = "asks" /\ tab' = [tab EXCEPT ![t] = "away"]
         /\ no' = TRUE /\ heard' = TRUE
         /\ asked' = (asked \/ NoIsStored)
         /\ on' = (on /\ NoLeavesIt)
         /\ UNCHANGED <<wish, again, off, refused>>
Set(t) == /\ tab[t] = "set"
          /\ tab' = [tab EXCEPT ![t] = IF SetFirst THEN "mark" ELSE "away"]
          /\ \/ on' = TRUE /\ wish' = "on" /\ UNCHANGED refused
             \/ ~on /\ refused' = TRUE /\ UNCHANGED <<on, wish>>
          /\ UNCHANGED <<asked, heard, again, no, off>>
Mark(t) == /\ tab[t] = "mark"
           /\ tab' = [tab EXCEPT ![t] = IF SetFirst THEN "away" ELSE "set"]
           /\ asked' = TRUE /\ heard' = TRUE
           /\ UNCHANGED <<on, wish, again, no, off, refused>>
(* The tray menu and the switch in the site settings.                        *)
Toggle == /\ on' = ~on /\ wish' = (IF on THEN "off" ELSE "on")
          /\ off' = (off \/ on)
          /\ UNCHANGED <<tab, asked, heard, again, no, refused>>
(* LibrePhotos ends in the middle; the pages that ask stay open.             *)
Crash == /\ \E t \in Tabs : tab[t] \in {"set", "mark"}
         /\ tab' = [t \in Tabs |-> IF tab[t] = "asks" THEN "asks" ELSE "away"]
         /\ UNCHANGED <<on, asked, wish, heard, again, no, off, refused>>

Next == \/ Toggle \/ Crash
        \/ \E t \in Tabs : Open(t) \/ Yes(t) \/ No(t) \/ Set(t) \/ Mark(t)
Spec == Init /\ [][Next]_vars

(* After an answer nobody is asked again.                                    *)
AskedOnce == ~again
(* What was turned on stays on until somebody turns it off.                  *)
StaysOn == wish = "on" => on
(* A Yes is never taken as answered without being done.                      *)
YesNotLost == (asked /\ ~no /\ ~off /\ ~refused) => on
=============================================================================
