----------------------------- MODULE LinuxTray -----------------------------
(* The tray icon on Linux: a D-Bus connection that the desktop's panel       *)
(* (org.kde.StatusNotifierWatcher) asks. librephotos/linux_tray.py Icon.run, *)
(* Icon._introduce, Icon._handle, Icon.stop.                                 *)
(* run: "new", "connected", "first" (the two sends of _introduce),           *)
(* "check" (the while condition), "waits" in receive, "ended".               *)
(* stop: "idle", "flag" set, "seen" the connection or none, "done".          *)
(* ListenFirst: AddMatch is sent before RegisterStatusNotifierItem.          *)
(* Interrupts: stop interrupts receive as well, instead of only its flag.    *)
EXTENDS Naturals
CONSTANTS ListenFirst, Interrupts, MaxPanels
VARIABLES run, stop, flag, interrupted, panel, known, listening, told, panels
vars == <<run, stop, flag, interrupted, panel, known, listening, told, panels>>

TypeOK == /\ run \in {"new", "connected", "first", "check", "waits", "ended"}
          /\ stop \in {"idle", "flag", "seen", "done"} /\ flag \in BOOLEAN
          /\ interrupted \in BOOLEAN /\ panel \in BOOLEAN /\ known \in BOOLEAN
          /\ listening \in BOOLEAN /\ told \in BOOLEAN /\ panels \in 0..MaxPanels
Init == /\ run = "new" /\ stop = "idle" /\ flag = FALSE /\ interrupted = FALSE
        /\ panel = FALSE /\ known = FALSE /\ listening = FALSE /\ told = FALSE
        /\ panels = 0

Listen == listening' = TRUE /\ UNCHANGED known
Register == known' = panel /\ UNCHANGED listening

Connect == /\ run = "new" /\ run' = "connected"
           /\ UNCHANGED <<stop, flag, interrupted, panel, known, listening, told, panels>>
First == /\ run = "connected" /\ run' = "first"
         /\ IF ListenFirst THEN Listen ELSE Register
         /\ UNCHANGED <<stop, flag, interrupted, panel, told, panels>>
Second == /\ run = "first" /\ run' = "check"
          /\ IF ListenFirst THEN Register ELSE Listen
          /\ UNCHANGED <<stop, flag, interrupted, panel, told, panels>>
Check == /\ run = "check" /\ run' = (IF flag THEN "ended" ELSE "waits")
         /\ UNCHANGED <<stop, flag, interrupted, panel, known, listening, told, panels>>
Interrupted == /\ run = "waits" /\ interrupted /\ run' = "ended"
               /\ UNCHANGED <<stop, flag, interrupted, panel, known, listening, told, panels>>
Appeared == /\ run = "waits" /\ told /\ told' = FALSE /\ known' = panel /\ run' = "check"
            /\ UNCHANGED <<stop, flag, interrupted, panel, listening, panels>>

(* The panel starts, crashes or restarts: GNOME with the extension, Plasma.  *)
PanelStarts == /\ ~panel /\ panels < MaxPanels /\ panels' = panels + 1
               /\ panel' = TRUE /\ known' = FALSE /\ told' = (told \/ listening)
               /\ UNCHANGED <<run, stop, flag, interrupted, listening>>
PanelEnds == /\ panel /\ panel' = FALSE /\ known' = FALSE
             /\ UNCHANGED <<run, stop, flag, interrupted, listening, told, panels>>

StopSets == /\ stop = "idle" /\ flag' = TRUE /\ stop' = "flag"
            /\ UNCHANGED <<run, interrupted, panel, known, listening, told, panels>>
StopReads == /\ stop = "flag" /\ stop' = (IF run = "new" THEN "done" ELSE "seen")
             /\ UNCHANGED <<run, flag, interrupted, panel, known, listening, told, panels>>
StopInterrupts == /\ stop = "seen" /\ interrupted' = Interrupts /\ stop' = "done"
                  /\ UNCHANGED <<run, flag, panel, known, listening, told, panels>>

Next == \/ Connect \/ First \/ Second \/ Check \/ Interrupted \/ Appeared
        \/ PanelStarts \/ PanelEnds \/ StopSets \/ StopReads \/ StopInterrupts
Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Connect) /\ WF_vars(First) /\ WF_vars(Second) /\ WF_vars(Check)
        /\ WF_vars(Interrupted) /\ WF_vars(Appeared)
        /\ WF_vars(StopReads) /\ WF_vars(StopInterrupts)

QuitEnds == flag ~> (run = "ended")
IconShows == panel ~> (known \/ ~panel \/ flag)
=============================================================================
