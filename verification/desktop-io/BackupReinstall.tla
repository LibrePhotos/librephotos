---------------------------- MODULE BackupReinstall ----------------------------
(* Desktop backup (apps/desktop/src/server/backup.ts) against a server database
   reinstall or restore at the same URL and user id:
     - Reinstall: the server resets to an empty database with a new database_id.
     - CheckInstance: checkServerInstance reads database_id from /api/sync/counts/;
       with Recheck, adoptServerInstance clears done rows and uploaded_hash;
       with EnqueueAfter, enqueueBackups inserts pending rows for remaining assets.
     - RunCheckStart/Finish: claimExistenceChecks + runCheck.
     - RunUploadStart/Finish: claimNextUpload + runUpload sends the photo again.
     - Crash: app restarts mid-flight (resetInFlightUploads returns to pending),
       bounded by MaxCrashes so liveness is checked after restarts settle.
   Promise: under weak fairness of backup steps, once the server has a new
   database instance and restarts settle, the photo is sent to it.           *)
EXTENDS Integers

CONSTANTS Recheck, EnqueueAfter, MaxReinstalls, MaxCrashes

VARIABLES instance, seenInstance, serverHas, queue, uploaded, crashes

vars == <<instance, seenInstance, serverHas, queue, uploaded, crashes>>

TypeOK ==
  /\ instance \in 0..MaxReinstalls
  /\ seenInstance \in 0..MaxReinstalls
  /\ serverHas \in BOOLEAN
  /\ queue \in {"none", "pending", "checking", "absent", "uploading", "done"}
  /\ uploaded \in BOOLEAN
  /\ crashes \in 0..MaxCrashes

Init ==
  /\ instance = 0
  /\ seenInstance = 0
  /\ serverHas = TRUE
  /\ queue = "done"
  /\ uploaded = TRUE
  /\ crashes = 0

Reinstall ==
  /\ instance < MaxReinstalls
  /\ instance' = instance + 1
  /\ serverHas' = FALSE
  /\ UNCHANGED <<seenInstance, queue, uploaded, crashes>>

CheckInstance ==
  /\ Recheck
  /\ instance # seenInstance
  /\ seenInstance' = instance
  /\ uploaded' = FALSE
  /\ queue' = IF queue = "done"
                THEN IF EnqueueAfter THEN "pending" ELSE "none"
                ELSE queue
  /\ UNCHANGED <<instance, serverHas, crashes>>

RunCheckStart ==
  /\ queue = "pending"
  /\ queue' = "checking"
  /\ UNCHANGED <<instance, seenInstance, serverHas, uploaded, crashes>>

RunCheckFinish ==
  /\ queue = "checking"
  /\ queue' = IF serverHas THEN "done" ELSE "absent"
  /\ UNCHANGED <<instance, seenInstance, serverHas, uploaded, crashes>>

RunUploadStart ==
  /\ queue \in {"pending", "absent"}
  /\ queue' = "uploading"
  /\ UNCHANGED <<instance, seenInstance, serverHas, uploaded, crashes>>

RunUploadFinish ==
  /\ queue = "uploading"
  /\ serverHas' = TRUE
  /\ uploaded' = TRUE
  /\ queue' = "done"
  /\ UNCHANGED <<instance, seenInstance, crashes>>

Crash ==
  /\ crashes < MaxCrashes
  /\ queue \in {"checking", "uploading"}
  /\ crashes' = crashes + 1
  /\ queue' = "pending"
  /\ UNCHANGED <<instance, seenInstance, serverHas, uploaded>>

Next ==
  \/ Reinstall
  \/ CheckInstance
  \/ RunCheckStart \/ RunCheckFinish
  \/ RunUploadStart \/ RunUploadFinish
  \/ Crash

Fairness ==
  /\ WF_vars(CheckInstance)
  /\ WF_vars(RunCheckStart)
  /\ WF_vars(RunCheckFinish)
  /\ WF_vars(RunUploadStart)
  /\ WF_vars(RunUploadFinish)

Spec == Init /\ [][Next]_vars /\ Fairness

PhotoBackedUp == [](instance = MaxReinstalls => <>serverHas)
=============================================================================
