---------------------------- MODULE SelfInstall ----------------------------
(* librephotos/self_install.py: the Mac app, opened on its disk image, copies *)
(* itself into Applications and opens the copy.                              *)
(*   Decide   _choose: next_step, under instance_lock.acquire                *)
(*   Agree    Place.ask: the person clicks Install or Replace                *)
(*   Copy     copy_checked: ditto into <app>-installing, then codesign       *)
(*   MoveOld  updater.apply_swap: <app> -> <app>-old                         *)
(*   MoveNew  updater.apply_swap, or swap_in: <app>-installing -> <app>      *)
(*   OpenNew  open_installed: the lock is free, open -n -a <app>             *)
(*   Eject    macos_app.eject_after_exit                                     *)
(* The person may open and quit the older LibrePhotos at any time, the Mac   *)
(* may end the program between two steps (Kill), and the app on the disk     *)
(* image can be opened again after that (Again).                             *)
EXTENDS Naturals
CONSTANTS
  HadOld,        \* an older LibrePhotos is in Applications
  HoldLock,      \* the library's lock is held from Decide to MoveNew
  CopyAside,     \* the copy is made next to the app, not in its place
  MarkFresh,     \* the copy is opened with LIBREPHOTOS_JUST_INSTALLED
  Translocated,  \* macOS runs the copy from a read-only place all the same
  MaxKills
VARIABLES app, aside, old, pc, locked, oldRuns, newRuns, mounted, opens, kills
vars == <<app, aside, old, pc, locked, oldRuns, newRuns, mounted, opens, kills>>

Steps == {"start", "ask", "copy", "half", "moveold", "movenew", "open", "eject",
          "done", "killed"}
TypeOK == /\ app \in {"none", "old", "half", "new"}
          /\ aside \in {"none", "half", "new"}
          /\ old \in {"none", "old"}
          /\ pc \in Steps
          /\ locked \in BOOLEAN /\ oldRuns \in BOOLEAN /\ newRuns \in BOOLEAN
          /\ mounted \in BOOLEAN
          /\ opens \in 0..3 /\ kills \in 0..MaxKills

Init == /\ app = (IF HadOld THEN "old" ELSE "none")
        /\ aside = "none" /\ old = "none" /\ pc = "start" /\ locked = FALSE
        /\ oldRuns = FALSE /\ newRuns = FALSE /\ mounted = TRUE
        /\ opens = 0 /\ kills = 0

Decide ==
  /\ pc = "start"
  /\ IF app = "new" THEN pc' = "open" /\ UNCHANGED locked
     ELSE IF oldRuns THEN pc' = "done" /\ UNCHANGED locked
     ELSE pc' = "ask" /\ locked' = HoldLock
  /\ UNCHANGED <<app, aside, old, oldRuns, newRuns, mounted, opens, kills>>

Agree == /\ pc = "ask" /\ pc' = "copy"
         /\ UNCHANGED <<app, aside, old, locked, oldRuns, newRuns, mounted, opens, kills>>

CopyStarts ==
  /\ pc = "copy" /\ pc' = "half"
  /\ IF CopyAside THEN aside' = "half" /\ UNCHANGED app
     ELSE app' = "half" /\ UNCHANGED aside
  /\ UNCHANGED <<old, locked, oldRuns, newRuns, mounted, opens, kills>>

CopyEnds ==
  /\ pc = "half"
  /\ IF CopyAside
     THEN /\ aside' = "new" /\ UNCHANGED app
          /\ pc' = (IF app = "none" THEN "movenew" ELSE "moveold")
     ELSE app' = "new" /\ pc' = "open" /\ UNCHANGED aside
  /\ UNCHANGED <<old, locked, oldRuns, newRuns, mounted, opens, kills>>

MoveOld == /\ pc = "moveold" /\ old' = "old" /\ app' = "none" /\ pc' = "movenew"
           /\ UNCHANGED <<aside, locked, oldRuns, newRuns, mounted, opens, kills>>

MoveNew == /\ pc = "movenew" /\ app' = aside /\ aside' = "none" /\ pc' = "open"
           /\ UNCHANGED <<old, locked, oldRuns, newRuns, mounted, opens, kills>>

(* A copy macOS runs from a read-only place looks like one that is not       *)
(* installed: without the mark it finds itself in Applications and opens     *)
(* itself again.                                                             *)
OpenNew ==
  /\ pc = "open" /\ locked' = FALSE
  /\ opens' = opens + 1
  /\ IF Translocated /\ ~MarkFresh /\ opens < 2
     THEN UNCHANGED <<pc, newRuns>>
     ELSE pc' = "eject" /\ newRuns' = TRUE
  /\ UNCHANGED <<app, aside, old, oldRuns, mounted, kills>>

Eject == /\ pc = "eject" /\ mounted' = FALSE /\ pc' = "done"
         /\ UNCHANGED <<app, aside, old, locked, oldRuns, newRuns, opens, kills>>

Kill == /\ pc \notin {"start", "done", "killed"} /\ kills < MaxKills
        /\ kills' = kills + 1 /\ pc' = "killed" /\ locked' = FALSE
        /\ UNCHANGED <<app, aside, old, oldRuns, newRuns, mounted, opens>>

Again == /\ pc = "killed" /\ mounted /\ ~newRuns /\ pc' = "start"
         /\ aside' = "none" /\ opens' = 0
         /\ UNCHANGED <<app, old, locked, oldRuns, newRuns, mounted, kills>>

(* instance_lock: the older LibrePhotos starts only with the library's lock. *)
StartOld == /\ app = "old" /\ ~oldRuns /\ ~locked /\ oldRuns' = TRUE
            /\ UNCHANGED <<app, aside, old, pc, locked, newRuns, mounted, opens, kills>>
QuitOld == /\ oldRuns /\ oldRuns' = FALSE
           /\ UNCHANGED <<app, aside, old, pc, locked, newRuns, mounted, opens, kills>>

Next == \/ Decide \/ Agree \/ CopyStarts \/ CopyEnds \/ MoveOld \/ MoveNew
        \/ OpenNew \/ Eject \/ Kill \/ Again \/ StartOld \/ QuitOld
Spec == Init /\ [][Next]_vars

(* Applications never holds a half-copied LibrePhotos that could be opened.  *)
NeverHalf == app # "half"
(* The older LibrePhotos is never moved away while it runs.                  *)
OldIsClosed == oldRuns => app = "old"
(* Wherever it stops, there is a LibrePhotos to open: in Applications or     *)
(* still on the disk image.                                                  *)
SomethingToOpen == app \in {"old", "new"} \/ mounted
(* Replacing keeps the older one as the way back.                            *)
OldIsKept == HadOld => (app = "old" \/ old = "old")
(* The installed copy is opened once, not over and over.                     *)
OpensOnce == opens <= 1
=============================================================================
