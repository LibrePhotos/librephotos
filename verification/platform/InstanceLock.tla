---------------------------- MODULE InstanceLock ----------------------------
(* One standalone LibrePhotos per data folder (#2316).                       *)
(* librephotos/standalone.py run_server: instance_lock.acquire(data_dir),   *)
(* else _wait_for_other_instance, which calls acquire again on each poll.   *)
(* The holder then runs prepare_database (backup, migrate), the sidecars and *)
(* `run_workers` (the job cluster) as children.                              *)
(* When the root dies without cleanup: on Windows its job object             *)
(* (_take_children_down_with_us, KILL_ON_JOB_CLOSE) ends every child with it;*)
(* elsewhere each child's root_watch.exit_with_root polls every 2 s, then    *)
(* stops its own children (5 s), SIGTERMs itself and _exit(1)s 20 s later.   *)
(* Old: the instance already running (root A plus its children).            *)
(* Launches: later double-clicks.                                            *)
(* Design = "members" is the code since 1.8.0: the root holds the exclusive  *)
(* lock on librephotos.lock (flock / msvcrt.locking) for its life; on POSIX  *)
(* every child holds a shared flock on librephotos.members.lock              *)
(* (root_watch.watch_root -> instance_lock.hold_shared), and acquire, once   *)
(* it has the main lock, try-locks the members file exclusively and lets go  *)
(* of both when a child of a dead root still holds it.                       *)
(* Design = "downgrade" is a mutation (the first draft of the fix, with a    *)
(* flock conversion that releases before it relocks): the root turns its    *)
(* exclusive lock on librephotos.lock into a shared one and the children     *)
(* share that file.                                                          *)
(* LockFile = FALSE is a mutation too (only the health check, as before      *)
(* #2316). ChildrenHoldLock = FALSE: the code before 1.8.0, only the root    *)
(* holds a lock.                                                             *)
(* late: one child the old root started just before it died, still in its    *)
(* bootstrap. LateChecksRoot = TRUE is the code since 1.8.0: watch_root      *)
(* takes the shared lock (hold_shared), then checks root_alive at once and   *)
(* exits when the root is gone, before the child does anything; FALSE is a   *)
(* mutation, the first look only on the root-watch thread, while the child   *)
(* already works.                                                            *)
EXTENDS Naturals
CONSTANTS Launches, Platform, LockFile, ChildrenHoldLock, Design, LateChecksRoot
VARIABLES rootAlive, childrenAlive, ex, sh, st, late
vars == <<rootAlive, childrenAlive, ex, sh, st, late>>
others == <<rootAlive, childrenAlive, ex, sh, st>>
None == "none"
Old == "old"

TypeOK == /\ rootAlive \in BOOLEAN /\ childrenAlive \in BOOLEAN
          /\ ex \in Launches \cup {None, Old}
          /\ sh \subseteq Launches \cup {Old}
          /\ st \in [Launches -> {"idle", "taken", "converting", "locked",
                                  "migrating", "serving", "waiting", "dead"}]
          /\ late \in {"pending", "holding", "gone"}

Init == /\ rootAlive = TRUE /\ childrenAlive = TRUE
        /\ ex = (IF Design = "members" THEN Old ELSE None)
        /\ sh = (IF Design = "members" THEN {} ELSE {Old})
        /\ st = [l \in Launches |-> "idle"]
        /\ late = "pending"

(* The old instance's children hold their shared lock (POSIX only; on       *)
(* Windows they die with the root).                                         *)
OldChildrenHold == /\ ChildrenHoldLock /\ Platform = "posix"
                   /\ (childrenAlive \/ late = "holding")

(* An exclusive try-lock of librephotos.lock succeeds.                       *)
MainFree == /\ ex = None /\ sh = {}
            /\ (Design = "members" \/ ~OldChildrenHold)

(* Task Manager / Force Quit / a crash of the root process only.             *)
KillRoot == /\ rootAlive /\ rootAlive' = FALSE
            /\ ex' = (IF ex = Old THEN None ELSE ex)
            /\ sh' = sh \ {Old}
            /\ childrenAlive' = (childrenAlive /\ Platform # "windows")
            /\ UNCHANGED st

(* root_watch.exit_with_root in each child notices and exits.                *)
ChildrenExit == /\ ~rootAlive /\ childrenAlive /\ childrenAlive' = FALSE
                /\ UNCHANGED <<rootAlive, ex, sh, st>>

(* instance_lock.acquire, first from run_server, then from each poll of     *)
(* _wait_for_other_instance; without the lock file only _already_running,   *)
(* which a starting or a dead root does not answer.                          *)
Launch(l) ==
  /\ st[l] \in {"idle", "waiting"}
  /\ IF ~LockFile
     THEN st' = [st EXCEPT ![l] = "locked"] /\ UNCHANGED ex
     ELSE IF MainFree THEN ex' = l /\ st' = [st EXCEPT ![l] = "taken"]
          ELSE st' = [st EXCEPT ![l] = "waiting"] /\ UNCHANGED ex
  /\ UNCHANGED <<rootAlive, childrenAlive, sh>>

(* "members": the exclusive try-lock of librephotos.members.lock, released  *)
(* at once; when it fails, acquire closes the main lock too and returns None.*)
CheckMembers(l) ==
  /\ Design = "members" /\ st[l] = "taken"
  /\ IF OldChildrenHold
     THEN ex' = (IF ex = l THEN None ELSE ex) /\ st' = [st EXCEPT ![l] = "waiting"]
     ELSE st' = [st EXCEPT ![l] = "locked"] /\ UNCHANGED ex
  /\ UNCHANGED <<rootAlive, childrenAlive, sh>>

(* "downgrade": flock(LOCK_SH) on the held exclusive lock drops it first ... *)
DropEx(l) == /\ Design = "downgrade" /\ st[l] = "taken" /\ ex = l
             /\ ex' = None /\ st' = [st EXCEPT ![l] = "converting"]
             /\ UNCHANGED <<rootAlive, childrenAlive, sh>>

(* ... then takes the shared one, which fails only while someone holds it   *)
(* exclusively (share_lock's result is checked).                              *)
Share(l) == /\ Design = "downgrade" /\ st[l] = "converting"
            /\ IF ex = None
               THEN sh' = sh \cup {l} /\ st' = [st EXCEPT ![l] = "locked"]
               ELSE UNCHANGED sh /\ st' = [st EXCEPT ![l] = "waiting"]
            /\ UNCHANGED <<rootAlive, childrenAlive, ex>>

(* prepare_database: backup_database and migrate, in children of l.          *)
Migrate(l) == /\ st[l] = "locked" /\ st' = [st EXCEPT ![l] = "migrating"]
              /\ UNCHANGED <<rootAlive, childrenAlive, ex, sh>>
(* check_sidecar_ports, STARTUP_COMMANDS, the job cluster, the server.       *)
Serve(l) == /\ st[l] = "migrating" /\ st' = [st EXCEPT ![l] = "serving"]
            /\ UNCHANGED <<rootAlive, childrenAlive, ex, sh>>
DieLaunch(l) == /\ st[l] \in {"taken", "converting", "locked", "migrating", "serving"}
                /\ st' = [st EXCEPT ![l] = "dead"]
                /\ ex' = (IF ex = l THEN None ELSE ex)
                /\ sh' = sh \ {l}
                /\ UNCHANGED <<rootAlive, childrenAlive>>

(* The late child reaches watch_root: hold_shared, then (with              *)
(* LateChecksRoot) root_alive before anything else.                          *)
LateJoin == /\ Platform = "posix" /\ ChildrenHoldLock /\ late = "pending"
            /\ late' = IF LateChecksRoot /\ ~rootAlive THEN "gone" ELSE "holding"
            /\ UNCHANGED others
(* Its root-watch thread finds the root gone and the child exits.            *)
LateExit == /\ late = "holding" /\ ~rootAlive /\ late' = "gone"
            /\ UNCHANGED others

Next == LateJoin \/ LateExit
        \/ ((KillRoot \/ ChildrenExit
             \/ \E l \in Launches : Launch(l) \/ CheckMembers(l) \/ DropEx(l) \/ Share(l)
                                    \/ Migrate(l) \/ Serve(l) \/ DieLaunch(l))
            /\ UNCHANGED late)
Spec == Init /\ [][Next]_vars

Working(l) == st[l] \in {"migrating", "serving"}
(* Nothing migrates or serves the data folder while another instance's      *)
(* processes still write to it.                                              *)
OneInstance ==
  /\ \A l \in Launches : Working(l) => ~rootAlive /\ ~childrenAlive /\ late # "holding"
  /\ \A l, m \in Launches : (Working(l) /\ Working(m)) => l = m
=============================================================================
