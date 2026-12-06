---------------------------- MODULE ReplicaScale ----------------------------
(* The extra replicas of the face service on one host, as the per-lane      *)
(* scaler starts and retires them. apps/backend/api/runtime                  *)
(*  Round   : sidecar_scaler.ReplicaScaler.scale, every scale_seconds: one   *)
(*            sweep (supervisor.replica_processes -> sidecar_processes, which *)
(*            reads the command line only of processes whose name is an      *)
(*            interpreter, a librephotos-* link or the binary's own name),   *)
(*            then start_replicas for each wanted replica the sweep missed   *)
(*            and stop_replica for each one it found that is not wanted.     *)
(*            A start for a replica whose process still runs unseen makes a  *)
(*            second process that cannot take the port and exits.           *)
(*  Bind    : the started process parses its command line                    *)
(*            (librephotos/standalone.py build_parser for the binary,        *)
(*            service/_common.replica_index for python) and serves the       *)
(*            replica's port, or exits with code 2 when the binary does not  *)
(*            take --replica.                                                *)
(*  Crash   : a replica process dies.                                        *)
(*  Demand  : heavy tasks queued or finished (parallel.heavy_demand).        *)
(* renamed : the binary runs under a name of the user's choosing, fixed for  *)
(* the whole run.                                                            *)
(* AcceptsReplica = FALSE: the binary before 1.8.0, whose service command    *)
(* knew no --replica.                                                        *)
(* SweepSeesAll = FALSE: a sweep that filters on the usual names only and    *)
(* misses a renamed binary.                                                  *)
EXTENDS Naturals
CONSTANTS Indices, MaxDemand, MaxChanges, MaxFaults, AcceptsReplica,
          SweepSeesAll
VARIABLES proc, demand, renamed, changes, faults
vars == <<proc, demand, renamed, changes, faults>>

TypeOK == /\ proc \in [Indices -> {"none", "loading", "serving"}]
          /\ demand \in 0..MaxDemand /\ renamed \in BOOLEAN
          /\ changes \in 0..MaxChanges /\ faults \in 0..MaxFaults

Init == /\ proc = [i \in Indices |-> "none"] /\ demand \in 0..MaxDemand
        /\ renamed \in BOOLEAN /\ changes = 0 /\ faults = 0

Wanted(i) == i <= demand
Seen(i) == proc[i] # "none" /\ (SweepSeesAll \/ ~renamed)

Round ==
  /\ proc' = [i \in Indices |->
       CASE Wanted(i) /\ proc[i] = "none" -> "loading"
         [] ~Wanted(i) /\ Seen(i) -> "none"
         [] OTHER -> proc[i]]
  /\ UNCHANGED <<demand, renamed, changes, faults>>

Bind(i) ==
  /\ proc[i] = "loading"
  /\ proc' = [proc EXCEPT ![i] = IF AcceptsReplica THEN "serving" ELSE "none"]
  /\ UNCHANGED <<demand, renamed, changes, faults>>

Crash(i) ==
  /\ faults < MaxFaults /\ proc[i] # "none"
  /\ faults' = faults + 1 /\ proc' = [proc EXCEPT ![i] = "none"]
  /\ UNCHANGED <<demand, renamed, changes>>

Demand ==
  /\ changes < MaxChanges /\ changes' = changes + 1
  /\ demand' \in (0..MaxDemand) \ {demand}
  /\ UNCHANGED <<proc, renamed, faults>>

Next == Round \/ Demand \/ \E i \in Indices : Bind(i) \/ Crash(i)
Spec == /\ Init /\ [][Next]_vars /\ WF_vars(Round)
        /\ \A i \in Indices : WF_vars(Bind(i))

(* Once the demand holds still, every wanted replica serves and the sweep    *)
(* sees it. A replica that serves unseen does not count: every round starts  *)
(* a second process for it, which loads the model and exits on the taken     *)
(* port.                                                                     *)
Serving(i) == proc[i] = "serving" /\ Seen(i)
ServesDemand == <>[](\A i \in Indices : Wanted(i) => Serving(i))
(* Once the demand holds still, no unwanted replica is left running.         *)
RetiresIdle == <>[](\A i \in Indices : ~Wanted(i) => proc[i] = "none")
=============================================================================
