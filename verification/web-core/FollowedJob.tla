------------------------------ MODULE FollowedJob ------------------------------
(***************************************************************************)
(* A job the tab started and follows, one per kind                          *)
(* (apps/frontend/src/api_client/jobs/followedJobs.ts), seen by several     *)
(* components (useApplyDateRules, useWriteMetadataToFiles; each calls       *)
(* useFollowedJob -> useFollowJob). The trigger goes through startJob: a    *)
(* new job, or a 409 job_already_running that names the job already        *)
(* running (another tab's click, say), which is followed instead            *)
(* (startJob.ts:61-79). The mutation's onSuccess runs even after its       *)
(* component unmounted (useMutation-level callbacks belong to the           *)
(* Mutation). While a component is mounted the job is looked up            *)
(* (findOwnJob) and polled (jobKeys.detail); the effects of useFollowJob    *)
(* report the end, or the loss of a job removed meanwhile, once per page    *)
(* load (the module-level `settled` set, useFollowJob.ts:73-79), and        *)
(* release the follow.                                                     *)
(*                                                                         *)
(* SettleOnce: FALSE is a mutation -- no `settled` set.                    *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Comps, SettleOnce

VARIABLES mounted, trigger, followed, job, seen, settled, reports

vars == <<mounted, trigger, followed, job, seen, settled, reports>>

TypeOK ==
  /\ mounted \in [Comps -> BOOLEAN]
  /\ trigger \in {"idle", "sent", "answered", "done"}
  /\ followed \in BOOLEAN
  /\ job \in {"none", "running", "finished", "removed"}
  /\ seen \in {"none", "running", "finished", "gone"}
  /\ settled \in BOOLEAN
  /\ reports \in 0..3

Init ==
  /\ mounted = [c \in Comps |-> FALSE]
  /\ trigger = "idle"
  /\ followed = FALSE
  /\ job \in {"none", "running"}
  /\ seen = "none"
  /\ settled = FALSE
  /\ reports = 0

Mount(c) ==
  /\ ~mounted[c]
  /\ mounted' = [mounted EXCEPT ![c] = TRUE]
  /\ UNCHANGED <<trigger, followed, job, seen, settled, reports>>

Unmount(c) ==
  /\ mounted[c]
  /\ mounted' = [mounted EXCEPT ![c] = FALSE]
  /\ UNCHANGED <<trigger, followed, job, seen, settled, reports>>

(* useApplyDateRules start(): the button is off while `running`. *)
Start(c) ==
  /\ mounted[c] /\ trigger = "idle" /\ ~followed
  /\ trigger' = "sent"
  /\ UNCHANGED <<mounted, followed, job, seen, settled, reports>>

(* The job trigger view: a new job, or 409 job_already_running with its id. *)
Server_trigger ==
  /\ trigger = "sent"
  /\ trigger' = "answered"
  /\ job' = IF job = "none" THEN "running" ELSE job
  /\ UNCHANGED <<mounted, followed, seen, settled, reports>>

(* startJob resolves (alreadyRunning or not), onSuccess: followedJobs.follow. *)
Mutation_onSuccess ==
  /\ trigger = "answered"
  /\ trigger' = "done" /\ followed' = TRUE
  /\ UNCHANGED <<mounted, job, seen, settled, reports>>

Job_finishes ==
  /\ job = "running"
  /\ job' = "finished"
  /\ UNCHANGED <<mounted, trigger, followed, seen, settled, reports>>

(* Remove finished jobs, in this or another tab. *)
Job_removed ==
  /\ job = "finished"
  /\ job' = "removed"
  /\ UNCHANGED <<mounted, trigger, followed, seen, settled, reports>>

(* findOwnJob + the detail query's poll, while a component is mounted. *)
Poll(c) ==
  /\ mounted[c] /\ followed /\ job # "none"
  /\ seen' = CASE job = "running" -> "running"
              [] job = "finished" -> "finished"
              [] job = "removed" -> "gone"
  /\ seen' # seen
  /\ UNCHANGED <<mounted, trigger, followed, job, settled, reports>>

(* useFollowJob's effects: ended -> onEnded (release, report); lost -> onLost. *)
Effect(c) ==
  /\ mounted[c] /\ followed /\ seen \in {"finished", "gone"}
  /\ IF SettleOnce /\ settled
     THEN UNCHANGED <<followed, reports, settled>>
     ELSE /\ settled' = TRUE /\ reports' = reports + 1
          /\ followed' = IF SettleOnce THEN FALSE ELSE followed
  /\ UNCHANGED <<mounted, trigger, job, seen>>

Next ==
  \/ Server_trigger \/ Mutation_onSuccess \/ Job_finishes \/ Job_removed
  \/ \E c \in Comps : Mount(c) \/ Unmount(c) \/ Start(c) \/ Poll(c) \/ Effect(c)

Fairness ==
  /\ WF_vars(Server_trigger) /\ WF_vars(Mutation_onSuccess) /\ WF_vars(Job_finishes)
  /\ \A c \in Comps : WF_vars(Mount(c)) /\ SF_vars(Poll(c)) /\ SF_vars(Effect(c))

Spec == Init /\ [][Next]_vars /\ Fairness

(* A followed job's end (or its loss) is reported at most once. *)
ReportedAtMostOnce == reports <= 1

(* A job the tab follows, its own or the one a 409 named, is reported once *)
(* a page that shows it is open again.                                     *)
FollowedEndIsReported == [](followed => <>(reports >= 1))
=============================================================================
