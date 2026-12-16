---------------------------- MODULE ClusterFeed ----------------------------
(* The Places map's clusters of a large library against the reloads that     *)
(* change its points (apps/desktop/src/library/map/clusterFeed.ts).          *)
(*  Change  the live store delivers new points: want() keeps the newest,     *)
(*          and starts a build if none runs                                  *)
(*  Slice   clusterPointsInSlices works for 8 ms and yields to other tasks   *)
(*  Done    show(clusters); build again if newer points came meanwhile       *)
(* The versions go round, so changes never stop coming.                      *)
(* CancelOnChange = TRUE drops the build under way at every change;          *)
(* Rerun = FALSE forgets the points that came during a build.                *)
EXTENDS Naturals
CONSTANTS Versions, Slices, CancelOnChange, Rerun

VARIABLES newest, job, step, shown
vars == <<newest, job, step, shown>>

None == 0

TypeOK == /\ newest \in 1..Versions /\ job \in 0..Versions
          /\ step \in 0..Slices /\ shown \in 0..Versions

Init == newest = 1 /\ job = 1 /\ step = 0 /\ shown = None

Change == LET v == (newest % Versions) + 1 IN
          /\ newest' = v
          /\ IF CancelOnChange \/ job = None
               THEN job' = v /\ step' = 0
               ELSE UNCHANGED <<job, step>>
          /\ UNCHANGED shown

Slice == /\ job # None /\ step < Slices
         /\ step' = step + 1
         /\ UNCHANGED <<newest, job, shown>>

Done == /\ job # None /\ step = Slices
        /\ shown' = job
        /\ job' = IF Rerun /\ newest # job THEN newest ELSE None
        /\ step' = 0
        /\ UNCHANGED newest

Next == Change \/ Slice \/ Done
Spec == Init /\ [][Next]_vars /\ WF_vars(Slice) /\ WF_vars(Done)

ShownIsCurrent == job = None => shown = newest
SomethingShows == <>(shown # None)
=============================================================================
