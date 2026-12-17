---------------------------- MODULE MovieExport ----------------------------
(* One movie and its exports (api/movies/store.py, api/movies/exports.py).

   Save       store.save_movie: base_version checked and bumped under the
              movie's row lock.
   Start(j)   exports._queue: under the row lock, no export of the movie runs;
              the snapshot of the current version is renamed into the job's
              folder, the job and its task are queued, the movie points at j.
   Claim(j)   exports.export_movie: the movie with export_job_id = j and
              export_version = the job's version, else the orphan job is
              cancelled; LongRunningJob.claim, None for an ended job, whose
              folder is then removed.
   Render(j)  exports._finish/_render: a movie whose export_photo is set needs
              no render (Finish); else movie.mp4 is rendered from the snapshot.
   Import(j)  exports._import: one transaction holding the movie row; imports
              only while the movie exists, points at j and the job is open.
              The photo holding the same content is reused (holding_content).
   Finish(j)  job.complete, then the job's folder is removed.
   Stop(j)    the render's check (stop_if_cancelled) or any failure, such as a
              clip gone or the folder removed with the movie: the folder is
              removed and an open job fails.
   Kill(j)    the worker dies; _settle_job puts the row back to queued and the
              task is delivered again (kept files stay).
   Cancel     cancel_running from DELETE .../export/ or a movie deletion:
              under the row lock, not once the movie has its export_photo; a
              task it takes off the queue has its folder removed.
   JobsCancel the job list's cancel: LongRunningJob.cancel at any time. A
              task it takes off the queue leaves its folder until the movie
              is exported again or deleted (LeftBehindOnlyCurrent).
   Delete     store.delete_movie: cancels, removes the row and the folder.

   Dedupe = FALSE is a mutation: a retried task renders and imports again.
   Guarded = FALSE is a mutation: the import does not check the movie row.
   Snapshot = FALSE is a mutation: the task renders the live version.
   PhotoFirst = FALSE is a mutation: the state reads the job before the photo.
   CleanEnded = FALSE is the code before this model: a task whose job had
   ended returned at once, and a cancel that took the task off the queue
   kept its folder, leaving a rendered file behind. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Jobs, MaxVersion, MaxDeliveries, Dedupe, Guarded, Snapshot, PhotoFirst, CleanEnded,
          JobListCancel

VARIABLES exists, version, current, photo, jstate, jversion, task, deliveries,
          rendered, imports, importedVersion, badImport

vars == <<exists, version, current, photo, jstate, jversion, task, deliveries,
          rendered, imports, importedVersion, badImport>>

Open == {"queued", "started"}
Ended == {"finished", "failed", "cancelled"}

TypeOK ==
  /\ exists \in BOOLEAN
  /\ version \in 1..MaxVersion
  /\ current \in 0..Cardinality(Jobs)
  /\ photo \in 0..Cardinality(Jobs)
  /\ jstate \in [Jobs -> {"none"} \cup Open \cup Ended]
  /\ jversion \in [Jobs -> 0..MaxVersion]
  /\ task \in [Jobs -> {"none", "idle", "claimed", "rendered", "imported", "done"}]
  /\ deliveries \in [Jobs -> 0..MaxDeliveries]
  /\ rendered \in [Jobs -> BOOLEAN]
  /\ imports \in [Jobs -> 0..3]
  /\ importedVersion \in [Jobs -> 0..MaxVersion]
  /\ badImport \in BOOLEAN

Init ==
  /\ exists = TRUE /\ version = 1 /\ current = 0 /\ photo = 0
  /\ jstate = [j \in Jobs |-> "none"] /\ jversion = [j \in Jobs |-> 0]
  /\ task = [j \in Jobs |-> "none"] /\ deliveries = [j \in Jobs |-> 0]
  /\ rendered = [j \in Jobs |-> FALSE] /\ imports = [j \in Jobs |-> 0]
  /\ importedVersion = [j \in Jobs |-> 0] /\ badImport = FALSE

Save ==
  /\ exists /\ version < MaxVersion
  /\ version' = version + 1
  /\ UNCHANGED <<exists, current, photo, jstate, jversion, task, deliveries,
                 rendered, imports, importedVersion, badImport>>

Start(j) ==
  /\ exists /\ jstate[j] = "none"
  /\ \A k \in Jobs : k < j => jstate[k] # "none"
  /\ IF current = 0 THEN TRUE ELSE jstate[current] \in Ended
  /\ jstate' = [jstate EXCEPT ![j] = "queued"]
  /\ jversion' = [jversion EXCEPT ![j] = version]
  /\ task' = [task EXCEPT ![j] = "idle"]
  /\ deliveries' = [deliveries EXCEPT ![j] = 1]
  /\ current' = j /\ photo' = 0
  /\ rendered' = IF current = 0 THEN rendered ELSE [rendered EXCEPT ![current] = FALSE]
  /\ UNCHANGED <<exists, version, imports, importedVersion, badImport>>

EndJob(j, s) ==
  jstate' = [jstate EXCEPT ![j] = IF jstate[j] \in Open THEN s ELSE jstate[j]]

Claim(j) ==
  /\ task[j] = "idle"
  /\ IF ~exists \/ current # j
       THEN /\ EndJob(j, "cancelled") /\ task' = [task EXCEPT ![j] = "done"]
            /\ UNCHANGED rendered
       ELSE IF jstate[j] = "queued"
         THEN /\ jstate' = [jstate EXCEPT ![j] = "started"]
              /\ task' = [task EXCEPT ![j] = "claimed"]
              /\ UNCHANGED rendered
         ELSE /\ task' = [task EXCEPT ![j] = "done"] /\ UNCHANGED jstate
              /\ rendered' = IF CleanEnded THEN [rendered EXCEPT ![j] = FALSE] ELSE rendered
  /\ UNCHANGED <<exists, version, current, photo, jversion, deliveries,
                 imports, importedVersion, badImport>>

Render(j) ==
  /\ task[j] = "claimed" /\ jstate[j] = "started"
  /\ IF Dedupe /\ photo = j
       THEN task' = [task EXCEPT ![j] = "imported"]
       ELSE task' = [task EXCEPT ![j] = "rendered"]
  /\ rendered' = [rendered EXCEPT ![j] = TRUE]
  /\ UNCHANGED <<exists, version, current, photo, jstate, jversion, deliveries,
                 imports, importedVersion, badImport>>

Import(j) ==
  /\ task[j] = "rendered"
  /\ LET allowed == exists /\ current = j /\ jstate[j] = "started"
         held == Dedupe /\ imports[j] > 0
     IN IF allowed \/ ~Guarded
          THEN /\ imports' = [imports EXCEPT ![j] = IF held THEN @ ELSE @ + 1]
               /\ importedVersion' = [importedVersion EXCEPT
                    ![j] = IF Snapshot THEN jversion[j] ELSE version]
               /\ photo' = IF exists /\ current = j THEN j ELSE photo
               /\ badImport' = (badImport \/ ~allowed)
               /\ task' = [task EXCEPT ![j] = "imported"]
               /\ UNCHANGED <<jstate, rendered>>
          ELSE /\ EndJob(j, "cancelled")
               /\ task' = [task EXCEPT ![j] = "done"]
               /\ rendered' = [rendered EXCEPT ![j] = FALSE]
               /\ UNCHANGED <<imports, importedVersion, photo, badImport>>
  /\ UNCHANGED <<exists, version, current, jversion, deliveries>>

