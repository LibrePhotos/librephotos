------------------------- MODULE PhotosBeforeModels -------------------------
(* The first scan of a new installation and the download of the models the   *)
(* recognition needs (about 990 MB), on Workers workers.                     *)
(*  Init      : the setup's settings step has queued Download Models         *)
(*              (start_model_download, apps/backend/api/runtime/ml_models.py)*)
(*              or not: an admin of the environment never saw that step.     *)
(*  AskScan   : _start_photo_scan (api/views/scan_triggers.py): the scan,    *)
(*              then a download when none is open. Design "after", the code  *)
(*              before 1.8.0, chains the scan behind a second download.      *)
(*  Run       : a worker takes a queued job, in any order.                   *)
(*  EndLoad   : download_models ends: the models are there when the internet *)
(*              was. A second one waits for the first on the file lock. What *)
(*              waits behind it is queued, however it ended. With the models *)
(*              there, resume_recognition (api/jobs/preparation.py) queues   *)
(*              the recognition that ended without them.                     *)
(*  EndScan   : the scan has looked for the files and queued their groups.   *)
(*  EndRead   : the groups are read. _queue_followup_jobs: while models are  *)
(*              missing the recognition waits behind the open download, or   *)
(*              behind a new one (_add_in_order, api/jobs/queue.py).         *)
(*  EndRec    : the recognition ends; it did something only with the models. *)
(*  Online    : the internet comes back.                                     *)
(*  Retry     : Try again on the search page, shown without models only.     *)
(*  Save      : saving the site settings downloads what is missing.          *)
(* Designs that are not the code: "after", "unchained" (the recognition does *)
(* not wait), "parked" (always behind a new download), "unlocked" (the open  *)
(* download may end between being found and being waited for) and            *)
(* "forgotten" (EndLoad queues nothing again).                               *)
(* Endless = TRUE: a download need not end, so nothing the user waits for    *)
(* may stand behind it.                                                      *)
(* Left out: the order of the groups (GroupRace), killed workers             *)
(* (QueueLease), and the moment between the recognition finding no model and *)
(* its row saying so.                                                        *)
EXTENDS Naturals, FiniteSets
CONSTANTS Workers, Design, Endless
Jobs == {"load", "second", "scan", "read", "rec"}
Loads == {"load", "second"}
VARIABLES job, behind, seen, models, online, tried, found
vars == <<job, behind, seen, models, online, tried, found>>

States == {"none", "waiting", "queued", "running", "ended"}
TypeOK == /\ job \in [Jobs -> States] /\ behind \in Loads \cup {"gone"}
          /\ seen \in {"nothing", "open", "closed"} /\ models \in BOOLEAN
          /\ online \in BOOLEAN /\ tried \in BOOLEAN /\ found \in BOOLEAN

Open(j) == job[j] \in {"queued", "running"}
Init == /\ job \in {[j \in Jobs |-> IF j = "load" THEN s ELSE "none"]
                    : s \in {"none", "queued"}}
        /\ behind = "load" /\ seen = "nothing" /\ models = FALSE
        /\ online \in BOOLEAN /\ tried = FALSE /\ found = FALSE

Chain(before, j, open) ==
  LET load == IF Open("load") /\ Design \in {"after", "parked"}
              THEN "second" ELSE "load"
  IN /\ behind' = IF open /\ load = "load" /\ ~Open("load") THEN "gone" ELSE load
     /\ job' = [before EXCEPT ![j] = "waiting",
                              ![load] = IF open /\ load = "load" THEN @ ELSE "queued"]

AskScan ==
  /\ job["scan"] = "none"
  /\ IF Design = "after" /\ ~models THEN Chain(job, "scan", Open("load"))
     ELSE /\ job' = [job EXCEPT !["scan"] = "queued",
                       !["load"] = IF models \/ Open("load") THEN @ ELSE "queued"]
          /\ UNCHANGED behind
  /\ UNCHANGED <<seen, models, online, tried, found>>
Run(j) == /\ job[j] = "queued"
          /\ Cardinality({k \in Jobs : job[k] = "running"}) < Workers
          /\ job' = [job EXCEPT ![j] = "running"]
          /\ UNCHANGED <<behind, seen, models, online, tried, found>>
EndLoad(j) ==
  /\ job[j] = "running"
  /\ j = "second" => job["load"] # "running" \/ models
  /\ models' = (models \/ online) /\ tried' = TRUE
  /\ job' = [k \in Jobs |->
       IF k = j THEN "ended"
       ELSE IF job[k] = "waiting" /\ behind = j THEN "queued"
       ELSE IF /\ k = "rec" /\ job[k] = "ended" /\ models' /\ ~found
               /\ Design # "forgotten" THEN "queued"
       ELSE job[k]]
  /\ UNCHANGED <<behind, seen, online, found>>
EndScan == /\ job["scan"] = "running"
           /\ job' = [job EXCEPT !["scan"] = "ended", !["read"] = "queued"]
           /\ UNCHANGED <<behind, seen, models, online, tried, found>>
Look == /\ Design = "unlocked" /\ job["read"] = "running" /\ seen = "nothing"
        /\ seen' = IF Open("load") THEN "open" ELSE "closed"
        /\ UNCHANGED <<job, behind, models, online, tried, found>>
EndRead ==
  /\ job["read"] = "running"
  /\ Design = "unlocked" => seen # "nothing"
  /\ LET read == [job EXCEPT !["read"] = "ended"]
     IN IF models \/ Design = "unchained"
        THEN job' = [read EXCEPT !["rec"] = "queued"] /\ UNCHANGED behind
        ELSE Chain(read, "rec",
                   IF Design = "unlocked" THEN seen = "open" ELSE Open("load"))
  /\ UNCHANGED <<seen, models, online, tried, found>>
EndRec == /\ job["rec"] = "running" /\ found' = models
          /\ job' = [job EXCEPT !["rec"] = "ended"]
          /\ UNCHANGED <<behind, seen, models, online, tried>>
Online == /\ ~online /\ online' = TRUE
          /\ UNCHANGED <<job, behind, seen, models, tried, found>>
Retry == /\ job["rec"] = "ended" /\ ~models /\ Chain(job, "rec", Open("load"))
         /\ UNCHANGED <<seen, models, online, tried, found>>
Save == /\ ~models /\ \A j \in Loads : ~Open(j)
        /\ job' = [job EXCEPT !["load"] = "queued"]
        /\ UNCHANGED <<behind, seen, models, online, tried, found>>

Next == \/ AskScan \/ EndScan \/ Look \/ EndRead \/ EndRec \/ Online
        \/ Retry \/ Save \/ \E j \in Loads : EndLoad(j)
        \/ \E j \in Jobs : Run(j)
Spec == /\ Init /\ [][Next]_vars /\ WF_vars(AskScan) /\ WF_vars(EndScan)
        /\ WF_vars(Look) /\ WF_vars(EndRead) /\ WF_vars(EndRec)
        /\ WF_vars(Online) /\ WF_vars(Retry \/ Save)
        /\ \A j \in Jobs : WF_vars(Run(j))
        /\ Endless \/ \A j \in Loads : WF_vars(EndLoad(j))

(* The photos are there; with a free worker however long the download takes. *)
PhotosShown == <>(job["read"] = "ended")
(* The recognition does not run before a download was tried for it.          *)
NotBlind == job["rec"] = "running" => models \/ tried
(* No worker waits for another one's download.                               *)
NotParked == \E j \in Loads : job[j] # "running"
(* Once there is internet, every photo can be found, whether it was Try      *)
(* again or the settings that fetched the models.                            *)
Searchable == <>[]found
=============================================================================
