------------------------------ MODULE VideoTrim ------------------------------
(* A video's trim and its cut (api/editing/trims.py).

   Save(t, r)    PUT /api/photos/<id>/trim/ -> save_trim -> _store: one
                 transaction holding the PhotoEdit row: trim := r, version + 1,
                 rendition "pending", and the cut task cut_trim(photo_id,
                 version) queued in it under trim:<photo id>:<version>.
   Revert(t)     DELETE /api/photos/<id>/trim/ -> reset_trim -> _store: no
                 trim, version + 1, rendition "none"; on_commit _after_revert.
   AfterRevert(t) _after_revert: under lock_shown_edits, removes every cut,
                 with RevertGuard only while the row's version is still the
                 revert's.
   RSLoad        cut_again (a rescan found the main file changed): load the
                 row without a lock.
   RSStore       _save_on with the loaded trim and base_version = the loaded
                 version; with RSFence nothing is stored when the row moved
                 on, and the loop loads again (STORE_TRIES).
   TaskStart(v)  cut_trim: _pending(photo_id, v).first(), cut that trim.
   TaskFinish(v) _publish: one transaction, _pending(v).update(rendition=
                 "ready") and, only if it matched, the cut moved into place;
                 on_commit _after_cut. With ~VersionCheck the update ignores
                 the version.
   TaskFail(v)   _fail: the cut failed, the pending row of v is "failed".
   AfterCut(v)   _after_cut: removes the cuts of versions below v.
   LoseTask(v)   with CanLose: the cut task never ends the rendition.
   Sweep         fail_lost_renditions: a pending cut whose trim: key has no
                 open task is "failed" once no request is in flight.

   Others is what anyone but the owner is served (served_cut, video_source):
   the original when the video is not trimmed, the current cut when it is
   ready, else the newest cut on disk, else nothing (404), as a pair of
   what and which version. With
   OthersGetOriginal they get the original while no cut is on disk.

   RegenStart    render.regenerate_thumbnails from any caller (_after_cut,
                 _after_revert, a rotation, a regenerate job):
                 video_thumbnail_source picks the footage, the cut served to
                 others or the original.
   RegenFinish   publish_thumbnails: the thumbnails and the Thumbnail row's
                 cut_version, the cut they were made from (0 here, null in
                 the row, for the original); a source removed meanwhile
                 fails the render.
   RegenFail     the render fails (a full disk, ffmpeg): nothing changes.

   OthersThumbs is what anyone but the owner gets of the poster, the big
   thumbnail and the animated clip (hides_footage): with ThumbGate only when
   cut_version is the cut they are served.

   OthersPlaceholder is the ThumbHash and dominant colour of the thumbnails
   in the API answers anyone but the owner gets (photo summaries, the sync
   feed): with PlaceholderGate (placeholder_withheld) only while the trim is
   ready and cut_version is its version, read from the rows alone. *)
EXTENDS Naturals, FiniteSets

CONSTANTS Tabs, Trims, MaxVer, Rescans, VersionCheck, RevertGuard, RSFence,
          OthersGetOriginal, CanLose, Sweeps, ThumbGate, PlaceholderGate

VARIABLES ver, trim, status, cuts, queued, running, afterCut, tpc, tver,
          rsPc, rsTrim, rsVer, lastUser, thumbs, rgPc, rgSrc

vars == <<ver, trim, status, cuts, queued, running, afterCut, tpc, tver,
          rsPc, rsTrim, rsVer, lastUser, thumbs, rgPc, rgSrc>>

Versions == 1..MaxVer

Init ==
  /\ ver = 0 /\ trim = "none" /\ status = "none" /\ cuts = {}
  /\ queued = {} /\ running = {} /\ afterCut = {}
  /\ tpc = [t \in Tabs |-> "idle"] /\ tver = [t \in Tabs |-> 0]
  /\ rsPc = "idle" /\ rsTrim = "none" /\ rsVer = 0 /\ lastUser = "none"
  /\ thumbs = 0 /\ rgPc = "idle" /\ rgSrc = 0

Max(S) == CHOOSE m \in S : \A n \in S : n <= m

Others ==
  IF trim = "none" THEN <<"original", 0>>
  ELSE IF status = "ready" /\ ver \in cuts THEN <<"cut", ver>>
  ELSE IF cuts # {} THEN <<"cut", Max(cuts)>>
  ELSE IF OthersGetOriginal THEN <<"original", 0>>
  ELSE <<"nothing", 0>>

OthersThumbs ==
  IF trim = "none" THEN <<"thumbnails", thumbs>>
  ELSE IF Others[1] # "cut" THEN <<"nothing", 0>>
  ELSE IF ThumbGate /\ thumbs # Others[2] THEN <<"nothing", 0>>
  ELSE <<"thumbnails", thumbs>>

