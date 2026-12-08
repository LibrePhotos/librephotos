---------------------------- MODULE AppWindowMac ----------------------------
(* The Mac app's own window: one NSWindow with a WKWebView in the AppKit      *)
(* process. librephotos/macos_window.py MacWindow (show, load, close,         *)
(* present, closed, end); standalone.py Startup.open, Startup.quit,           *)
(* Startup.close; macos_app.py install_app_handlers (Dock reopen, Cmd+Q).     *)
(* requests: Open clicks that passed Startup.open's check and whose thread    *)
(* has not yet submitted its task. queue: the tasks on AppKit's main thread.  *)
(* windows: LibrePhotos windows on screen. regular: the activation policy is  *)
(* Regular (Dock icon), else Accessory (menu bar only). ending: MacWindow.end *)
(* ran. app: "running", "quitting" (Quit chosen), "gone" (process ended).     *)
(* tabs: browser tabs a second program start opened.                          *)
(* Reuse: present shows the window it has instead of making another.          *)
(* EndGuard: present does nothing once end ran.                               *)
EXTENDS Naturals, Sequences
CONSTANTS MaxOpens, Reuse, EndGuard
VARIABLES requests, queue, windows, regular, ending, app, opens, tabs
vars == <<requests, queue, windows, regular, ending, app, opens, tabs>>

TypeOK == /\ requests \in 0..MaxOpens /\ opens \in 0..MaxOpens /\ tabs \in 0..MaxOpens
          /\ queue \in Seq({"show", "end"}) /\ windows \in 0..MaxOpens
          /\ regular \in BOOLEAN /\ ending \in BOOLEAN
          /\ app \in {"running", "quitting", "gone"}
Init == /\ requests = 0 /\ queue = <<>> /\ windows = 0 /\ regular = FALSE
        /\ ending = FALSE /\ app = "running" /\ opens = 0 /\ tabs = 0

(* Startup.open from the menu bar's Open, or the start's own arrive.          *)
TrayOpen == /\ app = "running" /\ opens < MaxOpens
            /\ opens' = opens + 1 /\ requests' = requests + 1
            /\ UNCHANGED <<queue, windows, regular, ending, app, tabs>>
(* applicationShouldHandleReopen: a Dock click or a double-click in Finder.   *)
DockReopen == /\ app = "running" /\ opens < MaxOpens
              /\ opens' = opens + 1 /\ requests' = requests + 1
              /\ UNCHANGED <<queue, windows, regular, ending, app, tabs>>
(* A start from the Terminal while one runs: _wait_for_other_instance opens a *)
(* browser tab (show_for_other), never a window of this process.              *)
SecondStart == /\ app = "running" /\ opens < MaxOpens
               /\ opens' = opens + 1 /\ tabs' = tabs + 1
               /\ UNCHANGED <<requests, queue, windows, regular, ending, app>>
(* The open thread: MacWindow.show submits present to the main thread.        *)
Submit == /\ requests > 0 /\ app # "gone"
          /\ requests' = requests - 1 /\ queue' = Append(queue, "show")
          /\ UNCHANGED <<windows, regular, ending, app, opens, tabs>>
(* MacWindow.present on the main thread.                                      *)
Present == /\ queue # <<>> /\ Head(queue) = "show" /\ app # "gone"
           /\ queue' = Tail(queue)
           /\ IF EndGuard /\ ending
              THEN UNCHANGED <<windows, regular>>
              ELSE IF windows = 0
                   THEN windows' = 1 /\ regular' = TRUE
                   ELSE IF Reuse
                        THEN UNCHANGED <<windows, regular>>
                        ELSE windows' = windows + 1 /\ UNCHANGED regular
           /\ UNCHANGED <<requests, ending, app, opens, tabs>>
(* Cmd+W or the red button: windowWillClose, MacWindow.closed.                *)
CloseWindow == /\ windows > 0 /\ app # "gone"
               /\ windows' = windows - 1 /\ regular' = (windows - 1 > 0)
               /\ UNCHANGED <<requests, queue, ending, app, opens, tabs>>
(* Quit in the menu bar, Cmd+Q or the web app: Startup.quit submits end.      *)
Quit == /\ app = "running"
        /\ app' = "quitting" /\ queue' = Append(queue, "end")
        /\ UNCHANGED <<requests, windows, regular, ending, opens, tabs>>
(* MacWindow.end on the main thread.                                          *)
End == /\ queue # <<>> /\ Head(queue) = "end" /\ app # "gone"
       /\ queue' = Tail(queue) /\ ending' = TRUE
       /\ windows' = 0 /\ regular' = FALSE
       /\ UNCHANGED <<requests, app, opens, tabs>>
(* Startup.close submits end again, then the process ends (end_process).      *)
Exit == /\ app = "quitting" /\ ending
        /\ app' = "gone" /\ windows' = 0 /\ regular' = FALSE
        /\ UNCHANGED <<requests, queue, ending, opens, tabs>>

Next == TrayOpen \/ DockReopen \/ SecondStart \/ Submit \/ Present \/ CloseWindow
        \/ Quit \/ End \/ Exit
Spec == Init /\ [][Next]_vars /\ WF_vars(Submit) /\ WF_vars(Present) /\ WF_vars(End)
        /\ WF_vars(Exit)

(* Open never makes a second LibrePhotos window.                              *)
OneWindow == windows <= 1
(* The Dock icon is there exactly while the window is.                        *)
DockFollowsWindow == regular = (windows > 0)
(* Once Quit closed the window, nothing opens one again.                      *)
QuitLeavesNoWindow == ending => windows = 0
(* Quit ends the process, with no window.                                     *)
QuitEnds == (app = "quitting") ~> (app = "gone" /\ windows = 0)
(* An Open before Quit shows the window.                                      *)
OpenShows == (requests > 0 /\ app = "running") ~> (windows > 0 \/ app # "running")
=============================================================================
