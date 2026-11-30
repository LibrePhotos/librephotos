-------------------------- MODULE EditorVersions --------------------------
(* The photo editor's versions and renditions (api/editing/renditions.py).

   Save(t)        PUT /api/photos/<id>/edit/ -> save_edit: _render_preview runs
                  outside any lock, then _store: one transaction holding
                  PhotoEdit select_for_update (Postgres) / BEGIN IMMEDIATE
                  (SQLite): settings := the tab's recipe, version + 1,
                  rendition "pending", and (QueueInTxn) the render task
                  render_rendition(photo_id, version) with the dedupe key
                  rendition:<photo id>:<version>, in the same transaction; commit.
   AfterStore(t)  transaction.on_commit(_after_store): remove the rendition file
                  (was_shown); with CleanupGuard only under the PhotoEdit row
                  lock and only while the row is not "ready". Without
                  QueueInTxn (up to 1.7.0) it then queues the render task.
   Crash(t)       the web process dies between the commit and its on_commit
                  callbacks.
   RALoad         render_again (a rescan found the main file changed:
                  follow_main_file) or rotate_edit: PhotoEdit.objects.filter(...).first()
                  with no lock, then the render outside any lock.
   RAStore        _store with that recipe; with RAFence only while the row's
                  version is still the one loaded (base_version, under the
                  row lock), otherwise it loads again.
   RAAfter        the on_commit cleanup of render_again's store.
   TaskStart(v)   render_rendition: _pending(photo_id, v).first(), render the
                  recipe of that row.
   TaskFinish(v)  one transaction: _pending(v).update(rendition="ready") and,
                  only if it matched, files.move_into_place.
   LoseTask(v)    with CanLose: the task never ends the rendition (failed after
                  its attempts, an unexpected error).
   Sweep          with Sweeps: fail_lost_renditions, hourly: a rendition pending
                  for longer than LOST_RENDITION_AFTER whose task is not open
                  (no open task with its key) is marked "failed". The lease is
                  modelled as no request in flight. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Tabs, Recipes, RenderAgain, CanCrash, VersionCheck,
          QueueInTxn, RAFence, CleanupGuard, CanLose, Sweeps

VARIABLES ver, settings, status, rendFile, tpc, trec, tver, raPc, raRec, raVer,
          raTver, queued, running, lastUser, maxVer

vars == <<ver, settings, status, rendFile, tpc, trec, tver, raPc, raRec, raVer,
          raTver, queued, running, lastUser, maxVer>>

Init ==
  /\ ver = 0 /\ settings = "default" /\ status = "none" /\ rendFile = 0
  /\ tpc = [t \in Tabs |-> "idle"] /\ trec = [t \in Tabs |-> "default"]
  /\ tver = [t \in Tabs |-> 0]
  /\ raPc = "idle" /\ raRec = "default" /\ raVer = 0 /\ raTver = 0
  /\ queued = {} /\ running = {} /\ lastUser = "default" /\ maxVer = 0

Queue(v) == IF QueueInTxn THEN queued \cup {v} ELSE queued
QueueAfter(v) == IF QueueInTxn THEN queued ELSE queued \cup {v}
Cleanup == IF CleanupGuard /\ status = "ready" THEN rendFile ELSE 0

Save(t, r) ==
  /\ tpc[t] = "idle"
  /\ settings' = r /\ ver' = ver + 1 /\ status' = "pending"
  /\ trec' = [trec EXCEPT ![t] = r] /\ tver' = [tver EXCEPT ![t] = ver + 1]
  /\ tpc' = [tpc EXCEPT ![t] = "committed"] /\ lastUser' = r
  /\ maxVer' = ver + 1
  /\ queued' = Queue(ver + 1)
  /\ UNCHANGED <<rendFile, raPc, raRec, raVer, raTver, running>>

AfterStore(t) ==
  /\ tpc[t] = "committed"
  /\ rendFile' = Cleanup
  /\ queued' = QueueAfter(tver[t])
  /\ tpc' = [tpc EXCEPT ![t] = "done"]
  /\ UNCHANGED <<ver, settings, status, trec, tver, raPc, raRec, raVer, raTver,
                 running, lastUser, maxVer>>

Crash(t) ==
  /\ CanCrash /\ tpc[t] = "committed"
  /\ tpc' = [tpc EXCEPT ![t] = "done"]
  /\ UNCHANGED <<ver, settings, status, rendFile, trec, tver, raPc, raRec, raVer,
                 raTver, queued, running, lastUser, maxVer>>

RALoad ==
  /\ RenderAgain /\ raPc = "idle" /\ status # "none"
  /\ raRec' = settings /\ raVer' = ver /\ raPc' = "loaded"
  /\ UNCHANGED <<ver, settings, status, rendFile, tpc, trec, tver, raTver, queued,
                 running, lastUser, maxVer>>

RAStore ==
  /\ raPc = "loaded"
  /\ IF RAFence /\ ver # raVer
       THEN /\ raPc' = "idle"
            /\ UNCHANGED <<ver, settings, status, maxVer, raTver, queued>>
       ELSE /\ settings' = raRec /\ ver' = ver + 1 /\ status' = "pending"
            /\ maxVer' = ver + 1 /\ raTver' = ver + 1
            /\ queued' = Queue(ver + 1)
            /\ raPc' = "committed"
  /\ UNCHANGED <<rendFile, tpc, trec, tver, raRec, raVer, running, lastUser>>

RAAfter ==
  /\ raPc = "committed"
  /\ rendFile' = Cleanup
  /\ queued' = QueueAfter(raTver)
  /\ raPc' = "done"
  /\ UNCHANGED <<ver, settings, status, tpc, trec, tver, raRec, raVer, raTver,
                 running, lastUser, maxVer>>

TaskStart(v) ==
  /\ v \in queued
  /\ queued' = queued \ {v}
  /\ running' = IF ver = v /\ status = "pending" THEN running \cup {v} ELSE running
  /\ UNCHANGED <<ver, settings, status, rendFile, tpc, trec, tver, raPc, raRec,
                 raVer, raTver, lastUser, maxVer>>

TaskFinish(v) ==
  /\ v \in running
  /\ running' = running \ {v}
  /\ IF (~VersionCheck \/ ver = v) /\ status = "pending"
       THEN status' = "ready" /\ rendFile' = v
       ELSE UNCHANGED <<status, rendFile>>
  /\ UNCHANGED <<ver, settings, tpc, trec, tver, raPc, raRec, raVer, raTver, queued,
                 lastUser, maxVer>>

LoseTask(v) ==
  /\ CanLose /\ v \in queued \cup running
  /\ queued' = queued \ {v} /\ running' = running \ {v}
  /\ UNCHANGED <<ver, settings, status, rendFile, tpc, trec, tver, raPc, raRec,
                 raVer, raTver, lastUser, maxVer>>

Quiet == \A t \in Tabs : tpc[t] # "committed"
RAQuiet == raPc \notin {"loaded", "committed"}

Sweep ==
  /\ Sweeps /\ Quiet /\ raPc # "committed"
  /\ status = "pending" /\ ver \notin queued \cup running
  /\ status' = "failed"
  /\ UNCHANGED <<ver, settings, rendFile, tpc, trec, tver, raPc, raRec, raVer,
                 raTver, queued, running, lastUser, maxVer>>

Next ==
  \/ \E t \in Tabs : (\E r \in Recipes : Save(t, r)) \/ AfterStore(t) \/ Crash(t)
  \/ RALoad \/ RAStore \/ RAAfter
  \/ \E v \in 1..4 : TaskStart(v) \/ TaskFinish(v) \/ LoseTask(v)
  \/ Sweep

Spec == Init /\ [][Next]_vars

Fairness ==
  /\ \A t \in Tabs : WF_vars(AfterStore(t))
  /\ WF_vars(RAStore) /\ WF_vars(RAAfter)
  /\ \A v \in 1..4 : WF_vars(TaskStart(v)) /\ WF_vars(TaskFinish(v))
  /\ WF_vars(Sweep)

FairSpec == Spec /\ Fairness

TypeOK ==
  /\ ver \in 0..4 /\ status \in {"none", "pending", "ready", "failed"}
  /\ rendFile \in 0..4

\* A ready rendition on disk is the current version's picture, never an older one.
NoStaleRendition == status = "ready" => rendFile \in {0, ver}
\* ... and it is there.
ReadyHasFile == status = "ready" => rendFile = ver
\* version goes up by one on every store and never repeats or goes back.
VersionMonotonic == ver = maxVer
\* The recipe stored last by the user is the one kept (no background save writes an older one).
LatestUserRecipeKept == (Quiet /\ RAQuiet) => settings = lastUser
\* Every pending rendition is queued or rendering once the requests are over.
NoStuckPending == (Quiet /\ RAQuiet /\ status = "pending") => (ver \in queued \cup running)
\* A pending rendition ends (ready, failed, or replaced by a newer version) in the end.
PendingEnds == \A v \in 1..4 :
  (ver = v /\ status = "pending") ~> (ver # v \/ status # "pending")
=============================================================================
