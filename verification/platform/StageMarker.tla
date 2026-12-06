---------------------------- MODULE StageMarker ----------------------------
(* api/updates/stage.py stage_release, then a kill and a later try.          *)
(* Windows layout (marker_inside): the marker is written into the unpacked   *)
(* program, then program.rename(staged). macOS layout: program.rename(staged)*)
(* first, then the marker beside it (layout.marker(staged)), up to 1.7.x.    *)
(* A later try (the admin's Download again, or `state()` after a restart):   *)
(*   is_staged(staged) -> ready; elif staged.exists() -> folder_in_the_way;  *)
(*   else download/verify/unpack again into <name>-<v>.partial.              *)
(* Fix = TRUE: the code since 1.8.0, on macOS the marker is written before *)
(* the rename (and removed again when the rename fails).                     *)
EXTENDS Naturals
CONSTANTS MarkerInside, Fix, MaxTries
VARIABLES pc, unpacked, innerMarker, staged, outerMarker, tries, result
vars == <<pc, unpacked, innerMarker, staged, outerMarker, tries, result>>

TypeOK == /\ pc \in {"idle", "unpacked", "marked", "renamed", "done"}
          /\ unpacked \in BOOLEAN /\ innerMarker \in BOOLEAN
          /\ staged \in BOOLEAN /\ outerMarker \in BOOLEAN
          /\ tries \in 0..MaxTries /\ result \in {"none", "ready", "in_the_way"}

Init == /\ pc = "idle" /\ unpacked = FALSE /\ innerMarker = FALSE
        /\ staged = FALSE /\ outerMarker = FALSE /\ tries = 0 /\ result = "none"

IsStaged == staged /\ (IF MarkerInside THEN innerMarker ELSE outerMarker)
MarkerFirst == MarkerInside \/ Fix

(* stage_release's first checks, then download, verify and _unpack.         *)
Try == /\ pc = "idle" /\ tries < MaxTries /\ tries' = tries + 1
       /\ IF IsStaged THEN result' = "ready" /\ pc' = "done"
               /\ UNCHANGED <<unpacked, innerMarker>>
          ELSE IF staged THEN result' = "in_the_way" /\ pc' = "idle"
               /\ UNCHANGED <<unpacked, innerMarker>>
          ELSE /\ pc' = "unpacked" /\ unpacked' = TRUE /\ innerMarker' = FALSE
               /\ result' = "none"
       /\ UNCHANGED <<staged, outerMarker>>

WriteMarkerFirst == /\ pc = "unpacked" /\ MarkerFirst
                    /\ IF MarkerInside THEN innerMarker' = TRUE /\ UNCHANGED outerMarker
                       ELSE outerMarker' = TRUE /\ UNCHANGED innerMarker
                    /\ pc' = "marked" /\ UNCHANGED <<unpacked, staged, tries, result>>

(* program.rename(staged): the unpacked program (and an inner marker) moves. *)
Rename == /\ \/ pc = "marked"
             \/ pc = "unpacked" /\ ~MarkerFirst
          /\ staged' = TRUE /\ unpacked' = FALSE
          /\ pc' = IF MarkerFirst THEN "done" ELSE "renamed"
          /\ result' = IF MarkerFirst THEN "ready" ELSE result
          /\ UNCHANGED <<innerMarker, outerMarker, tries>>

WriteMarkerAfter == /\ pc = "renamed" /\ outerMarker' = TRUE /\ pc' = "done"
                    /\ result' = "ready"
                    /\ UNCHANGED <<unpacked, innerMarker, staged, tries>>

(* The app is quit, crashes or the machine sleeps for good mid-way.          *)
Kill == /\ pc \in {"unpacked", "marked", "renamed"} /\ pc' = "idle"
        /\ UNCHANGED <<unpacked, innerMarker, staged, outerMarker, tries, result>>

Next == Try \/ WriteMarkerFirst \/ Rename \/ WriteMarkerAfter \/ Kill
Spec == Init /\ [][Next]_vars

(* A later try never meets a folder the updater made but cannot use.         *)
NeverInTheWay == result # "in_the_way"
=============================================================================
