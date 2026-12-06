----------------------------- MODULE ModelPick ------------------------------
(* An admin picks models in the site settings while Download Models runs.    *)
(*  Save    : POST /api/sitesettings/: setattr(site_config, ...) commits     *)
(*            (apps/backend/api/views/site_settings.py). A feature switch    *)
(*            (FACE_DETECTION_ENABLED, ...) is read through a copy each      *)
(*            process keeps (api/runtime/features.py), so the worker can     *)
(*            answer from one up to CACHE_SECONDS old until Refresh.         *)
(*  Ask     : start_model_download (api/runtime/ml_models.py): while a       *)
(*            Download Models job is queued or running, nothing is queued.   *)
(*  Begin, the passes, Finish, Recheck : download_models in a worker.        *)
(*            Design "loop": _next_selected until every selected model was   *)
(*            tried, the end of the job (complete or fail), _next_selected   *)
(*            once more, and start_model_download for a pick made meanwhile. *)
(*            Design "twopass", the code before 1.8.0: one pass over         *)
(*            ML_MODELS, one over the models the first passed over, the end. *)
(*  Kill    : the worker dies and store.requeue_worker queues the task       *)
(*            again. OwnRow: the job row was written with the task, so the   *)
(*            retry takes it over. Without it (the download chained in front *)
(*            of a scan before 1.8.0) each attempt writes its own row, and   *)
(*            the killed one's says running (ghost) until the stuck-job      *)
(*            cleanup a day later.                                           *)
(* FreshRead = FALSE: _next_selected does not drop the worker's copy first.  *)
(* Left out: every scan also fetches missing models beside it; the           *)
(* property asks that the pick alone is enough. The setting's check inside   *)
(* download_model is part of the pass that picked the model.                 *)
EXTENDS Naturals
CONSTANTS N, MaxPicks, MaxKills, Design, FreshRead, RecheckAfter, OwnRow
Models == 1..N
VARIABLES sel, copy, disk, admin, picks, job, pc, tried, passed, idx, ghost, kills
vars == <<sel, copy, disk, admin, picks, job, pc, tried, passed, idx, ghost, kills>>

TypeOK == /\ sel \in Models /\ copy \in Models /\ disk \subseteq Models
          /\ admin \in {"idle", "ask"} /\ picks \in 0..MaxPicks
          /\ job \in {"none", "queued", "running"}
          /\ pc \in {"idle", "pass", "second", "finish", "recheck"}
          /\ tried \subseteq Models /\ passed \subseteq Models
          /\ idx \in 1..(N + 1) /\ ghost \in BOOLEAN /\ kills \in 0..MaxKills

Init == /\ sel = 1 /\ copy = 1 /\ disk = {} /\ admin = "idle" /\ picks = 0
        /\ job = "queued" /\ pc = "idle" /\ tried = {} /\ passed = {}
        /\ idx = 1 /\ ghost = FALSE /\ kills = 0

View == IF FreshRead THEN sel ELSE copy
JobOpen == job # "none" \/ ghost

Save == /\ admin = "idle" /\ picks < MaxPicks
        /\ \E m \in Models \ {sel} : sel' = m
        /\ picks' = picks + 1 /\ admin' = "ask"
        /\ UNCHANGED <<copy, disk, job, pc, tried, passed, idx, ghost, kills>>
Ask == /\ admin = "ask" /\ admin' = "idle"
       /\ job' = IF JobOpen \/ sel \in disk THEN job ELSE "queued"
       /\ UNCHANGED <<sel, copy, disk, picks, pc, tried, passed, idx, ghost, kills>>
Refresh == /\ copy # sel /\ copy' = sel
           /\ UNCHANGED <<sel, disk, admin, picks, job, pc, tried, passed, idx,
                          ghost, kills>>

Begin == /\ job = "queued" /\ pc = "idle"
         /\ job' = "running" /\ pc' = "pass"
         /\ tried' = {} /\ passed' = {} /\ idx' = 1
         /\ UNCHANGED <<sel, copy, disk, admin, picks, ghost, kills>>

LoopPass ==
  /\ pc = "pass" /\ Design = "loop"
  /\ IF View \notin tried
     THEN tried' = tried \cup {View} /\ disk' = disk \cup {View} /\ UNCHANGED pc
     ELSE pc' = "finish" /\ UNCHANGED <<tried, disk>>
  /\ UNCHANGED <<sel, copy, admin, picks, job, passed, idx, ghost, kills>>

FirstPass ==
  /\ pc = "pass" /\ Design = "twopass"
  /\ IF idx > N THEN pc' = "second" /\ idx' = 1 /\ UNCHANGED <<disk, passed>>
     ELSE /\ idx' = idx + 1 /\ UNCHANGED pc
          /\ IF View = idx THEN disk' = disk \cup {idx} /\ UNCHANGED passed
             ELSE passed' = passed \cup {idx} /\ UNCHANGED disk
  /\ UNCHANGED <<sel, copy, admin, picks, job, tried, ghost, kills>>
SecondPass ==
  /\ pc = "second"
  /\ IF idx > N THEN pc' = "finish" /\ UNCHANGED <<idx, disk>>
     ELSE /\ idx' = idx + 1 /\ UNCHANGED pc
          /\ disk' = IF idx \in passed /\ View = idx THEN disk \cup {idx} ELSE disk
  /\ UNCHANGED <<sel, copy, admin, picks, job, tried, passed, ghost, kills>>

Finish == /\ pc = "finish" /\ job' = "none"
          /\ pc' = IF RecheckAfter THEN "recheck" ELSE "idle"
          /\ UNCHANGED <<sel, copy, disk, admin, picks, tried, passed, idx,
                         ghost, kills>>
Recheck == /\ pc = "recheck" /\ pc' = "idle"
           /\ job' = IF View \notin tried /\ ~JobOpen THEN "queued" ELSE job
           /\ UNCHANGED <<sel, copy, disk, admin, picks, tried, passed, idx,
                          ghost, kills>>

Kill == /\ pc \in {"pass", "second"} /\ kills < MaxKills /\ kills' = kills + 1
        /\ pc' = "idle" /\ job' = "queued" /\ ghost' = (ghost \/ ~OwnRow)
        /\ UNCHANGED <<sel, copy, disk, admin, picks, tried, passed, idx>>

Worker == Begin \/ LoopPass \/ FirstPass \/ SecondPass \/ Finish \/ Recheck
Next == Save \/ Ask \/ Refresh \/ Worker \/ Kill
Spec == Init /\ [][Next]_vars /\ WF_vars(Worker) /\ WF_vars(Ask) /\ WF_vars(Refresh)

(* The model picked last is fetched without another save or a scan.          *)
PickArrives == <>[](sel \in disk)
(* Download Models ends: it neither says running for good nor starts itself  *)
(* again and again.                                                          *)
JobEnds == <>[](job = "none" /\ ~ghost)
=============================================================================
