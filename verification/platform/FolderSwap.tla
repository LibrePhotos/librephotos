----------------------------- MODULE FolderSwap -----------------------------
(* librephotos/updater.py _finish -> _swap_or_restore -> apply_swap:         *)
(*   [rollback -> rollback.superseded-<stamp>]   when librephotos-old exists *)
(*   current  -> rollback                        (librephotos -> -old)       *)
(*   staged   -> current                         (-1.5.0 -> librephotos)     *)
(* then launch_release(current). The finisher is a process of its own        *)
(* (start_finisher, outside the job object): logging off, a shutdown or a    *)
(* crash ends it between two renames. The user starts LibrePhotos from the   *)
(* program folder's binary (Start menu, Dock, the zip's folder).             *)
(* Recover = TRUE models a launch that, finding no program folder but        *)
(* librephotos-old next to it, renames it back first (needs a launcher that  *)
(* lives outside the swapped folder).                                        *)
EXTENDS Naturals
CONSTANTS HadRollback, Recover
VARIABLES current, rollback, superseded, staged, pc, running
vars == <<current, rollback, superseded, staged, pc, running>>
Rel == {"none", "old", "new", "older"}

TypeOK == /\ current \in Rel /\ rollback \in Rel /\ superseded \in Rel
          /\ staged \in Rel /\ pc \in {"r0", "r1", "r2", "launch", "killed", "done"}
          /\ running \in Rel

Init == /\ current = "old" /\ staged = "new" /\ superseded = "none"
        /\ rollback = (IF HadRollback THEN "older" ELSE "none")
        /\ pc = (IF HadRollback THEN "r0" ELSE "r1") /\ running = "none"

R0 == /\ pc = "r0" /\ superseded' = rollback /\ rollback' = "none" /\ pc' = "r1"
      /\ UNCHANGED <<current, staged, running>>
R1 == /\ pc = "r1" /\ rollback' = current /\ current' = "none" /\ pc' = "r2"
      /\ UNCHANGED <<superseded, staged, running>>
R2 == /\ pc = "r2" /\ current' = staged /\ staged' = "none" /\ pc' = "launch"
      /\ UNCHANGED <<superseded, rollback, running>>
Launch == /\ pc = "launch" /\ running' = current /\ pc' = "done"
          /\ UNCHANGED <<current, rollback, superseded, staged>>
Kill == /\ pc \in {"r0", "r1", "r2", "launch"} /\ pc' = "killed"
        /\ UNCHANGED <<current, rollback, superseded, staged, running>>

(* The user starts LibrePhotos again from the program folder.                *)
UserStarts ==
  /\ pc = "killed" /\ running = "none"
  /\ IF current # "none" THEN running' = current /\ UNCHANGED <<current, rollback>>
     ELSE IF Recover /\ rollback # "none"
          THEN current' = rollback /\ rollback' = "none" /\ running' = rollback
          ELSE UNCHANGED <<current, rollback, running>>
  /\ pc' = "done" /\ UNCHANGED <<superseded, staged>>

Next == R0 \/ R1 \/ R2 \/ Launch \/ Kill \/ UserStarts
Spec == Init /\ [][Next]_vars

(* Once nothing runs the swap any more, starting LibrePhotos starts a release.*)
StartsARelease == pc = "done" => running # "none"
=============================================================================
