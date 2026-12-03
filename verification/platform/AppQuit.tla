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
(*  Quit      : the tray, the menu bar, Ctrl-C or an update.                 *)
(*  StopFile, StopSidecars, WorkersEnd : _shutdown: the stop file, up to     *)
(*              WORKERS_STOP_SECONDS for the process, and stop_service for   *)
(*              this instance's own processes. SidecarsFirst: the code       *)
(*              before 1.8.0.                                                *)
(*  KillWorkers : the wait ran out: kill_tree. A step of a task takes less,  *)
(*              so only a process that never saw the stop file gets there.   *)
(*  RootExit  : the root ends; the Windows job object or                     *)
(*              root_watch.exit_with_root ends a sidecar started meanwhile.  *)
EXTENDS Naturals
CONSTANTS Items, SidecarsFirst, ClearsAtReady
VARIABLES root, workers, sidecar, stopFile, left, failed, killed
vars == <<root, workers, sidecar, stopFile, left, failed, killed>>

TypeOK == /\ root \in {"boot", "serving", "quit", "filed", "sidecars", "exit", "gone"}
          /\ workers \in {"none", "starting", "ready", "ended"}
          /\ sidecar \in BOOLEAN /\ stopFile \in BOOLEAN
          /\ left \in 0..Items /\ failed \in BOOLEAN /\ killed \in BOOLEAN

Init == /\ root = "boot" /\ workers = "none" /\ sidecar = FALSE
        /\ stopFile = FALSE /\ left = Items /\ failed = FALSE /\ killed = FALSE

Boot == /\ root = "boot" /\ root' = "serving" /\ sidecar' = TRUE
        /\ workers' = "starting"
        /\ UNCHANGED <<stopFile, left, failed, killed>>
Ready == /\ workers = "starting" /\ workers' = "ready"
         /\ stopFile' = (stopFile /\ ~ClearsAtReady)
         /\ UNCHANGED <<root, sidecar, left, failed, killed>>

(* A worker that began a step before the stop finishes it.                   *)
Item == /\ workers = "ready" /\ left > 0
        /\ left' = left - 1 /\ failed' = (failed \/ ~sidecar)
        /\ UNCHANGED <<root, workers, sidecar, stopFile, killed>>
Watch == /\ workers = "ready" /\ ~sidecar /\ root # "gone" /\ sidecar' = TRUE
         /\ UNCHANGED <<root, workers, stopFile, left, failed, killed>>
WorkersEnd == /\ workers = "ready" /\ stopFile /\ workers' = "ended"
              /\ UNCHANGED <<root, sidecar, stopFile, left, failed, killed>>

Quit == /\ root = "serving" /\ root' = "quit"
        /\ UNCHANGED <<workers, sidecar, stopFile, left, failed, killed>>
StopFile == /\ root = (IF SidecarsFirst THEN "sidecars" ELSE "quit")
            /\ stopFile' = TRUE /\ root' = "filed"
            /\ UNCHANGED <<workers, sidecar, left, failed, killed>>
KillWorkers == /\ root = "filed" /\ ~stopFile /\ workers = "ready"
               /\ workers' = "ended" /\ killed' = TRUE
               /\ UNCHANGED <<root, sidecar, stopFile, left, failed>>
StopSidecars ==
  /\ \/ SidecarsFirst /\ root = "quit" /\ root' = "sidecars"
     \/ ~SidecarsFirst /\ root = "filed" /\ workers = "ended" /\ root' = "exit"
  /\ sidecar' = FALSE
  /\ UNCHANGED <<workers, stopFile, left, failed, killed>>
Waited == /\ SidecarsFirst /\ root = "filed" /\ workers = "ended" /\ root' = "exit"
          /\ UNCHANGED <<workers, sidecar, stopFile, left, failed, killed>>
RootExit == /\ root = "exit" /\ root' = "gone" /\ sidecar' = FALSE
            /\ UNCHANGED <<workers, stopFile, left, failed, killed>>

Next == \/ Boot \/ Ready \/ Item \/ Watch \/ WorkersEnd \/ Quit \/ StopFile
        \/ KillWorkers \/ StopSidecars \/ Waited \/ RootExit
Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Ready) /\ WF_vars(WorkersEnd) /\ WF_vars(StopFile)
        /\ WF_vars(KillWorkers) /\ WF_vars(StopSidecars) /\ WF_vars(Waited)
        /\ WF_vars(RootExit)

(* Quitting fails no photo of a running job.                                 *)
NoPhotoFailedByQuit == ~failed
(* The workers stop by themselves, so their tasks are put back at once       *)
(* instead of when their lease runs out.                                     *)
StoppedNotKilled == ~killed
(* A quit ends, and leaves nothing running.                                  *)
QuitEnds == root = "quit" ~> (root = "gone" /\ workers = "ended" /\ ~sidecar)
=============================================================================
