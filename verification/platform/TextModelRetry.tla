--------------------------- MODULE TextModelRetry ---------------------------
(* A server whose text recognition model is not on disk, with or without the *)
(* internet: scans queue the download with Extract Text behind it.           *)
EXTENDS Naturals

CONSTANTS
  Pause,        \* MODEL_DOWNLOAD_PAUSE, in scans
  Asks,         \* ocr_has_work asks ocr_model_out_of_reach
  TriesAgain,   \* the pause ends
  OwnChain      \* only Extract Text waits for the download

VARIABLES
  online,   \* the server reaches the download
  model,    \* the model is on disk
  since,    \* scans since the download failed, Pause when it may be tried
  job,      \* Download Models: "none", "queued"
  text,     \* the photos' text was read
  tags      \* "idle", "queued": the other jobs of a scan

vars == <<online, model, since, job, text, tags>>

TypeOK ==
  /\ online \in BOOLEAN
  /\ model \in BOOLEAN
  /\ since \in 0..Pause
  /\ job \in {"none", "queued"}
  /\ text \in BOOLEAN
  /\ tags \in {"idle", "queued"}

Init ==
  /\ online \in BOOLEAN
  /\ model = FALSE
  /\ since = Pause
  /\ job = "none"
  /\ text = FALSE
  /\ tags = "idle"

(* scan_jobs._queue_followup_jobs.                                          *)
Scan ==
  /\ tags = "idle"
  /\ tags' = "queued"
  /\ job' = IF ~model /\ ~text /\ (~Asks \/ since = Pause) THEN "queued" ELSE job
  /\ since' = IF TriesAgain /\ since < Pause THEN since + 1 ELSE since
  /\ text' = (text \/ model)
  /\ UNCHANGED <<online, model>>

Tag ==
  /\ tags = "queued"
  /\ OwnChain \/ job = "none"
  /\ tags' = "idle"
  /\ UNCHANGED <<online, model, since, job, text>>

(* download_models, then generate_ocr.                                      *)
Download ==
  /\ job = "queued"
  /\ job' = "none"
  /\ IF online
       THEN model' = TRUE /\ text' = TRUE /\ since' = since
       ELSE model' = model /\ text' = text /\ since' = 0
  /\ UNCHANGED <<online, tags>>

(* An admin puts the model in place, and the internet comes back for good.  *)
ByHand ==
  /\ ~model
  /\ model' = TRUE
  /\ UNCHANGED <<online, since, job, text, tags>>

Connect ==
  /\ ~online
  /\ online' = TRUE
  /\ UNCHANGED <<model, since, job, text, tags>>

Next == Scan \/ Tag \/ Download \/ ByHand \/ Connect

Spec == Init /\ [][Next]_vars /\ WF_vars(Scan) /\ WF_vars(Tag) /\ WF_vars(Download)

(* After a failure the next scans do not fail again.                        *)
QuietAfterAFailure == job = "queued" => since = Pause

(* The other jobs never wait for this model.                                *)
OthersGoOn == tags = "queued" => ENABLED Tag

TextArrives == <>[](online \/ model) => <>text
=============================================================================