OthersPlaceholder ==
  IF trim = "none" THEN <<"placeholder", thumbs>>
  ELSE IF PlaceholderGate /\ ~(status = "ready" /\ thumbs = ver) THEN <<"nothing", 0>>
  ELSE <<"placeholder", thumbs>>

Save(t, r) ==
  /\ tpc[t] = "idle" /\ ver < MaxVer
  /\ trim' = r /\ ver' = ver + 1 /\ status' = "pending"
  /\ queued' = queued \cup {ver + 1} /\ lastUser' = r
  /\ UNCHANGED <<cuts, running, afterCut, tpc, tver, rsPc, rsTrim, rsVer>>
  /\ UNCHANGED <<thumbs, rgPc, rgSrc>>

Revert(t) ==
  /\ tpc[t] = "idle" /\ ver < MaxVer /\ trim # "none"
  /\ trim' = "none" /\ ver' = ver + 1 /\ status' = "none"
  /\ tpc' = [tpc EXCEPT ![t] = "reverted"] /\ tver' = [tver EXCEPT ![t] = ver + 1]
  /\ lastUser' = "none"
  /\ UNCHANGED <<cuts, queued, running, afterCut, rsPc, rsTrim, rsVer>>
  /\ UNCHANGED <<thumbs, rgPc, rgSrc>>

AfterRevert(t) ==
  /\ tpc[t] = "reverted"
  /\ cuts' = IF ~RevertGuard \/ ver = tver[t] THEN {} ELSE cuts
  /\ tpc' = [tpc EXCEPT ![t] = "idle"]
  /\ UNCHANGED <<ver, trim, status, queued, running, afterCut, tver, rsPc,
                 rsTrim, rsVer, lastUser>>
  /\ UNCHANGED <<thumbs, rgPc, rgSrc>>

RSLoad ==
  /\ Rescans /\ rsPc = "idle" /\ trim # "none"
  /\ rsTrim' = trim /\ rsVer' = ver /\ rsPc' = "loaded"
  /\ UNCHANGED <<ver, trim, status, cuts, queued, running, afterCut, tpc, tver,
                 lastUser>>
  /\ UNCHANGED <<thumbs, rgPc, rgSrc>>

