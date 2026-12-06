-------------------------- MODULE AppWindowWindows --------------------------
(* The Windows app's window: Edge, Chrome or Brave started with --app and     *)
(* the profile <data folder>/app-window. librephotos/app_window.py            *)
(* ChromiumWindow (show, load, remember, settle, close, end_launched),        *)
(* AppWindow.show_for_other; standalone.py Startup.open, Startup.quit,        *)
(* Startup.close, _wait_for_other_instance.                                   *)
(* proc[i]: browser process i of that profile ("none" or "alive"); Chromium   *)
(* keeps one per profile, so a later start hands its window to it and exits.  *)
(* wins[i]: its LibrePhotos windows. recorded: the processes app-window.json  *)
(* names. unsettled: started, not yet written there. closed: the running      *)
(* program's ChromiumWindow.closed. requests: Open clicks whose thread has    *)
(* not yet run. second: a second start of the program ("idle", "checked":     *)
(* the running one answered, "launched", "done"); spid: the process it       *)
(* started. app: the running program; "stopped": its server no longer        *)
(* answers. RecordAtLaunch: the process is written down when it starts, not   *)
(* after the handover wait. Recheck: a second start ends its own window when  *)
(* the program stopped meanwhile. FinalClose: Startup.close closes again.     *)
(* opened: this program made its ChromiumWindow (an Open ran); a start with   *)
(* --no-browser has none when a second start opens the window. NotedClose:   *)
(* AppWindow.close then closes from app-window.json all the same; only the   *)
(* program that holds the data folder's lock closes (Startup.owns_window).  *)
EXTENDS Naturals
CONSTANTS MaxOpens, MaxLaunch, RecordAtLaunch, Recheck, FinalClose, NotedClose
VARIABLES proc, wins, recorded, unsettled, closed, requests, second, spid, next,
          app, opens, opened
vars == <<proc, wins, recorded, unsettled, closed, requests, second, spid, next,
          app, opens, opened>>

Ids == 1..MaxLaunch
Alive == {i \in Ids : proc[i] = "alive"}
Shown == {i \in recorded : proc[i] = "alive" /\ wins[i] > 0}
ServerUp == app \in {"running", "quitting"}

TypeOK == /\ proc \in [Ids -> {"none", "alive"}] /\ wins \in [Ids -> 0..MaxOpens]
          /\ recorded \subseteq Ids /\ unsettled \subseteq Ids /\ closed \in BOOLEAN
          /\ requests \in 0..MaxOpens /\ second \in {"idle", "checked", "launched", "done"}
          /\ spid \in 0..MaxLaunch /\ next \in 1..(MaxLaunch + 1)
          /\ app \in {"running", "quitting", "stopped", "gone"} /\ opens \in 0..MaxOpens
          /\ opened \in BOOLEAN
Init == /\ proc = [i \in Ids |-> "none"] /\ wins = [i \in Ids |-> 0]
        /\ recorded = {} /\ unsettled = {} /\ closed = FALSE /\ requests = 0
        /\ second = "idle" /\ spid = 0 /\ next = 1 /\ app = "running" /\ opens = 0
        /\ opened = FALSE

End(i) == /\ proc' = [proc EXCEPT ![i] = "none"] /\ wins' = [wins EXCEPT ![i] = 0]
EndAll(set) == /\ proc' = [i \in Ids |-> IF i \in set THEN "none" ELSE proc[i]]
               /\ wins' = [i \in Ids |-> IF i \in set THEN 0 ELSE wins[i]]
(* AppWindow.close: its own ChromiumWindow, or one read from the records.     *)
CloseNoted == /\ closed' = TRUE
              /\ IF opened \/ NotedClose
                 THEN EndAll(recorded \cap Alive) /\ recorded' = {}
                 ELSE UNCHANGED <<proc, wins, recorded>>
(* start_detached with --app: into the running browser of the profile, or a   *)
(* new one. own: the caller keeps running to note it after the wait.          *)
Start(own) ==
    IF Alive # {}
    THEN /\ \E t \in Alive : wins' = [wins EXCEPT ![t] = @ + 1]
         /\ UNCHANGED <<proc, recorded, unsettled, next>>
    ELSE /\ next <= MaxLaunch
         /\ proc' = [proc EXCEPT ![next] = "alive"] /\ wins' = [wins EXCEPT ![next] = 1]
         /\ next' = next + 1
         /\ recorded' = IF RecordAtLaunch THEN recorded \cup {next} ELSE recorded
         /\ unsettled' = IF own THEN unsettled \cup {next} ELSE unsettled
NewId == IF Alive # {} THEN 0 ELSE next

(* Startup.open: the tray's Open or the start's own arrive.                   *)
TrayOpen == /\ app = "running" /\ opens < MaxOpens
            /\ opens' = opens + 1 /\ requests' = requests + 1
            /\ UNCHANGED <<proc, wins, recorded, unsettled, closed, second, spid, next, app, opened>>
(* The open thread: ChromiumWindow.show, then load under the lock.            *)
OpenRuns == /\ requests > 0 /\ app # "gone" /\ requests' = requests - 1
            /\ IF closed \/ Shown # {}
               THEN UNCHANGED <<proc, wins, recorded, unsettled, next>>
               ELSE Start(TRUE)
            /\ opened' = TRUE /\ UNCHANGED <<closed, second, spid, app, opens>>
(* ChromiumWindow.settle after HANDOVER_SECONDS: keeps a browser that runs,   *)
(* drops one that ended.                                                      *)
Settle == /\ \E i \in unsettled :
                /\ unsettled' = unsettled \ {i}
                /\ recorded' = IF proc[i] = "alive" THEN recorded \cup {i}
                                ELSE recorded \ {i}
          /\ UNCHANGED <<proc, wins, closed, requests, second, spid, next, app, opens, opened>>
(* A double-click while it runs: _wait_for_other_instance finds it answering. *)
SecondCheck == /\ second = "idle" /\ ServerUp /\ opens < MaxOpens
               /\ second' = "checked" /\ opens' = opens + 1
               /\ UNCHANGED <<proc, wins, recorded, unsettled, closed, requests, spid, next, app, opened>>
(* show_for_other: its own ChromiumWindow shows or starts the window.         *)
SecondLaunch == /\ second = "checked"
                /\ IF Shown # {}
                   THEN second' = "done" /\ UNCHANGED <<proc, wins, recorded, unsettled, next, spid>>
                   ELSE second' = "launched" /\ spid' = NewId /\ Start(FALSE)
                /\ UNCHANGED <<closed, requests, app, opens, opened>>
(* show_for_other asks _already_running again; end_launched if it stopped.   *)
SecondRecheck == /\ second = "launched" /\ second' = "done" /\ spid' = 0
                 /\ IF Recheck /\ ~ServerUp /\ spid # 0
                    THEN End(spid) /\ recorded' = recorded \ {spid}
                    ELSE UNCHANGED <<proc, wins, recorded>>
                 /\ UNCHANGED <<unsettled, closed, requests, next, app, opens, opened>>
(* The person closes a window; the browser ends with its last one, or stays  *)
(* in the background (Edge's background mode).                                *)
CloseWindow == /\ \E i \in Alive : wins[i] > 0 /\ wins' = [wins EXCEPT ![i] = @ - 1]
               /\ UNCHANGED <<proc, recorded, unsettled, closed, requests, second, spid, next, app, opens, opened>>
BrowserEnds == /\ \E i \in Alive : wins[i] = 0 /\ proc' = [proc EXCEPT ![i] = "none"]
               /\ UNCHANGED <<wins, recorded, unsettled, closed, requests, second, spid, next, app, opens, opened>>
(* Quit: Startup.quit starts the close thread.                                *)
Quit == /\ app = "running" /\ app' = "quitting"
        /\ UNCHANGED <<proc, wins, recorded, unsettled, closed, requests, second, spid, next, opens, opened>>
(* AppWindow.close on that thread: closed, then every noted window.          *)
QuitClose == /\ app \in {"quitting", "stopped"} /\ ~closed /\ CloseNoted
             /\ UNCHANGED <<unsettled, requests, second, spid, next, app, opens, opened>>
(* uvicorn stops answering.                                                   *)
ServerStops == /\ app = "quitting" /\ app' = "stopped"
               /\ UNCHANGED <<proc, wins, recorded, unsettled, closed, requests, second, spid, next, opens, opened>>
(* run_app's finally: Startup.close, then the process ends.                   *)
Exit == /\ app = "stopped"
        /\ app' = "gone" /\ requests' = 0 /\ unsettled' = {}
        /\ IF FinalClose THEN CloseNoted ELSE UNCHANGED <<proc, wins, recorded, closed>>
        /\ UNCHANGED <<second, spid, next, opens, opened>>

Next == TrayOpen \/ OpenRuns \/ Settle \/ SecondCheck \/ SecondLaunch \/ SecondRecheck
        \/ CloseWindow \/ BrowserEnds \/ Quit \/ QuitClose \/ ServerStops \/ Exit
Spec == Init /\ [][Next]_vars /\ WF_vars(SecondLaunch) /\ WF_vars(SecondRecheck)
        /\ WF_vars(ServerStops) /\ WF_vars(Exit)

(* A click adds at most one window.                                           *)
OnePerClick == \A i \in Ids : wins[i] <= opens
(* After Quit no browser process of the profile runs, once a second start    *)
(* that raced the Quit has finished.                                         *)
QuitLeavesNothing == (app = "gone" /\ second # "launched") => Alive = {}
(* Quit ends the program.                                                     *)
QuitEnds == (app = "quitting") ~> (app = "gone")
=============================================================================
