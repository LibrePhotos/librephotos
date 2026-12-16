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
(* Each rename goes through rename_when_free: a PermissionError (a virus     *)
(* scanner or a closing process holding a file) is tried again, up to Tries  *)
(* attempts in all, then apply_swap undoes the renames done so far, each     *)
(* undo also tried up to UndoTries times, and _swap_or_restore starts the    *)
(* release in the program folder again. Lock models one such hold: it starts *)
(* at any moment and fails the next 1..LockLen attempts.                     *)
EXTENDS Naturals, Sequences
CONSTANTS HadRollback, Recover, Kills, Tries, UndoTries, LockLen
VARIABLES folder, step, pc, tries, lockLeft, lockUsed, gaveUp, running
vars == <<folder, step, pc, tries, lockLeft, lockUsed, gaveUp, running>>
Rel == {"none", "old", "new", "older"}
Names == {"current", "rollback", "superseded", "staged"}

Moves == IF HadRollback
         THEN << <<"rollback", "superseded">>, <<"current", "rollback">>,
                 <<"staged", "current">> >>
         ELSE << <<"current", "rollback">>, <<"staged", "current">> >>

Move(f, from, to) == [f EXCEPT ![to] = f[from], ![from] = "none"]

TypeOK == /\ folder \in [Names -> Rel] /\ step \in 0..Len(Moves)
          /\ pc \in {"swap", "undo", "launch", "killed", "done"}
          /\ tries \in 0..Tries /\ lockLeft \in 0..LockLen
          /\ lockUsed \in BOOLEAN /\ gaveUp \in BOOLEAN /\ running \in Rel

Init == /\ folder = [n \in Names |->
                       CASE n = "current" -> "old" [] n = "staged" -> "new"
                         [] n = "rollback" -> (IF HadRollback THEN "older" ELSE "none")
                         [] OTHER -> "none"]
        /\ step = 1 /\ pc = "swap" /\ tries = 0 /\ lockLeft = 0
        /\ lockUsed = FALSE /\ gaveUp = FALSE /\ running = "none"

(* Something holds a file in a folder being renamed.                        *)
Lock == /\ ~lockUsed /\ pc \in {"swap", "undo"}
        /\ \E n \in 1..LockLen : lockLeft' = n
        /\ lockUsed' = TRUE
        /\ UNCHANGED <<folder, step, pc, tries, gaveUp, running>>

(* rename_when_free in the loop of apply_swap: a failed attempt waits and    *)
(* tries again; the last one raises and the undo begins.                     *)
Rename == /\ pc = "swap"
          /\ IF lockLeft > 0
             THEN /\ lockLeft' = lockLeft - 1
                  /\ IF tries + 1 >= Tries
                     THEN /\ pc' = "undo" /\ step' = step - 1 /\ tries' = 0
                          /\ gaveUp' = TRUE
                     ELSE /\ tries' = tries + 1 /\ UNCHANGED <<pc, step, gaveUp>>
                  /\ UNCHANGED folder
             ELSE /\ folder' = Move(folder, Moves[step][1], Moves[step][2])
                  /\ tries' = 0
                  /\ IF step = Len(Moves)
                     THEN pc' = "launch" /\ UNCHANGED step
                     ELSE step' = step + 1 /\ UNCHANGED pc
                  /\ UNCHANGED <<lockLeft, gaveUp>>
          /\ UNCHANGED <<lockUsed, running>>

(* apply_swap's except branch: each rename done so far is reversed through   *)
(* rename_when_free; one that still fails is logged and the next one tried.  *)
Undo == /\ pc = "undo"
        /\ IF step = 0
           THEN pc' = "launch" /\ UNCHANGED <<folder, step, tries, lockLeft>>
           ELSE IF lockLeft > 0
                THEN /\ lockLeft' = lockLeft - 1
                     /\ IF tries + 1 >= UndoTries
                        THEN step' = step - 1 /\ tries' = 0
                        ELSE tries' = tries + 1 /\ UNCHANGED step
                     /\ UNCHANGED <<folder, pc>>
                ELSE /\ folder' = Move(folder, Moves[step][2], Moves[step][1])
                     /\ step' = step - 1 /\ tries' = 0
                     /\ UNCHANGED <<pc, lockLeft>>
        /\ UNCHANGED <<lockUsed, gaveUp, running>>

(* launch_release(request.old_dir): the new release after a swap, the old    *)
(* one after _swap_or_restore caught the failure.                            *)
Launch == /\ pc = "launch" /\ running' = folder["current"] /\ pc' = "done"
          /\ UNCHANGED <<folder, step, tries, lockLeft, lockUsed, gaveUp>>

Kill == /\ Kills /\ pc \in {"swap", "undo", "launch"} /\ pc' = "killed"
        /\ UNCHANGED <<folder, step, tries, lockLeft, lockUsed, gaveUp, running>>

(* The user starts LibrePhotos again from the program folder.                *)
UserStarts ==
  /\ pc = "killed" /\ running = "none"
  /\ IF folder["current"] # "none"
     THEN running' = folder["current"] /\ UNCHANGED folder
     ELSE IF Recover /\ folder["rollback"] # "none"
          THEN /\ folder' = Move(folder, "rollback", "current")
               /\ running' = folder["rollback"]
          ELSE UNCHANGED <<folder, running>>
  /\ pc' = "done" /\ UNCHANGED <<step, tries, lockLeft, lockUsed, gaveUp>>

Next == Lock \/ Rename \/ Undo \/ Launch \/ Kill \/ UserStarts
Spec == Init /\ [][Next]_vars

(* Once nothing runs the swap any more, starting LibrePhotos starts a release.*)
StartsARelease == pc = "done" => running # "none"

(* A hold shorter than the wait does not fail the update.                    *)
UpdatesDespiteLock == pc = "done" => running = "new"

(* After giving up, the release that ran before runs again.                  *)
GaveUpRunsOld == (pc = "done" /\ gaveUp) => running = "old"
=============================================================================