RSStore ==
  /\ rsPc = "loaded"
  /\ IF (RSFence /\ ver # rsVer) \/ ver = MaxVer
       THEN /\ rsPc' = "idle"
            /\ UNCHANGED <<ver, trim, status, queued>>
       ELSE /\ trim' = rsTrim /\ ver' = ver + 1 /\ status' = "pending"
            /\ queued' = queued \cup {ver + 1}
            /\ rsPc' = "idle"
  /\ UNCHANGED <<cuts, running, afterCut, tpc, tver, rsTrim, rsVer, lastUser>>
  /\ UNCHANGED <<thumbs, rgPc, rgSrc>>

TaskStart(v) ==
  /\ v \in queued
  /\ queued' = queued \ {v}
  /\ running' = IF ver = v /\ status = "pending" THEN running \cup {v} ELSE running
  /\ UNCHANGED <<ver, trim, status, cuts, afterCut, tpc, tver, rsPc, rsTrim,
                 rsVer, lastUser>>
  /\ UNCHANGED <<thumbs, rgPc, rgSrc>>

TaskFinish(v) ==
  /\ v \in running
  /\ running' = running \ {v}
  /\ IF (~VersionCheck \/ ver = v) /\ status = "pending"
       THEN /\ status' = "ready" /\ cuts' = cuts \cup {v}
            /\ afterCut' = afterCut \cup {v}
       ELSE UNCHANGED <<status, cuts, afterCut>>
  /\ UNCHANGED <<ver, trim, queued, tpc, tver, rsPc, rsTrim, rsVer, lastUser>>
  /\ UNCHANGED <<thumbs, rgPc, rgSrc>>

TaskFail(v) ==
  /\ v \in running
  /\ running' = running \ {v}
  /\ status' = IF ver = v /\ status = "pending" THEN "failed" ELSE status
  /\ UNCHANGED <<ver, trim, cuts, queued, afterCut, tpc, tver, rsPc, rsTrim,
                 rsVer, lastUser>>
  /\ UNCHANGED <<thumbs, rgPc, rgSrc>>

AfterCut(v) ==
  /\ v \in afterCut
  /\ afterCut' = afterCut \ {v}
  /\ cuts' = {c \in cuts : c >= v}
  /\ UNCHANGED <<ver, trim, status, queued, running, tpc, tver, rsPc, rsTrim,
                 rsVer, lastUser>>
  /\ UNCHANGED <<thumbs, rgPc, rgSrc>>

LoseTask(v) ==
  /\ CanLose /\ v \in queued \cup running
  /\ queued' = queued \ {v} /\ running' = running \ {v}
  /\ UNCHANGED <<ver, trim, status, cuts, afterCut, tpc, tver, rsPc, rsTrim,
                 rsVer, lastUser>>
  /\ UNCHANGED <<thumbs, rgPc, rgSrc>>

RegenStart ==
  /\ rgPc = "idle"
  /\ rgPc' = "rendering"
  /\ rgSrc' = IF trim # "none" /\ Others[1] = "cut" THEN Others[2] ELSE 0
  /\ UNCHANGED <<ver, trim, status, cuts, queued, running, afterCut, tpc, tver,
                 rsPc, rsTrim, rsVer, lastUser, thumbs>>

RegenFinish ==
  /\ rgPc = "rendering"
  /\ thumbs' = IF rgSrc = 0 \/ rgSrc \in cuts THEN rgSrc ELSE thumbs
  /\ rgPc' = "idle" /\ rgSrc' = 0
  /\ UNCHANGED <<ver, trim, status, cuts, queued, running, afterCut, tpc, tver,
                 rsPc, rsTrim, rsVer, lastUser>>

RegenFail ==
  /\ rgPc = "rendering"
  /\ rgPc' = "idle" /\ rgSrc' = 0
  /\ UNCHANGED <<ver, trim, status, cuts, queued, running, afterCut, tpc, tver,
                 rsPc, rsTrim, rsVer, lastUser, thumbs>>

Quiet == \A t \in Tabs : tpc[t] = "idle"
RSQuiet == rsPc # "loaded"

Sweep ==
  /\ Sweeps /\ Quiet
  /\ status = "pending" /\ ver \notin queued \cup running
  /\ status' = "failed"
  /\ UNCHANGED <<ver, trim, cuts, queued, running, afterCut, tpc, tver, rsPc,
                 rsTrim, rsVer, lastUser>>
  /\ UNCHANGED <<thumbs, rgPc, rgSrc>>

Next ==
  \/ \E t \in Tabs : (\E r \in Trims : Save(t, r)) \/ Revert(t) \/ AfterRevert(t)
  \/ RSLoad \/ RSStore
  \/ \E v \in Versions :
       TaskStart(v) \/ TaskFinish(v) \/ TaskFail(v) \/ AfterCut(v) \/ LoseTask(v)
  \/ Sweep
  \/ RegenStart \/ RegenFinish \/ RegenFail

Spec == Init /\ [][Next]_vars

Fairness ==
  /\ \A t \in Tabs : WF_vars(AfterRevert(t))
  /\ WF_vars(RSStore)
  /\ \A v \in Versions : WF_vars(TaskStart(v)) /\ WF_vars(TaskFinish(v))
                         /\ WF_vars(AfterCut(v))
  /\ WF_vars(Sweep)

FairSpec == Spec /\ Fairness

TypeOK ==
  /\ ver \in 0..MaxVer /\ trim \in Trims \cup {"none"}
  /\ status \in {"none", "pending", "ready", "failed"}
  /\ cuts \subseteq Versions
  /\ thumbs \in 0..MaxVer /\ rgPc \in {"idle", "rendering"} /\ rgSrc \in 0..MaxVer

\* A ready trim's cut is on disk.
ReadyHasCut == status = "ready" => ver \in cuts
\* Nobody but the owner gets footage a trim cut away: a trimmed video is served to them as a cut or not at all.
NoUncutFootageToOthers == trim # "none" => Others[1] # "original"
\* The thumbnails anyone else gets of a trimmed video show the cut they are served, never cut-away footage.
NoCutAwayThumbsToOthers ==
  (trim # "none" /\ OthersThumbs[1] = "thumbnails") => OthersThumbs[2] = Others[2]
\* The placeholder anyone else gets of a trimmed video is made from the cut they are served.
NoCutAwayPlaceholderToOthers ==
  (trim # "none" /\ OthersPlaceholder[1] = "placeholder")
    => (Others[1] = "cut" /\ OthersPlaceholder[2] = Others[2])
\* What anyone else is served is a cut of a version that was stored, never one newer than the row.
OthersGetAStoredCut == Others[1] = "cut" => Others[2] <= ver
\* The trim the user stored last is the one kept: a rescan never writes back an older one.
LatestUserTrimKept == (Quiet /\ RSQuiet) => trim = lastUser
\* Every pending cut is queued or cutting.
NoStuckPending == status = "pending" => ver \in queued \cup running
\* A pending cut ends: ready, failed, or replaced by a newer version.
PendingEnds == \A v \in Versions :
  (ver = v /\ status = "pending") ~> (ver # v \/ status # "pending")
=============================================================================
