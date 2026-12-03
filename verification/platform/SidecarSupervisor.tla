------------------------- MODULE SidecarSupervisor --------------------------
(* One sidecar (image captioning, say) of one host: its processes, its       *)
(* switch in the site settings, the per-minute watchdog and an admin at the  *)
(* Services page. apps/backend/api/runtime/supervisor.py                     *)
(*  Boot     : the entrypoint's start_service all: start_services, only when *)
(*             is_service_enabled.                                           *)
(*  WCheck   : check_services -> check_service in the workers' supervisor:   *)
(*             the switch through this process's copy (feature_enabled, up   *)
(*             to CACHE_SECONDS old), then the health probe and the process  *)
(*             list. WATCHDOG_ACTIONS: off and a process -> stop; on and     *)
(*             nothing, or a hung process -> stop, then start.               *)
(*             A start waits for its process to answer and the patient     *)
(*             probe outlasts a load, so a process that still loads is     *)
(*             waited for (the guard), not judged.                         *)
(*             One run at a time holds the sidecar's lease: SidecarLease in  *)
(*             ../scanning.                                                  *)
(*  WStop, WStart : stop_service ends every process of the sidecar;          *)
(*             start_service asks is_service_enabled again (_refused_start)  *)
(*             and starts one when none answers.                             *)
(*  AStart, AStop : ServiceViewSet.start / stop in the web process, without  *)
(*             the watchdog's lease.                                         *)
(*  Bind     : the new process listens on the sidecar's port, or exits       *)
(*             because another one does (service/_wsgi_server.py, no         *)
(*             SO_REUSEPORT; PortExclusive = FALSE is that mutation).        *)
(*  Crash, Hang : the process dies, or never answers again.                  *)
(* The replicas of the face service (sidecar_scaler.py) go through the same  *)
(* steps with a port and a lease of their own.                               *)
(* StopsOff = FALSE: the watchdog leaves a switched-off sidecar alone.       *)
(* RestartsHung = FALSE: a running process counts as healthy.                *)
EXTENDS Naturals, FiniteSets
CONSTANTS Slots, MaxToggles, MaxFaults, MaxClicks, PortExclusive, StopsOff,
          RestartsHung
VARIABLES proc, on, seen, wpc, booted, toggles, faults, clicks
vars == <<proc, on, seen, wpc, booted, toggles, faults, clicks>>

TypeOK == /\ proc \in [Slots -> {"none", "loading", "serving", "hung"}]
          /\ on \in BOOLEAN /\ seen \in BOOLEAN /\ booted \in BOOLEAN
          /\ wpc \in {"idle", "stop", "stopstart", "start"}
          /\ toggles \in 0..MaxToggles /\ faults \in 0..MaxFaults
          /\ clicks \in 0..MaxClicks

Init == /\ proc = [s \in Slots |-> "none"] /\ on \in BOOLEAN /\ seen = on
        /\ wpc = "idle" /\ booted = FALSE /\ toggles = 0 /\ faults = 0 /\ clicks = 0

Up == \E s \in Slots : proc[s] = "serving"
Running == \E s \in Slots : proc[s] # "none"
Spawn == \E s \in Slots : proc[s] = "none" /\ proc' = [proc EXCEPT ![s] = "loading"]
StartUnlessUp == IF Up \/ ~\E s \in Slots : proc[s] = "none" THEN UNCHANGED proc ELSE Spawn

Boot == /\ ~booted /\ booted' = TRUE
        /\ IF on THEN StartUnlessUp ELSE UNCHANGED proc
        /\ UNCHANGED <<on, seen, wpc, toggles, faults, clicks>>

Toggle == /\ toggles < MaxToggles /\ toggles' = toggles + 1 /\ on' = ~on
          /\ UNCHANGED <<proc, seen, wpc, booted, faults, clicks>>
Refresh == /\ seen # on /\ seen' = on
           /\ UNCHANGED <<proc, on, wpc, booted, toggles, faults, clicks>>

WCheck ==
  /\ booted /\ wpc = "idle"
  /\ seen => \A s \in Slots : proc[s] # "loading"
  /\ wpc' = CASE ~seen -> IF Running /\ StopsOff THEN "stop" ELSE "idle"
              [] Up -> "idle"
              [] ~Running -> "stopstart"
              [] OTHER -> IF RestartsHung THEN "stopstart" ELSE "idle"
  /\ UNCHANGED <<proc, on, seen, booted, toggles, faults, clicks>>
WStop == /\ wpc \in {"stop", "stopstart"} /\ proc' = [s \in Slots |-> "none"]
         /\ wpc' = IF wpc = "stopstart" THEN "start" ELSE "idle"
         /\ UNCHANGED <<on, seen, booted, toggles, faults, clicks>>
WStart == /\ wpc = "start" /\ wpc' = "idle"
          /\ IF seen THEN StartUnlessUp ELSE UNCHANGED proc
          /\ UNCHANGED <<on, seen, booted, toggles, faults, clicks>>

AStart == /\ booted /\ clicks < MaxClicks /\ clicks' = clicks + 1
          /\ IF on THEN StartUnlessUp ELSE UNCHANGED proc
          /\ UNCHANGED <<on, seen, wpc, booted, toggles, faults>>
AStop == /\ booted /\ clicks < MaxClicks /\ clicks' = clicks + 1
         /\ proc' = [s \in Slots |-> "none"]
         /\ UNCHANGED <<on, seen, wpc, booted, toggles, faults>>

Bind(s) ==
  /\ proc[s] = "loading"
  /\ proc' = [proc EXCEPT ![s] =
       IF PortExclusive /\ \E o \in Slots \ {s} : proc[o] \in {"serving", "hung"}
       THEN "none" ELSE "serving"]
  /\ UNCHANGED <<on, seen, wpc, booted, toggles, faults, clicks>>
Fault(s) ==
  /\ faults < MaxFaults /\ proc[s] \in {"loading", "serving"}
  /\ faults' = faults + 1
  /\ \E to \in {"none", "hung"} :
       /\ to = "hung" => proc[s] = "serving"
       /\ proc' = [proc EXCEPT ![s] = to]
  /\ UNCHANGED <<on, seen, wpc, booted, toggles, clicks>>

Watchdog == WCheck \/ WStop \/ WStart
Next == \/ Boot \/ Toggle \/ Refresh \/ Watchdog \/ AStart \/ AStop
        \/ \E s \in Slots : Bind(s) \/ Fault(s)
Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Boot) /\ WF_vars(Refresh)
        /\ WF_vars(WCheck) /\ WF_vars(WStop) /\ WF_vars(WStart)
        /\ \A s \in Slots : WF_vars(Bind(s))

(* One process serves the port, however many were started.                   *)
OneServes == Cardinality({s \in Slots : proc[s] = "serving"}) <= 1
(* Once nobody switches, clicks or crashes any more, the sidecar runs when   *)
(* its switch is on and not when it is off.                                  *)
FollowsSwitch == <>[](on = Up /\ (~on => ~Running))
=============================================================================
