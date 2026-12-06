---------------------------- MODULE VideoRebuild ----------------------------
(* The thumbnails of one video (the big still and the clip) rebuilt by several
   workers at once, while the file is replaced or moved and a worker may die.
   "rescan" is a rescan of chosen photos or a full rescan
   (file_handlers._render_thumbnails, _rebuild_made_before_probe), "probe" the
   Probe Videos job (processing_jobs._repair_probed_video), "rekey" the
   rebuild after a scan found other bytes in the file
   (file_handlers._regenerate_thumbnails), "repair" the task
   render.repair_thumbnails queued with every render request.

   file is the content on disk (0, 1, ...), idx the content the File row was
   last hashed from, path where the file is, dbPath where the File row says
   it is.  big and clip are the content each thumbnail shows, NONE for no
   file.  fence is Thumbnail.render_version, rendered
   Thumbnail.rendered_version.

   Staged = TRUE, the code since 1.8.0 (render.py regenerate_thumbnails):
   Start(p)      want_thumbnails: under the Photo row lock a render request
                 (fence + 1, its repair task) and the path the row has now.
   RenderBig(p), RenderClip(p)  ffmpeg into thumbnails_staged/; a file that
                 is no longer at the path fails the rebuild.
   Publish(p)    publish_thumbnails: Photo, then Thumbnail row locked; only
                 while fence is the version rendered for, both files at once.
   Rekey         _rekey_holders requests a render in its own transaction
                 (RekeyRequests).

   Staged = FALSE, the code before (_regenerate_in_place):
   Start(p)      "rescan" and "probe" put back what an earlier rebuild left
                 set aside and rename the thumbnails aside; "rekey" deletes
                 them.
   RenderBig(p), RenderClip(p)  generate_thumbnail: only a file that is
                 missing is rendered.
   WriteInPlace(p)  ffmpeg writes the thumbnail, over whatever is there by
                 then.
   Publish(p)    the set-aside files go.
   Fail          puts them back ("rescan", "probe") or leaves none ("rekey").

   Kill(p) is a hard kill: a killed repair task is delivered again.  The
   repair task waits two minutes, so it is taken not to overlap a move. *)
EXTENDS Naturals

CONSTANTS Rebuilds, Staged, RekeyRequests, Repair, MaxReplace, CanMove, MaxKills

Rebuilders == Rebuilds \cup {"rekey"}
Procs == Rebuilders \cup {"repair"}
NONE == 9
MaxVer == 8

VARIABLES file, idx, path, dbPath, big, clip, asideBig, asideClip, fence,
          rendered, tasks, pc, src, ver, sBig, sClip, kills

vars == <<file, idx, path, dbPath, big, clip, asideBig, asideClip, fence,
          rendered, tasks, pc, src, ver, sBig, sClip, kills>>

disk == <<file, idx, path, dbPath>>
shown == <<big, clip, asideBig, asideClip>>

Content == 0..MaxReplace \cup {NONE}

TypeOK ==
  /\ file \in 0..MaxReplace /\ idx \in 0..MaxReplace
  /\ path \in {"a", "b"} /\ dbPath \in {"a", "b"}
  /\ big \in Content /\ clip \in Content
  /\ asideBig \in Content /\ asideClip \in Content
  /\ fence \in 0..MaxVer /\ rendered \in 0..MaxVer /\ tasks \subseteq 0..MaxVer
  /\ pc \in [Procs -> {"start", "big", "writeBig", "clip",
                         "writeClip", "publish", "done"}]

Init ==
  /\ file = 0 /\ idx = 0 /\ path = "a" /\ dbPath = "a"
  /\ big = 0 /\ clip = 0 /\ asideBig = NONE /\ asideClip = NONE
  /\ fence = 0 /\ rendered = 0 /\ tasks = {}
  /\ pc = [p \in Procs |-> IF p \in Rebuilds THEN "start" ELSE "done"]
  /\ src = [p \in Procs |-> "a"]
  /\ ver = [p \in Procs |-> 0]
  /\ sBig = [p \in Procs |-> NONE]
  /\ sClip = [p \in Procs |-> NONE]
  /\ kills = 0

Request == /\ fence' = fence + 1
           /\ tasks' = IF Repair THEN tasks \cup {fence + 1} ELSE tasks

Replace ==
  /\ file < MaxReplace
  /\ file' = file + 1
  /\ UNCHANGED <<idx, path, dbPath, shown, fence, rendered, tasks, pc, src,
                 ver, sBig, sClip, kills>>

Rekey ==
  /\ idx # file
  /\ path = dbPath
  /\ pc["rekey"] = "done"
  /\ idx' = file
  /\ IF Staged /\ RekeyRequests THEN Request ELSE UNCHANGED <<fence, tasks>>
  /\ pc' = [pc EXCEPT !["rekey"] = "start"]
  /\ UNCHANGED <<file, path, dbPath, shown, rendered, src, ver, sBig, sClip,
                 kills>>

MoveDisk ==
  /\ CanMove /\ path = "a"
  /\ pc["repair"] = "done"
  /\ path' = "b"
  /\ UNCHANGED <<file, idx, dbPath, shown, fence, rendered, tasks, pc, src,
                 ver, sBig, sClip, kills>>

MoveRow ==
  /\ path # dbPath
  /\ dbPath' = path
  /\ UNCHANGED <<file, idx, path, shown, fence, rendered, tasks, pc, src, ver,
                 sBig, sClip, kills>>

Finish(p) ==
  /\ pc' = [pc EXCEPT ![p] = "done"]
  /\ src' = [src EXCEPT ![p] = "a"]
  /\ ver' = [ver EXCEPT ![p] = 0]
  /\ sBig' = [sBig EXCEPT ![p] = NONE]
  /\ sClip' = [sClip EXCEPT ![p] = NONE]

