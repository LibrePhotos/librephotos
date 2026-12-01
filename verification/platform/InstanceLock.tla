---------------------------- MODULE InstanceLock ----------------------------
(* One standalone LibrePhotos per data folder (#2316).                       *)
(* librephotos/standalone.py run_server: instance_lock.acquire(data_dir)    *)
(* (flock / msvcrt.locking on <data>/librephotos.lock, held by the root      *)
(* process only; the OS drops it when the root ends), else                   *)
(* _wait_for_other_instance. The holder then runs prepare_database (backup,  *)
(* migrate), the sidecars and `run_workers` (the job cluster) as children.   *)
(* When the root dies without cleanup: on Windows its job object             *)
(* (_take_children_down_with_us, KILL_ON_JOB_CLOSE) ends every child with it;*)
(* elsewhere each child's root_watch.exit_with_root polls every 2 s, then    *)
(* stops its own children (5 s), SIGTERMs itself and _exit(1)s 20 s later.   *)
(* Old: the instance already running (root A plus its children).            *)
(* Launches: later double-clicks.                                            *)
(* Platform = "posix" | "windows". LockFile = FALSE is the mutation (only    *)
(* the health check, as before #2316). ChildrenHoldLock = TRUE is the code   *)
(* since 1.8.0: acquire turns the root's lock into a shared one and every     *)
(* child takes a shared lock too (root_watch.watch_root -> instance_lock.     *)
(* hold_shared), so the file is free only once the last process of the old   *)
(* instance is gone. A waiting launch tries the lock again on each poll       *)
(* (_wait_for_other_instance) and starts once it gets it.                     *)
EXTENDS Naturals
CONSTANTS Launches, Platform, LockFile, ChildrenHoldLock
VARIABLES rootAlive, childrenAlive, holder, st
vars == <<rootAlive, childrenAlive, holder, st>>
None == "none"
Old == "old"

TypeOK == /\ rootAlive \in BOOLEAN /\ childrenAlive \in BOOLEAN
          /\ holder \in Launches \cup {None, Old}
          /\ st \in [Launches -> {"idle", "locked", "migrating", "serving", "waiting", "dead"}]

Init == /\ rootAlive = TRUE /\ childrenAlive = TRUE /\ holder = Old
        /\ st = [l \in Launches |-> "idle"]

LockFree == /\ holder = None
            /\ ~(ChildrenHoldLock /\ childrenAlive)

(* Task Manager / Force Quit / a crash of the root process only.             *)
KillRoot == /\ rootAlive /\ rootAlive' = FALSE /\ holder' = None
            /\ childrenAlive' = (childrenAlive /\ Platform # "windows")
            /\ UNCHANGED st

(* root_watch.exit_with_root in each child notices and exits.                *)
ChildrenExit == /\ ~rootAlive /\ childrenAlive /\ childrenAlive' = FALSE
                /\ UNCHANGED <<rootAlive, holder, st>>

(* instance_lock.acquire; without the lock file only _already_running,       *)
(* which a starting or a dead root does not answer.                          *)
Launch(l) ==
  /\ st[l] = "idle"
  /\ IF LockFile
     THEN IF LockFree THEN holder' = l /\ st' = [st EXCEPT ![l] = "locked"]
          ELSE st' = [st EXCEPT ![l] = "waiting"] /\ UNCHANGED holder
     ELSE st' = [st EXCEPT ![l] = "locked"] /\ UNCHANGED holder
  /\ UNCHANGED <<rootAlive, childrenAlive>>

(* _wait_for_other_instance: acquire again on each poll.                    *)
Retry(l) == /\ st[l] = "waiting" /\ LockFile /\ LockFree
            /\ holder' = l /\ st' = [st EXCEPT ![l] = "locked"]
            /\ UNCHANGED <<rootAlive, childrenAlive>>

(* prepare_database: backup_database and migrate, in children of l.          *)
Migrate(l) == /\ st[l] = "locked" /\ st' = [st EXCEPT ![l] = "migrating"]
              /\ UNCHANGED <<rootAlive, childrenAlive, holder>>
(* check_sidecar_ports, STARTUP_COMMANDS, the job cluster, the server.       *)
Serve(l) == /\ st[l] = "migrating" /\ st' = [st EXCEPT ![l] = "serving"]
            /\ UNCHANGED <<rootAlive, childrenAlive, holder>>
DieLaunch(l) == /\ st[l] \in {"locked", "migrating", "serving"}
                /\ st' = [st EXCEPT ![l] = "dead"]
                /\ holder' = IF holder = l THEN None ELSE holder
                /\ UNCHANGED <<rootAlive, childrenAlive>>

Next == KillRoot \/ ChildrenExit
        \/ \E l \in Launches : Launch(l) \/ Retry(l) \/ Migrate(l) \/ Serve(l) \/ DieLaunch(l)
Spec == Init /\ [][Next]_vars

Working(l) == st[l] \in {"migrating", "serving"}
(* Nothing migrates or serves the data folder while another instance's      *)
(* processes still write to it.                                              *)
OneInstance ==
  /\ \A l \in Launches : Working(l) => ~rootAlive /\ ~childrenAlive
  /\ \A l, m \in Launches : (Working(l) /\ Working(m)) => l = m
=============================================================================