Finish(j) ==
  /\ task[j] = "imported"
  /\ EndJob(j, "finished")
  /\ task' = [task EXCEPT ![j] = "done"]
  /\ rendered' = [rendered EXCEPT ![j] = FALSE]
  /\ UNCHANGED <<exists, version, current, photo, jversion, deliveries, imports,
                 importedVersion, badImport>>

Stop(j) ==
  /\ task[j] \in {"claimed", "rendered"}
  /\ EndJob(j, "failed")
  /\ task' = [task EXCEPT ![j] = "done"]
  /\ rendered' = [rendered EXCEPT ![j] = FALSE]
  /\ UNCHANGED <<exists, version, current, photo, jversion, deliveries, imports,
                 importedVersion, badImport>>

Kill(j) ==
  /\ task[j] \in {"claimed", "rendered", "imported"}
  /\ deliveries[j] < MaxDeliveries
  /\ task' = [task EXCEPT ![j] = "idle"]
  /\ deliveries' = [deliveries EXCEPT ![j] = @ + 1]
  /\ jstate' = [jstate EXCEPT ![j] = IF @ = "started" THEN "queued" ELSE @]
  /\ UNCHANGED <<exists, version, current, photo, jversion, rendered, imports,
                 importedVersion, badImport>>

Cancel ==
  /\ current # 0 /\ jstate[current] \in Open /\ photo # current
  /\ EndJob(current, "cancelled")
  /\ task' = [task EXCEPT ![current] = IF @ = "idle" THEN "done" ELSE @]
  /\ rendered' = IF task[current] = "idle" /\ CleanEnded
                    THEN [rendered EXCEPT ![current] = FALSE] ELSE rendered
  /\ UNCHANGED <<exists, version, current, photo, jversion, deliveries,
                 imports, importedVersion, badImport>>