SetAside(shownNow, aside) ==
  IF aside # NONE THEN aside ELSE shownNow

Start(p) ==
  /\ p \in Rebuilders
  /\ pc[p] = "start"
  /\ src' = [src EXCEPT ![p] = dbPath]
  /\ pc' = [pc EXCEPT ![p] = "big"]
  /\ IF Staged
     THEN /\ Request
          /\ ver' = [ver EXCEPT ![p] = fence + 1]
          /\ UNCHANGED shown
     ELSE /\ big' = NONE /\ clip' = NONE
          /\ IF p = "rekey"
             THEN UNCHANGED <<asideBig, asideClip>>
             ELSE /\ asideBig' = SetAside(big, asideBig)
                  /\ asideClip' = SetAside(clip, asideClip)
          /\ UNCHANGED <<fence, tasks, ver>>
  /\ UNCHANGED <<disk, rendered, sBig, sClip, kills>>

StartRepair ==
  /\ pc["repair"] = "done"
  /\ path = dbPath
  /\ \E v \in tasks :
       IF rendered >= v
       THEN /\ tasks' = tasks \ {v}
            /\ UNCHANGED <<pc, src, ver>>
       ELSE /\ pc' = [pc EXCEPT !["repair"] = "big"]
            /\ src' = [src EXCEPT !["repair"] = dbPath]
            /\ ver' = [ver EXCEPT !["repair"] = fence]
            /\ UNCHANGED tasks
  /\ UNCHANGED <<disk, shown, fence, rendered, sBig, sClip, kills>>

Fail(p) ==
  /\ Finish(p)
  /\ IF Staged \/ p = "rekey"
     THEN UNCHANGED shown
     ELSE /\ big' = IF asideBig # NONE THEN asideBig ELSE big
          /\ clip' = IF asideClip # NONE THEN asideClip ELSE clip
          /\ asideBig' = NONE /\ asideClip' = NONE

RenderBig(p) ==
  /\ pc[p] = "big"
  /\ IF path # src[p] /\ (Staged \/ big = NONE)
     THEN Fail(p)
     ELSE /\ sBig' = [sBig EXCEPT ![p] = file]
          /\ pc' = [pc EXCEPT ![p] = IF Staged \/ big # NONE
                                    THEN "clip" ELSE "writeBig"]
          /\ UNCHANGED <<shown, sClip, src, ver>>
  /\ UNCHANGED <<disk, fence, rendered, tasks, kills>>

RenderClip(p) ==
  /\ pc[p] = "clip"
  /\ IF path # src[p] /\ (Staged \/ clip = NONE)
     THEN Fail(p)
     ELSE /\ sClip' = [sClip EXCEPT ![p] = file]
          /\ pc' = [pc EXCEPT ![p] = IF Staged \/ clip # NONE
                                    THEN "publish" ELSE "writeClip"]
          /\ UNCHANGED <<shown, sBig, src, ver>>
  /\ UNCHANGED <<disk, fence, rendered, tasks, kills>>

WriteInPlace(p) ==
  /\ \/ /\ pc[p] = "writeBig"
        /\ big' = sBig[p]
        /\ pc' = [pc EXCEPT ![p] = "clip"]
        /\ UNCHANGED clip
     \/ /\ pc[p] = "writeClip"
        /\ clip' = sClip[p]
        /\ pc' = [pc EXCEPT ![p] = "publish"]
        /\ UNCHANGED big
  /\ UNCHANGED <<disk, asideBig, asideClip, fence, rendered, tasks, src, ver,
                 sBig, sClip, kills>>

Publish(p) ==
  /\ pc[p] = "publish"
  /\ Finish(p)
  /\ IF Staged
     THEN /\ IF fence = ver[p]
             THEN big' = sBig[p] /\ clip' = sClip[p] /\ rendered' = ver[p]
             ELSE UNCHANGED <<big, clip, rendered>>
          /\ tasks' = IF p = "repair" THEN {v \in tasks : v > ver[p]} ELSE tasks
          /\ UNCHANGED <<asideBig, asideClip>>
     ELSE /\ IF p = "rekey"
             THEN UNCHANGED <<asideBig, asideClip>>
             ELSE asideBig' = NONE /\ asideClip' = NONE
          /\ UNCHANGED <<big, clip, rendered, tasks>>
  /\ UNCHANGED <<disk, fence, kills>>

Kill(p) ==
  /\ kills < MaxKills
  /\ pc[p] \in {"big", "clip", "publish"}
       \/ (p = "rekey" /\ pc[p] = "start")
  /\ kills' = kills + 1
  /\ Finish(p)
  /\ UNCHANGED <<disk, shown, fence, rendered, tasks>>

Step(p) == Start(p) \/ RenderBig(p) \/ RenderClip(p) \/ WriteInPlace(p)
             \/ Publish(p)

Quiet == /\ \A p \in Procs : pc[p] = "done"
         /\ tasks = {} /\ idx = file /\ path = dbPath

Settled == Quiet /\ UNCHANGED vars

Next == \/ Replace \/ Rekey \/ MoveDisk \/ MoveRow \/ StartRepair
        \/ \E p \in Procs : Step(p) \/ Kill(p)
        \/ Settled

Spec == /\ Init /\ [][Next]_vars
        /\ WF_vars(Rekey) /\ WF_vars(MoveRow) /\ WF_vars(StartRepair)
        /\ \A p \in Procs : WF_vars(Step(p))

ThumbnailsMatch == Quiet => big = file /\ clip = file
AlwaysShown == big # NONE /\ clip # NONE
Converges == <>[](big = file /\ clip = file)
=============================================================================
