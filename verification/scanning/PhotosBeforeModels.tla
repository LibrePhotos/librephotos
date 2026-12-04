------------------------- MODULE PhotosBeforeModels -------------------------
(* The first scan of a new installation and the download of the models the   *)
(* recognition needs (about 990 MB), on Workers workers.                     *)
(*  Init      : the setup's settings step has queued Download Models         *)
(*              (start_model_download, apps/backend/api/runtime/ml_models.py)*)
(*  AskScan   : _start_photo_scan (api/views/scan_triggers.py). Design       *)
(*              "parallel" queues the scan on its own. "after", the code     *)
(*              before 1.8.0, chains it behind a second Download Models.     *)
(*  Run       : a worker takes a queued job; the download was queued first.  *)
(*  EndLoad   : download_models ends: the models are there when the internet *)
(*              was. The second one waits for the first on the file lock.    *)
(*  EndScan   : queue_scan_followups -> _queue_followup_jobs: while models   *)
(*              are missing the recognition is chained behind a Download     *)
(*              Models (missing_models_prerequisites). Chained = FALSE: it   *)
(*              is queued on its own.                                        *)
(*  Release   : the prerequisite ended, however it ended.                    *)
(*  EndRec    : the recognition ends; it did something only with the models. *)
(*  Online    : the internet comes back.                                     *)
(*  Retry     : Try again on the search page: start_recognition              *)
(*              (api/jobs/preparation.py).                                   *)
(* Endless = TRUE: a download need not end, so nothing the user waits for    *)
(* may stand behind it.                                                      *)
(* Left out: the scan's groups (GroupRace) and killed workers (QueueLease).  *)
EXTENDS Naturals, FiniteSets
CONSTANTS Workers, Design, Chained, Endless
Jobs == {"load", "second", "scan", "rec"}
Loads == {"load", "second"}
VARIABLES job, models, online, found
vars == <<job, models, online, found>>

States == {"none", "waiting", "queued", "running", "ended"}
TypeOK == /\ job \in [Jobs -> States] /\ models \in BOOLEAN
          /\ online \in BOOLEAN /\ found \in BOOLEAN

Init == /\ job = [j \in Jobs |-> IF j = "load" THEN "queued" ELSE "none"]
        /\ models = FALSE /\ online \in BOOLEAN /\ found = FALSE

Busy == Cardinality({j \in Jobs : job[j] = "running"})
AskScan == /\ job["scan"] = "none"
           /\ job' = IF Design = "after" /\ ~models
                     THEN [job EXCEPT !["second"] = "queued", !["scan"] = "waiting"]
                     ELSE [job EXCEPT !["scan"] = "queued"]
           /\ UNCHANGED <<models, online, found>>
Run(j) == /\ job[j] = "queued" /\ Busy < Workers
          /\ j # "load" => job["load"] # "queued"
          /\ job' = [job EXCEPT ![j] = "running"]
          /\ UNCHANGED <<models, online, found>>
EndLoad(j) == /\ j \in Loads /\ job[j] = "running"
              /\ j = "second" => job["load"] # "running" \/ models
              /\ models' = (models \/ online)
              /\ job' = [job EXCEPT ![j] = "ended"]
              /\ UNCHANGED <<online, found>>
EndScan == /\ job["scan"] = "running"
           /\ job' = IF models \/ ~Chained \/ Design = "after"
                     THEN [job EXCEPT !["scan"] = "ended", !["rec"] = "queued"]
                     ELSE [job EXCEPT !["scan"] = "ended", !["second"] = "queued",
                                      !["rec"] = "waiting"]
           /\ UNCHANGED <<models, online, found>>
Release == /\ job["second"] = "ended"
           /\ \E j \in {"scan", "rec"} :
                job[j] = "waiting" /\ job' = [job EXCEPT ![j] = "queued"]
           /\ UNCHANGED <<models, online, found>>
EndRec == /\ job["rec"] = "running" /\ found' = models
          /\ job' = [job EXCEPT !["rec"] = "ended"] /\ UNCHANGED <<models, online>>
Online == online = FALSE /\ online' = TRUE /\ UNCHANGED <<job, models, found>>
Retry == /\ job["rec"] = "ended" /\ ~found
         /\ job' = IF models THEN [job EXCEPT !["rec"] = "queued"]
                   ELSE [job EXCEPT !["second"] = "queued", !["rec"] = "waiting"]
         /\ UNCHANGED <<models, online, found>>

Load == \E j \in Loads : EndLoad(j)
Other == AskScan \/ EndScan \/ Release \/ EndRec \/ Online
Next == Other \/ Load \/ Retry \/ \E j \in Jobs : Run(j)
Spec == /\ Init /\ [][Next]_vars /\ WF_vars(AskScan) /\ WF_vars(EndScan)
        /\ WF_vars(Release) /\ WF_vars(EndRec) /\ WF_vars(Online)
        /\ WF_vars(Retry) /\ \A j \in Jobs : WF_vars(Run(j))
        /\ Endless \/ \A j \in Loads : WF_vars(EndLoad(j))

(* The photos are there; with a free worker however long the download takes. *)
PhotosShown == <>(job["scan"] = "ended")
(* The recognition does not run, and fail, while its models are on the way.  *)
NotBlind == job["rec"] = "running" /\ ~models => job["load"] # "running"
(* Once there is internet, every photo can be found.                         *)
Searchable == <>[]found
=============================================================================