JobsCancel(j) ==
  /\ JobListCancel /\ jstate[j] \in Open
  /\ EndJob(j, "cancelled")
  /\ task' = [task EXCEPT ![j] = IF @ = "idle" THEN "done" ELSE @]
  /\ UNCHANGED <<exists, version, current, photo, jversion, deliveries, rendered,
                 imports, importedVersion, badImport>>

Delete ==
  /\ exists
  /\ exists' = FALSE
  /\ IF current # 0 /\ jstate[current] \in Open /\ photo # current
       THEN /\ EndJob(current, "cancelled")
            /\ task' = [task EXCEPT ![current] = IF @ = "idle" THEN "done" ELSE @]
       ELSE UNCHANGED <<jstate, task>>
  /\ rendered' = [j \in Jobs |-> FALSE]
  /\ UNCHANGED <<version, current, photo, jversion, deliveries, imports,
                 importedVersion, badImport>>

Next == Save \/ Cancel \/ Delete
        \/ \E j \in Jobs : Start(j) \/ Claim(j) \/ Render(j) \/ Import(j)
                          \/ Finish(j) \/ Stop(j) \/ Kill(j) \/ JobsCancel(j)

Spec == Init /\ [][Next]_vars
          /\ \A j \in Jobs : WF_vars(Claim(j)) /\ WF_vars(Render(j)) /\ WF_vars(Import(j))
                             /\ WF_vars(Finish(j)) /\ WF_vars(Stop(j))

\* exports.export_state: what GET /api/movies/<id>/ says of the last export.
Reported ==
  IF current = 0 THEN "none"
  ELSE IF PhotoFirst /\ photo = current THEN "done"
  ELSE IF jstate[current] = "cancelled" THEN "cancelled"
  ELSE IF jstate[current] = "failed" THEN "failed"
  ELSE IF jstate[current] = "finished" THEN IF photo = current THEN "done" ELSE "failed"
  ELSE "running"

\* A movie is imported into the library at most once per export.
OneImportPerExport == \A j \in Jobs : imports[j] <= 1

\* Nothing is imported for a deleted movie, a replaced export or an ended job.
NoStrayImport == ~badImport

\* The video holds the version the export was started for.
SnapshotVersion == \A j \in Jobs : importedVersion[j] \in {0, jversion[j]}

\* At most one export of the movie is open.
OneOpenExport == Cardinality({j \in Jobs : jstate[j] \in Open}) <= 1

\* The state shown is done exactly when the last export's video is in the library.
ReportedMatchesLibrary ==
  exists /\ current # 0 => ((Reported = "done") <=> (photo = current /\ imports[current] > 0))

\* Only the last export can have its rendered file left on disk.
LeftBehindOnlyCurrent == \A j \in Jobs : rendered[j] => j = current

\* Every export ends, and without the job list's cancel its file goes too.
ExportsEnd == <>[](\A j \in Jobs : jstate[j] \notin Open)
FilesGo == <>[](\A j \in Jobs : ~rendered[j])
=============================================================================
