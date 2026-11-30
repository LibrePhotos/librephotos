---- MODULE ScanMissing ----
\* Promise (mount_watch.py, missing_guard.py, #2195): a share that drops is
\* never taken for files deleted. Stated per photo: a photo's file is detached
\* or the photo deleted only on the word of a check, made by that same pass,
\* that found the file gone while it really was gone, not because its share
\* was down. And files deleted on purpose are still flagged and removed.
\*
\* One library root holds the photos in Nas (a share mounted below the root,
\* which can drop and come back) and the rest (on the root's own disk). Four
\* passes run one after the other, each the same three steps:
\*   Stat   ask the disk for each photo's file, one photo per step (I/O);
\*   Check  read the mount table and check each mount point (I/O);
\*   Write  change the database, one photo per step, under the row lock.
\* tally   scan_missing_photos: _MissingTally.check per photo, then
\*         leave_out_unmounted, then too_many_missing (Write is Decide);
\* detach  scan_jobs._detach_missing: missing_files again, check, detach;
\* watch   POST /api/scan-files/ removed_paths: removed_paths.plan_removal
\*         (stats, then the mount check) and detach_removed;
\* delete  auto_albums.delete_missing_photos: _gone_from_disk (stats, then
\*         the mount check), then _lock_still_missing under the lock.
\* Meanwhile the share drops and comes back, the user puts a file back, and a
\* scan relinks a flagged photo whose file is on disk.
\*
\* Switches:
\* Guard "mounts": the mount table (MountWatch): a mount point seen before
\*   that is not mounted now holds its photos back. "sentinel": the round-1
\*   code, one known file per root: the root is fine while that file is on
\*   disk, and a root without one fails the job. "none": no check.
\* CheckAfterStat: the mount check comes after the stats of the pass (FALSE:
\*   before them).
\* LockRecheck: the delete asks the database again under the lock whether
\*   the photo is still flagged missing (FALSE: it deletes what it listed).
\* DeleteStats: the delete asks the disk itself (FALSE: it trusts the flag).
\*
\* Model assumption: a share that drops stays down until the next mount check
\* after a stat that found it down (Return). The stats of one batch and the
\* check after them are a few system calls apart; a share that drops and comes
\* back in between is not seen, and nothing in user space can see it.
EXTENDS Naturals, FiniteSets

CONSTANTS N, Nas, Deliberate, Floor, FracNum, FracDen, MaxFlaps, MaxRestores,
          Guard, CheckAfterStat, LockRecheck, DeleteStats

VARIABLES mounted, onDisk, pass, step, todo, gone, evidence, down, sentinel,
          flagged, deleted, flaps, restores, pending, backAtStart,
          bad, badLinked, badRestored

vars == <<mounted, onDisk, pass, step, todo, gone, evidence, down, sentinel,
          flagged, deleted, flaps, restores, pending, backAtStart,
          bad, badLinked, badRestored>>

Photos == 1..N
Passes == {"tally", "detach", "watch", "delete", "done", "failed"}
Steps == {"stat", "check", "write"}
Evidence == {"none", "gone", "false"}

TypeOK ==
  /\ mounted \in BOOLEAN
  /\ onDisk \in [Photos -> BOOLEAN]
  /\ pass \in Passes
  /\ step \in Steps
  /\ todo \subseteq Photos
  /\ gone \subseteq Photos
  /\ evidence \in [Photos -> Evidence]
  /\ down \in BOOLEAN
  /\ sentinel \in 0..N
  /\ flagged \subseteq Photos
  /\ deleted \subseteq Photos
  /\ flaps \in 0..MaxFlaps
  /\ restores \in 0..MaxRestores
  /\ pending \in BOOLEAN
  /\ backAtStart \subseteq Photos
  /\ bad \in BOOLEAN
  /\ badLinked \in BOOLEAN
  /\ badRestored \in BOOLEAN

Min(S) == CHOOSE x \in S : \A y \in S : x <= y

\* What os.path.exists answers.
Exists(p) == onDisk[p] /\ (p \notin Nas \/ mounted)

FirstStep == IF CheckAfterStat THEN "stat" ELSE "check"
NoEvidence == [p \in Photos |-> "none"]

Init ==
  /\ mounted = TRUE
  /\ onDisk = [p \in Photos |-> p \notin Deliberate]
  /\ pass = "tally"
  /\ step = FirstStep
  /\ todo = Photos
  /\ gone = {}
  /\ evidence = NoEvidence
  /\ down = FALSE
  /\ sentinel = 0
  /\ flagged = {}
  /\ deleted = {}
  /\ flaps = 0
  /\ restores = 0
  /\ pending = FALSE
  /\ backAtStart = {}
  /\ bad = FALSE
  /\ badLinked = FALSE
  /\ badRestored = FALSE

Active == pass \notin {"done", "failed"}

TrustsFlag == pass = "delete" /\ ~DeleteStats

\* missing_files / _back_on_disk for the next photo of the pass.
Stat ==
  /\ Active
  /\ step = "stat"
  /\ todo # {}
  /\ LET p == Min(todo) IN
       /\ todo' = todo \ {p}
       /\ IF TrustsFlag
          THEN UNCHANGED <<gone, evidence, sentinel, pending>>
          ELSE IF Exists(p)
          THEN /\ sentinel' = IF Guard = "sentinel" /\ pass = "tally" /\ sentinel = 0
                              THEN p ELSE sentinel
               /\ UNCHANGED <<gone, evidence, pending>>
          ELSE /\ gone' = gone \cup {p}
               /\ evidence' = [evidence EXCEPT ![p] = IF onDisk[p] THEN "false" ELSE "gone"]
               /\ pending' = (pending \/ p \in Nas)
               /\ UNCHANGED sentinel
  /\ UNCHANGED <<mounted, onDisk, pass, step, down, flagged, deleted, flaps,
                 restores, backAtStart, bad, badLinked, badRestored>>

StatsDone ==
  /\ Active
  /\ step = "stat"
  /\ todo = {}
  /\ step' = IF CheckAfterStat THEN "check" ELSE "write"
  /\ todo' = gone
  /\ UNCHANGED <<mounted, onDisk, pass, gone, evidence, down, sentinel, flagged,
                 deleted, flaps, restores, pending, backAtStart, bad, badLinked,
                 badRestored>>

\* MountWatch.check (Guard "mounts"), or the round-1 sentinel check.
Check ==
  /\ Active
  /\ step = "check"
  /\ down' = CASE Guard = "mounts" -> ~mounted
               [] Guard = "sentinel" -> ~(sentinel # 0 /\ Exists(sentinel))
               [] OTHER -> FALSE
  /\ pending' = FALSE
  /\ step' = IF CheckAfterStat THEN "write" ELSE "stat"
  /\ UNCHANGED <<mounted, onDisk, pass, todo, gone, evidence, sentinel, flagged,
                 deleted, flaps, restores, backAtStart, bad, badLinked,
                 badRestored>>

Held(p) == Guard = "mounts" /\ down /\ p \in Nas

TooMany(S) == Cardinality(S) > Floor /\ Cardinality(S) * FracDen > FracNum * N

\* Start the next pass over the photos T.
Begin(next, T) ==
  /\ pass' = next
  /\ step' = FirstStep
  /\ todo' = T
  /\ gone' = IF next = "delete" /\ ~DeleteStats THEN T ELSE {}
  /\ evidence' = IF next = "delete" /\ ~DeleteStats THEN evidence ELSE NoEvidence
  /\ sentinel' = IF Guard = "sentinel" /\ next = "delete"
                 THEN LET known == {p \in Photos \ flagged : Exists(p)} IN
                        IF known = {} THEN 0 ELSE Min(known)
                 ELSE sentinel
  /\ backAtStart' = IF next = "delete" THEN {p \in flagged : onDisk[p]} ELSE backAtStart

\* leave_out_unmounted, then too_many_missing.
Decide ==
  /\ pass = "tally"
  /\ step = "write"
  /\ LET kept == {p \in gone : ~Held(p)} IN
       IF (Guard = "sentinel" /\ down /\ gone # {}) \/ TooMany(kept)
       THEN /\ pass' = "failed"
            /\ UNCHANGED <<step, todo, gone, evidence, sentinel, backAtStart>>
       ELSE Begin("detach", kept)
  /\ UNCHANGED <<mounted, onDisk, down, flagged, deleted, flaps, restores,
                 pending, bad, badLinked, badRestored>>

NextPass ==
  CASE pass = "detach" -> Begin("watch", Photos \ flagged)
    [] pass = "watch" -> Begin("delete", flagged)
    [] OTHER -> /\ pass' = "done"
                /\ UNCHANGED <<step, todo, gone, evidence, sentinel, backAtStart>>

\* detach_missing_files / detach_removed / the delete of one photo.
WriteOne(p) ==
  /\ todo' = todo \ {p}
  /\ IF Held(p)
     THEN UNCHANGED <<pass, flagged, deleted, bad, badLinked, badRestored>>
     ELSE IF Guard = "sentinel" /\ down
     THEN /\ pass' = "failed"
          /\ UNCHANGED <<flagged, deleted, bad, badLinked, badRestored>>
     ELSE IF pass # "delete"
     THEN /\ flagged' = flagged \cup {p}
          /\ bad' = (bad \/ evidence[p] = "false")
          /\ UNCHANGED <<pass, deleted, badLinked, badRestored>>
     ELSE IF LockRecheck /\ p \notin flagged
     THEN UNCHANGED <<pass, flagged, deleted, bad, badLinked, badRestored>>
     ELSE /\ deleted' = deleted \cup {p}
          /\ flagged' = flagged \ {p}
          /\ bad' = (bad \/ evidence[p] = "false")
          /\ badLinked' = (badLinked \/ p \notin flagged)
          /\ badRestored' = (badRestored \/ (p \in backAtStart /\ onDisk[p]))
          /\ UNCHANGED pass

Write ==
  /\ pass \in {"detach", "watch", "delete"}
  /\ step = "write"
  /\ IF todo = {}
     THEN /\ NextPass
          /\ UNCHANGED <<flagged, deleted, bad, badLinked, badRestored>>
     ELSE /\ WriteOne(Min(todo))
          /\ UNCHANGED <<step, gone, evidence, sentinel, backAtStart>>
  /\ UNCHANGED <<mounted, onDisk, down, flaps, restores, pending>>

Drop ==
  /\ Active
  /\ mounted
  /\ flaps < MaxFlaps
  /\ mounted' = FALSE
  /\ flaps' = flaps + 1
  /\ UNCHANGED <<onDisk, pass, step, todo, gone, evidence, down, sentinel,
                 flagged, deleted, restores, pending, backAtStart, bad,
                 badLinked, badRestored>>

Return ==
  /\ Active
  /\ ~mounted
  /\ ~pending
  /\ flaps < MaxFlaps
  /\ mounted' = TRUE
  /\ flaps' = flaps + 1
  /\ UNCHANGED <<onDisk, pass, step, todo, gone, evidence, down, sentinel,
                 flagged, deleted, restores, pending, backAtStart, bad,
                 badLinked, badRestored>>

\* The user puts a file back.
Restore(p) ==
  /\ Active
  /\ restores < MaxRestores
  /\ ~onDisk[p]
  /\ onDisk' = [onDisk EXCEPT ![p] = TRUE]
  /\ restores' = restores + 1
  /\ UNCHANGED <<mounted, pass, step, todo, gone, evidence, down, sentinel,
                 flagged, deleted, flaps, pending, backAtStart, bad, badLinked,
                 badRestored>>

\* Another scan finds the file of a flagged photo on disk and relinks it.
Relink(p) ==
  /\ Active
  /\ p \in flagged
  /\ Exists(p)
  /\ flagged' = flagged \ {p}
  /\ UNCHANGED <<mounted, onDisk, pass, step, todo, gone, evidence, down,
                 sentinel, deleted, flaps, restores, pending, backAtStart, bad,
                 badLinked, badRestored>>

Finished == ~Active /\ UNCHANGED vars

Next ==
  \/ Stat \/ StatsDone \/ Check \/ Decide \/ Write \/ Drop \/ Return
  \/ \E p \in Photos : Restore(p) \/ Relink(p)
  \/ Finished

Spec == Init /\ [][Next]_vars

\* Nothing is detached or deleted on a check that saw a dropped share.
NoFalseMissing == ~bad

\* The delete removes only photos still flagged missing when it locks them.
NoDeleteOfLinked == ~badLinked

\* The delete keeps a photo whose file was back before it started.
NoDeleteOfRestored == ~badRestored

\* Without a drop or a restore, the job ends, and the photos deleted on
\* purpose are removed, unless too_many_missing refuses them.
DeliberateDeleteFlagged ==
  (~Active /\ flaps = 0 /\ restores = 0) =>
    IF TooMany(Deliberate)
    THEN pass = "failed"
    ELSE pass = "done" /\ deleted = Deliberate
====
