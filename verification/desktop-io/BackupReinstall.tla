---------------------------- MODULE BackupReinstall ----------------------------
(* Desktop backup (apps/desktop/src/server/backup.ts) against a server database
   reinstall at the same URL and user id:
     - Reinstall: the server resets to an empty database with a new database_id.
     - CheckFetchOk / CheckFetchFail: checkServerInstance asks /api/sync/counts/.
       The answer is the database_id the server had when it answered; a network
       error, an error status, a page that is not the server, an answer without a
       database_id or an answer that arrives after a sign-in to another account
       is NoId.
     - CheckAdopt: with an id, adoptServerInstance compares it with the stored one
       and, when it changed, deletes done rows and uploaded_hash (one batch);
       with EnqueueAfter, enqueueBackups then inserts pending rows. With
       AdoptNoId (a mutation) a NoId answer is adopted as if it were an id.
     - RunCheckStart/Finish: claimExistenceChecks + runCheck.
     - RunUploadStart/Finish: claimNextUpload + runUpload sends the photo again.
     - Crash: app restarts mid-flight (resetInFlightUploads returns to pending,
       the unanswered check is lost), bounded by MaxCrashes.
   Promises: under weak fairness of backup steps, and a server that answers now
   and then (strong fairness of CheckFetchOk), once the server has a new database
   the photo is sent to it (PhotoBackedUp); every photo is checked again only
   when the server really has a new database (ForgetsOnlyOnNewDatabase).      *)
EXTENDS Integers

CONSTANTS Recheck, EnqueueAfter, AdoptNoId, MaxReinstalls, MaxCrashes

NoId == -1
Asking == -2
Idle == -3

VARIABLES instance, seenInstance, answer, serverHas, queue, uploaded, forgets, crashes

vars == <<instance, seenInstance, answer, serverHas, queue, uploaded, forgets, crashes>>

TypeOK ==
  /\ instance \in 0..MaxReinstalls
  /\ seenInstance \in NoId..MaxReinstalls
  /\ answer \in Idle..MaxReinstalls
  /\ serverHas \in BOOLEAN
  /\ queue \in {"none", "pending", "checking", "absent", "uploading", "done"}
  /\ uploaded \in BOOLEAN
  /\ forgets \in Nat
  /\ crashes \in 0..MaxCrashes

Init ==
  /\ instance = 0
  /\ seenInstance = 0
  /\ answer = Idle
  /\ serverHas = TRUE
  /\ queue = "done"
  /\ uploaded = TRUE
  /\ forgets = 0
  /\ crashes = 0

Reinstall ==
  /\ instance < MaxReinstalls
  /\ instance' = instance + 1
  /\ serverHas' = FALSE
  /\ UNCHANGED <<seenInstance, answer, queue, uploaded, forgets, crashes>>

CheckAsk ==
  /\ Recheck
  /\ answer = Idle
  /\ answer' = Asking
  /\ UNCHANGED <<instance, seenInstance, serverHas, queue, uploaded, forgets, crashes>>

CheckFetchOk ==
  /\ answer = Asking
  /\ answer' = instance
  /\ UNCHANGED <<instance, seenInstance, serverHas, queue, uploaded, forgets, crashes>>

CheckFetchFail ==
  /\ answer = Asking
  /\ answer' = NoId
  /\ UNCHANGED <<instance, seenInstance, serverHas, queue, uploaded, forgets, crashes>>

Adopts(a) == a # NoId \/ AdoptNoId

CheckAdopt ==
  /\ answer \notin {Idle, Asking}
  /\ answer' = Idle
  /\ IF Adopts(answer) /\ answer # seenInstance
       THEN /\ seenInstance' = answer
            /\ uploaded' = FALSE
            /\ forgets' = forgets + 1
            /\ queue' = IF queue = "done"
                          THEN IF EnqueueAfter THEN "pending" ELSE "none"
                          ELSE queue
       ELSE UNCHANGED <<seenInstance, uploaded, forgets, queue>>
  /\ UNCHANGED <<instance, serverHas, crashes>>

RunCheckStart ==
  /\ queue = "pending"
  /\ queue' = "checking"
  /\ UNCHANGED <<instance, seenInstance, answer, serverHas, uploaded, forgets, crashes>>

RunCheckFinish ==
  /\ queue = "checking"
  /\ queue' = IF serverHas THEN "done" ELSE "absent"
  /\ UNCHANGED <<instance, seenInstance, answer, serverHas, uploaded, forgets, crashes>>

RunUploadStart ==
  /\ queue \in {"pending", "absent"}
  /\ queue' = "uploading"
  /\ UNCHANGED <<instance, seenInstance, answer, serverHas, uploaded, forgets, crashes>>

RunUploadFinish ==
  /\ queue = "uploading"
  /\ serverHas' = TRUE
  /\ uploaded' = TRUE
  /\ queue' = "done"
  /\ UNCHANGED <<instance, seenInstance, answer, forgets, crashes>>

Crash ==
  /\ crashes < MaxCrashes
  /\ crashes' = crashes + 1
  /\ answer' = Idle
  /\ queue' = IF queue \in {"checking", "uploading"} THEN "pending" ELSE queue
  /\ UNCHANGED <<instance, seenInstance, serverHas, uploaded, forgets>>

Next ==
  \/ Reinstall
  \/ CheckAsk \/ CheckFetchOk \/ CheckFetchFail \/ CheckAdopt
  \/ RunCheckStart \/ RunCheckFinish
  \/ RunUploadStart \/ RunUploadFinish
  \/ Crash

Fairness ==
  /\ WF_vars(CheckAsk)
  /\ SF_vars(CheckFetchOk)
  /\ WF_vars(CheckAdopt)
  /\ WF_vars(RunCheckStart)
  /\ WF_vars(RunCheckFinish)
  /\ WF_vars(RunUploadStart)
  /\ WF_vars(RunUploadFinish)

Spec == Init /\ [][Next]_vars /\ Fairness

ForgetsOnlyOnNewDatabase == forgets <= instance

PhotoBackedUp == [](instance = MaxReinstalls => <>serverHas)
=============================================================================
