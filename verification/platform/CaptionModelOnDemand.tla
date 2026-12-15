------------------------ MODULE CaptionModelOnDemand ------------------------
(* The captioning model is fetched only once somebody asked for a caption.   *)
(*  Want, Start : GeneratePhotoCaption.post and the start of a caption job:  *)
(*            ask_for_captioning_model commits CAPTIONS_ASKED_FOR, then      *)
(*            start_model_download, which queues nothing while a Download    *)
(*            Models job is queued or running.                              *)
(*  OtherNeed : a scan or a save finds another model missing.                *)
(*  Begin, Pass, Finish, Recheck : download_models, as in ModelPick.         *)
(* FlagFirst = FALSE: the download is started before the wish is stored.     *)
(* OnlyWhenAsked = FALSE: the code before 1.9.0, every install fetches it.   *)
EXTENDS Naturals

CONSTANTS FlagFirst, OnlyWhenAsked, MaxNeeds

VARIABLES asked, onDisk, hadIt, job, pc, tried, user, needs

vars == <<asked, onDisk, hadIt, job, pc, tried, user, needs>>

TypeOK ==
  /\ asked \in BOOLEAN /\ onDisk \in BOOLEAN /\ hadIt \in BOOLEAN
  /\ job \in {"none", "queued", "running"}
  /\ pc \in {"idle", "pass", "finish", "recheck"}
  /\ tried \in BOOLEAN
  /\ user \in {"idle", "half", "waits"}
  /\ needs \in 0..MaxNeeds

Init ==
  /\ asked = FALSE
  /\ onDisk \in BOOLEAN /\ hadIt = onDisk
  /\ job \in {"none", "queued"} /\ pc = "idle" /\ tried = FALSE
  /\ user = "idle" /\ needs = 0

Wanted == ~OnlyWhenAsked \/ asked \/ onDisk

StartDownload == job' = IF job = "none" /\ ~onDisk THEN "queued" ELSE job

Want ==
  /\ user = "idle" /\ ~onDisk
  /\ user' = "half"
  /\ IF FlagFirst
       THEN asked' = TRUE /\ UNCHANGED job
       ELSE StartDownload /\ UNCHANGED asked
  /\ UNCHANGED <<onDisk, hadIt, pc, tried, needs>>

Start ==
  /\ user = "half"
  /\ user' = "waits"
  /\ IF FlagFirst
       THEN StartDownload /\ UNCHANGED asked
       ELSE asked' = TRUE /\ UNCHANGED job
  /\ UNCHANGED <<onDisk, hadIt, pc, tried, needs>>

OtherNeed ==
  /\ needs < MaxNeeds /\ job = "none" /\ pc = "idle"
  /\ needs' = needs + 1 /\ job' = "queued"
  /\ UNCHANGED <<asked, onDisk, hadIt, pc, tried, user>>

Begin ==
  /\ job = "queued" /\ pc = "idle"
  /\ job' = "running" /\ pc' = "pass" /\ tried' = FALSE
  /\ UNCHANGED <<asked, onDisk, hadIt, user, needs>>

Pass ==
  /\ pc = "pass"
  /\ IF Wanted /\ ~tried
       THEN tried' = TRUE /\ onDisk' = TRUE /\ UNCHANGED pc
       ELSE pc' = "finish" /\ UNCHANGED <<tried, onDisk>>
  /\ UNCHANGED <<asked, hadIt, job, user, needs>>

Finish ==
  /\ pc = "finish" /\ job' = "none" /\ pc' = "recheck"
  /\ UNCHANGED <<asked, onDisk, hadIt, tried, user, needs>>

Recheck ==
  /\ pc = "recheck" /\ pc' = "idle"
  /\ job' = IF Wanted /\ ~tried /\ job = "none" THEN "queued" ELSE job
  /\ UNCHANGED <<asked, onDisk, hadIt, tried, user, needs>>

Worker == Begin \/ Pass \/ Finish \/ Recheck
Next == Want \/ Start \/ OtherNeed \/ Worker

Spec == Init /\ [][Next]_vars /\ WF_vars(Worker) /\ WF_vars(Start)

(* Nobody asked, nobody had it: it is not fetched.                          *)
NotUnasked == onDisk /\ ~hadIt => asked

(* "Try again in a few minutes" is true.                                    *)
CaptionArrives == user = "waits" ~> onDisk

JobEnds == <>[](job = "none")
=============================================================================
