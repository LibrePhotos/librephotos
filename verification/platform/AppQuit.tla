------------------------------ MODULE AppQuit -------------------------------
(* Quitting the standalone app (Windows, macOS) while its workers work.      *)
(* apps/backend/librephotos/standalone.py run_server, _shutdown;             *)
(* apps/backend/api/jobs/pool.py                                             *)
(*  Boot      : run_server: start_service all, then the workers' process     *)
(*              (Popen), which needs seconds until Ready.                    *)
(*  Ready     : Pool.stop_when_file_appears. ClearsAtReady: it deletes a     *)
(*              stop file it finds first (the code before 1.8.0; now         *)
(*              run_server deletes a stale one before it starts the process).*)
(*  Item      : a worker sends one photo of its task to a sidecar; with the  *)
(*              sidecar gone the photo, then the job, counts as failed.      *)
(*  Watch     : the workers' supervisor restarts a sidecar that is down.     *)
(*  Quit      : the tray, the menu bar, Ctrl-C or an update. From "popen" on *)
(*              only the server can be told to stop: Serve. ServerKnownFirst *)
(*              is the code since 1.8.0 (Startup.use_server before the       *)
(*              Popen); before, a Quit in "popen" reached no server.         *)
(*  StopFile, StopSidecars, WorkersEnd : _shutdown: the stop file, up to     *)
(*              WORKERS_STOP_SECONDS for the process, and stop_service for   *)
(*              this instance's own processes. SidecarsFirst: the code       *)
(*              before 1.8.0.                                                *)
(*  KillWorkers : the wait ran out: kill_tree. A step of a task takes less,  *)
(*              so only a process that never saw the stop file gets there.   *)
(*  RootExit  : the root ends; the Windows job object or                     *)
(*              root_watch.exit_with_root ends a sidecar started meanwhile.  *)
EXTENDS Naturals
CONSTANTS Items, SidecarsFirst, ClearsAtReady, ServerKnownFirst
VARIABLES asked, root, workers, sidecar, stopFile, left, failed, killed
vars == <<asked, root, workers, sidecar, stopFile, left, failed, killed>>

TypeOK == /\ asked \in BOOLEAN
          /\ root \in {"boot", "popen", "serving", "quit", "filed", "sidecars", "exit", "gone"}
          /\ workers \in {"none", "starting", "ready", "ended"}
          /\ sidecar \in BOOLEAN /\ stopFile \in BOOLEAN
          /\ left \in 0..Items /\ failed \in BOOLEAN /\ killed \in BOOLEAN

Init == /\ asked = FALSE /\ root = "boot" /\ workers = "none" /\ sidecar = FALSE
        /\ stopFile = FALSE /\ left = Items /\ failed = FALSE /\ killed = FALSE

Boot == /\ root = "boot" /\ root' = "popen" /\ sidecar' = TRUE
        /\ workers' = "starting"
        /\ UNCHANGED <<asked, stopFile, left, failed, killed>>
Ready == /\ workers = "starting" /\ workers' = "ready"
         /\ stopFile' = (stopFile /\ ~ClearsAtReady)
         /\ UNCHANGED <<asked, root, sidecar, left, failed, killed>>

(* A worker that began a step before the stop finishes it.                   *)
Item == /\ workers = "ready" /\ left > 0
        /\ left' = left - 1 /\ failed' = (failed \/ ~sidecar)
        /\ UNCHANGED <<asked, root, workers, sidecar, stopFile, killed>>
Watch == /\ workers = "ready" /\ ~sidecar /\ root # "gone" /\ sidecar' = TRUE
         /\ UNCHANGED <<asked, root, workers, stopFile, left, failed, killed>>
WorkersEnd == /\ workers = "ready" /\ stopFile /\ workers' = "ended"
              /\ UNCHANGED <<asked, root, sidecar, stopFile, left, failed, killed>>

Serve == /\ root = "popen" /\ root' = IF asked /\ ServerKnownFirst THEN "quit" ELSE "serving"
         /\ UNCHANGED <<asked, workers, sidecar, stopFile, left, failed, killed>>
Quit == /\ ~asked /\ root \in {"popen", "serving"} /\ asked' = TRUE
        /\ root' = IF root = "serving" THEN "quit" ELSE root
        /\ UNCHANGED <<workers, sidecar, stopFile, left, failed, killed>>
StopFile == /\ root = (IF SidecarsFirst THEN "sidecars" ELSE "quit")
            /\ stopFile' = TRUE /\ root' = "filed"
            /\ UNCHANGED <<asked, workers, sidecar, left, failed, killed>>
KillWorkers == /\ root = "filed" /\ ~stopFile /\ workers = "ready"
               /\ workers' = "ended" /\ killed' = TRUE
               /\ UNCHANGED <<asked, root, sidecar, stopFile, left, failed>>
StopSidecars ==
  /\ \/ SidecarsFirst /\ root = "quit" /\ root' = "sidecars"
     \/ ~SidecarsFirst /\ root = "filed" /\ workers = "ended" /\ root' = "exit"
  /\ sidecar' = FALSE
  /\ UNCHANGED <<asked, workers, stopFile, left, failed, killed>>
Waited == /\ SidecarsFirst /\ root = "filed" /\ workers = "ended" /\ root' = "exit"
          /\ UNCHANGED <<asked, workers, sidecar, stopFile, left, failed, killed>>
RootExit == /\ root = "exit" /\ root' = "gone" /\ sidecar' = FALSE
            /\ UNCHANGED <<asked, workers, stopFile, left, failed, killed>>

Next == \/ Boot \/ Serve \/ Ready \/ Item \/ Watch \/ WorkersEnd \/ Quit \/ StopFile
        \/ KillWorkers \/ StopSidecars \/ Waited \/ RootExit
Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Ready) /\ WF_vars(Serve) /\ WF_vars(WorkersEnd) /\ WF_vars(StopFile)
        /\ WF_vars(KillWorkers) /\ WF_vars(StopSidecars) /\ WF_vars(Waited)
        /\ WF_vars(RootExit)

(* Quitting fails no photo of a running job.                                 *)
NoPhotoFailedByQuit == ~failed
(* The workers stop by themselves, so their tasks are put back at once       *)
(* instead of when their lease runs out.                                     *)
StoppedNotKilled == ~killed
(* A quit ends, and leaves nothing running.                                  *)
QuitEnds == asked ~> (root = "gone" /\ workers = "ended" /\ ~sidecar)
=============================================================================
