-------------------------- MODULE EditorVersions --------------------------
(* The photo editor's versions and renditions (api/editing/renditions.py).

   Save(t)        PUT /api/photos/<id>/edit/ -> save_edit: _render_preview runs
                  outside any lock, then _store: one transaction holding
                  PhotoEdit select_for_update (Postgres) / BEGIN IMMEDIATE
                  (SQLite): settings := the tab's recipe, version + 1,
                  rendition "pending", commit.
   AfterStore(t)  transaction.on_commit(_after_store): remove the rendition file
                  (was_shown), then on_commit(_queue_rendition): enqueue
                  render_rendition(photo_id, version).
   Crash(t)       the web process dies between the commit and its on_commit
                  callbacks (nothing re-queues a pending rendition).
   RALoad/RAStore render_again (a rescan found the main file changed:
                  follow_main_file): PhotoEdit.objects.filter(...).first() with
                  no lock, render, then save_edit(photo, <that recipe>, ...).
   TaskStart(v)   render_rendition: _pending(photo_id, v).first(), render the
                  recipe of that row.
   TaskFinish(v)  one transaction: _pending(v).update(rendition="ready") and,
                  only if it matched, files.move_into_place.  A killed task is
                  delivered again (task lease), so it is not modelled. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Tabs, Recipes, RenderAgain, CanCrash, VersionCheck

VARIABLES ver, settings, status, rendFile, tpc, trec, tver, raPc, raRec,
          queued, running, lastUser, maxVer

vars == <<ver, settings, status, rendFile, tpc, trec, tver, raPc, raRec,
          queued, running, lastUser, maxVer>>

Init ==
  /\ ver = 0 /\ settings = "default" /\ status = "none" /\ rendFile = 0
  /\ tpc = [t \in Tabs |-> "idle"] /\ trec = [t \in Tabs |-> "default"]
  /\ tver = [t \in Tabs |-> 0]
  /\ raPc = "idle" /\ raRec = "default"
  /\ queued = {} /\ running = {} /\ lastUser = "default" /\ maxVer = 0

Save(t, r) ==
  /\ tpc[t] = "idle"
  /\ settings' = r /\ ver' = ver + 1 /\ status' = "pending"
  /\ trec' = [trec EXCEPT ![t] = r] /\ tver' = [tver EXCEPT ![t] = ver + 1]
  /\ tpc' = [tpc EXCEPT ![t] = "committed"] /\ lastUser' = r
  /\ maxVer' = ver + 1
  /\ UNCHANGED <<rendFile, raPc, raRec, queued, running>>

AfterStore(t) ==
  /\ tpc[t] = "committed"
  /\ rendFile' = 0
  /\ queued' = queued \cup {tver[t]}
  /\ tpc' = [tpc EXCEPT ![t] = "done"]
  /\ UNCHANGED <<ver, settings, status, trec, tver, raPc, raRec, running, lastUser, maxVer>>

Crash(t) ==
  /\ CanCrash /\ tpc[t] = "committed"
  /\ tpc' = [tpc EXCEPT ![t] = "done"]
  /\ UNCHANGED <<ver, settings, status, rendFile, trec, tver, raPc, raRec, queued,
                 running, lastUser, maxVer>>

RALoad ==
  /\ RenderAgain /\ raPc = "idle" /\ status # "none"
  /\ raRec' = settings /\ raPc' = "loaded"
  /\ UNCHANGED <<ver, settings, status, rendFile, tpc, trec, tver, queued, running,
                 lastUser, maxVer>>

RAStore ==
  /\ raPc = "loaded"
  /\ settings' = raRec /\ ver' = ver + 1 /\ status' = "pending" /\ maxVer' = ver + 1
  /\ rendFile' = 0 /\ queued' = queued \cup {ver + 1}
  /\ raPc' = "done"
  /\ UNCHANGED <<tpc, trec, tver, raRec, running, lastUser>>

TaskStart(v) ==
  /\ v \in queued
  /\ queued' = queued \ {v}
  /\ running' = IF ver = v /\ status = "pending" THEN running \cup {v} ELSE running
  /\ UNCHANGED <<ver, settings, status, rendFile, tpc, trec, tver, raPc, raRec,
                 lastUser, maxVer>>

TaskFinish(v) ==
  /\ v \in running
  /\ running' = running \ {v}
  /\ IF (~VersionCheck \/ ver = v) /\ status = "pending"
       THEN status' = "ready" /\ rendFile' = v
       ELSE UNCHANGED <<status, rendFile>>
  /\ UNCHANGED <<ver, settings, tpc, trec, tver, raPc, raRec, queued, lastUser, maxVer>>

Next ==
  \/ \E t \in Tabs : (\E r \in Recipes : Save(t, r)) \/ AfterStore(t) \/ Crash(t)
  \/ RALoad \/ RAStore
  \/ \E v \in 1..4 : TaskStart(v) \/ TaskFinish(v)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ ver \in 0..4 /\ status \in {"none", "pending", "ready"} /\ rendFile \in 0..4

\* A ready rendition on disk is the current version's picture, never an older one.
NoStaleRendition == status = "ready" => rendFile \in {0, ver}
\* ... and it is there.
ReadyHasFile == status = "ready" => rendFile = ver
\* version goes up by one on every store and never repeats or goes back.
VersionMonotonic == ver = maxVer
Quiet == \A t \in Tabs : tpc[t] # "committed"
\* The recipe stored last by the user is the one kept (no background save writes an older one).
LatestUserRecipeKept == (Quiet /\ raPc # "loaded") => settings = lastUser
\* Every pending rendition is queued or rendering once the requests are over.
NoStuckPending == (Quiet /\ raPc # "loaded" /\ status = "pending") => (ver \in queued \cup running)
=============================================================================
