---- MODULE ScanMissing ----
\* Promise (mount_watch.py, missing_guard.py, files.py, #2195): a share that
\* drops is never taken for files deleted. Stated per photo: a photo's file is
\* detached or the photo deleted only on the word of a disk check, made by
\* that same pass, that found the file gone while it really was gone, not
\* because its share was down. And files deleted on purpose are still flagged
\* and removed.
\*
\* One library root holds the photos in Nas (a share mounted below the root)
\* and the rest (on the root's own disk). The share is in one of five states:
\*   real         mounted and answering;
\*   remount      the same share mounted again on a new device number (an NFS
\*                remount, a USB disk on another port);
\*   stale        in the mount table, but every stat fails (EIO, ESTALE: a soft
\*                NFS mount that timed out);
\*   placeholder  in the mount table, but the mount is the host's empty-looking
\*                mount-point folder with a placeholder file in it (a Docker bind
\*                mount made while the host share was down): another identity;
\*   none         not in the mount table (unmounted, a placeholder left behind).
\* The mount-point folder under the share may hold stray files the tally sees
\* while the share is down: Strays, files at the path of a known photo, and
\* Fresh, photos a scan imported from that folder after the share was last
\* confirmed (unknown to the rule that learns an identity). Nested photos sit
\* on a second share mounted inside the first one, which stays mounted on its
\* own device whatever the outer share does.
\* Four passes run one after the other, each the same three steps:
\*   Stat   ask the disk for each photo's file, one photo per step (I/O);
\*   Check  read the mount table and compare it with the mounts remembered;
\*   Write  change the database, one photo per step, under the row lock.
\* tally   scan_missing_photos: _MissingTally.check, then leave_out_unmounted,
\*         remember and too_many_missing (Write is Decide);
\* detach  scan_jobs._detach_missing (same MountWatch as the tally);
\* watch   POST /api/scan-files/ removed_paths (a MountWatch of its own);
\* delete  auto_albums.delete_missing_photos (a MountWatch of its own), then
\*         _lock_still_missing under the lock.
\* Meanwhile the share drops (to any state in DropsTo) and comes back, the
\* user puts a file back, and a scan relinks a flagged photo.
\*
\* Switches:
\* Guard "identity": MountWatch, a remembered mount point that is not mounted,
\*   or mounted with another identity (device, fs type, source), or not
\*   readable, holds its photos back. Learn says when a changed identity is
\*   accepted: "known" (the code) when no file was known under the mount point
\*   (nothing there can be flagged wrongly), or when the tally found more than
\*   half of the files known under it, nested mounts left out, on the new
\*   device; "any" (the third version) when it found any file there; "source"
\*   when the source is the same, or by the known-files rule. CountNested: the
\*   known files include those of the nested mount (the fourth version).
\*   HalfIsEnough: exactly half is enough (the fourth version). SameSourcePlaceholder: the
\*   placeholder shows the share's source (a NAS exporting an empty folder).
\*   "path": the second version of this fix, which remembered mount point paths
\*   only. "sentinel": the first version, one known file per root. "none".
\* ErrnoAware: a stat that fails with another error than ENOENT/ENOTDIR leaves
\*   the file unknown, never gone (FALSE: os.path.exists, which says gone).
\* Remembered: what the user's LibraryMount rows hold when the job starts
\*   ("none": the first scan after the update).
\* CheckAfterStat, LockRecheck, DeleteStats: as before.
\*
\* FolderChanged: the desktop program, after another folder was chosen with the
\*   photos of the old one kept. The share is then an external drive that no
\*   library root holds: MountWatch neither reads nor remembers its mount, and
\*   too_many_missing is the only other guard. A drop is the drive unplugged
\*   ("none"), or another drive connected under the same letter or name
\*   ("other"); Strays are the known photos a copy on that drive holds.
\*   DriveRule says what MountWatch.check holds back (library_drives.away):
\*   "connected" what lies on a drive that is not connected
\*   (allowed_folders.UnpluggedDrives); "content" also what lies on a drive
\*   where no known photo is found, the rule when the drive's identity was
\*   never read; "anyphoto" the same with any photo, also one a scan imported
\*   from that drive (Fresh); "identity" also what lies on a drive with another
\*   identity than the one remembered for it, and "content" while none is;
\*   "none" nothing. The same rules hold for a drive that holds the library
\*   folder itself where the system has no mount table for it (Windows).
\* LearnDrive: when the tally makes the connected drive the remembered one
\*   (LibraryDrives.remember): "all" (the code) when no file of the folder was
\*   gone, "half" (the first version) when more than half of the known ones
\*   were there, "never". A check during which the drive was swapped is left
\*   out (countedOn); out and back again within one check is not modelled
\*   (MaxFlaps 1).
\*
\* Model assumption: a share that leaves the mount table, or turns into the
\* placeholder, stays so until the next mount check after a stat that found a
\* file gone below it (Return). A failing stat needs no such assumption.
EXTENDS Naturals, FiniteSets

CONSTANTS N, Nas, Nested, Fresh, Strays, CountNested, HalfIsEnough, Deliberate, Floor, FracNum, FracDen, MaxFlaps,
          MaxRestores, DropsTo, InitMount, Remembered, Guard, Learn,
          SameSourcePlaceholder, ErrnoAware, CheckAfterStat, LockRecheck,
          DeleteStats, FolderChanged, DriveRule, LearnDrive

VARIABLES mount, known, seenUnder, onDisk, pass, step, todo, gone, evidence,
          down, sentinel, flagged, deleted, flaps, restores, pending,
          backAtStart, bad, badLinked, badRestored, photoDrive, countedOn

vars == <<mount, known, seenUnder, onDisk, pass, step, todo, gone, evidence,
          down, sentinel, flagged, deleted, flaps, restores, pending,
          backAtStart, bad, badLinked, badRestored, photoDrive, countedOn>>

Photos == 1..N
States == {"real", "remount", "stale", "placeholder", "other", "none"}
Identities == {"real", "real2", "placeholder", "none"}
Passes == {"tally", "detach", "watch", "delete", "done", "failed"}
Steps == {"stat", "check", "write"}
Evidence == {"none", "gone", "false"}
Drives == {"none", "real", "other"}

TypeOK ==
  /\ mount \in States
  /\ known \in Identities
  /\ seenUnder \subseteq (Identities \X Photos)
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
  /\ photoDrive \in Drives
  /\ countedOn \in Drives

Min(S) == CHOOSE x \in S : \A y \in S : x <= y

\* The identity read_mount_table shows for the share's mount point.
Identity(s) == CASE s \in {"real", "stale"} -> "real"
                 [] s = "remount" -> "real2"
                 [] s = "placeholder" -> "placeholder"
                 [] OTHER -> "none"

Source(i) == CASE i \in {"real", "real2"} -> "share"
               [] i = "placeholder" -> IF SameSourcePlaceholder THEN "share" ELSE "host"
               [] OTHER -> "none"

\* Whether the photo's file is really on the share.
OnShare(p) == onDisk[p] /\ p \notin Fresh

\* What os.stat answers for the photo's file.
StatOf(p) ==
  IF p \notin Nas \/ p \in Nested THEN (IF onDisk[p] THEN "present" ELSE "gone")
  ELSE CASE mount = "stale" -> "error"
         [] mount \in {"real", "remount"} -> IF OnShare(p) THEN "present" ELSE "gone"
         [] OTHER -> IF p \in Strays \cup Fresh THEN "present" ELSE "gone"

Exists(p) == StatOf(p) = "present"

FirstStep == IF CheckAfterStat THEN "stat" ELSE "check"
NoEvidence == [p \in Photos |-> "none"]

Init ==
  /\ mount = InitMount
  /\ known = IF Remembered # "none" THEN Remembered ELSE Identity(InitMount)
  /\ seenUnder = {}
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
  /\ photoDrive = IF DriveRule = "identity" /\ Remembered # "none" THEN "real" ELSE "none"
  /\ countedOn = "none"

Active == pass \notin {"done", "failed"}

TrustsFlag == pass = "delete" /\ ~DeleteStats

TakenAsGone(p) == StatOf(p) = "gone" \/ (StatOf(p) = "error" /\ ~ErrnoAware)

\* missing_files / _back_on_disk for the next photo of the pass.
Stat ==
  /\ Active
  /\ step = "stat"
  /\ todo # {}
  /\ LET p == Min(todo) IN
       /\ todo' = todo \ {p}
       /\ IF TrustsFlag
          THEN UNCHANGED <<gone, evidence, sentinel, pending, seenUnder>>
          ELSE IF Exists(p)
          THEN /\ sentinel' = IF Guard = "sentinel" /\ pass = "tally" /\ sentinel = 0
                              THEN p ELSE sentinel
               /\ seenUnder' = IF pass = "tally" /\ p \in Nas
                               THEN seenUnder \cup {<<Identity(mount), p>>}
                               ELSE seenUnder
               /\ UNCHANGED <<gone, evidence, pending>>
          ELSE IF TakenAsGone(p)
          THEN /\ gone' = gone \cup {p}
               /\ evidence' = [evidence EXCEPT ![p] = IF OnShare(p) THEN "false" ELSE "gone"]
               /\ pending' = (pending \/ (p \in Nas /\ StatOf(p) = "gone"
                                          /\ mount \in {"placeholder", "other", "none"}))
               /\ UNCHANGED <<sentinel, seenUnder>>
          ELSE UNCHANGED <<gone, evidence, sentinel, pending, seenUnder>>
  /\ UNCHANGED <<mount, known, onDisk, pass, step, down, flagged, deleted, flaps,
                 restores, backAtStart, bad, badLinked, badRestored>>

StatsDone ==
  /\ Active
  /\ step = "stat"
  /\ todo = {}
  /\ step' = IF CheckAfterStat THEN "check" ELSE "write"
  /\ todo' = gone
  /\ UNCHANGED <<mount, known, seenUnder, onDisk, pass, gone, evidence, down,
                 sentinel, flagged, deleted, flaps, restores, pending,
                 backAtStart, bad, badLinked, badRestored>>

Current == Identity(mount)
KnownNas == Nas \ Fresh
SeenUnder(i) == {p \in Nas : <<i, p>> \in seenUnder}
KnownTotal == Cardinality(IF CountNested THEN KnownNas ELSE KnownNas \ Nested)
KnownSeen == Cardinality((SeenUnder(Current) \cap KnownNas) \ Nested)
KnownRule ==
  IF HalfIsEnough
  THEN KnownSeen > 0 /\ KnownSeen * 2 >= KnownTotal
  ELSE KnownTotal = 0 \/ KnownSeen * 2 > KnownTotal
Relearned ==
  CASE Learn = "known" -> KnownRule
    [] Learn = "any" -> SeenUnder(Current) # {}
    [] OTHER -> Source(Current) = Source(known) \/ KnownRule
Changed == Current # "none" /\ known # "none" /\ Current # known

KnownPhotosThere == \E p \in KnownNas : Exists(p)
AnyPhotoThere == \E p \in Nas : Exists(p)
Drive == CASE mount \in {"real", "remount"} -> "real"
           [] mount = "other" -> "other"
           [] OTHER -> "none"
DriveAway ==
  CASE DriveRule = "connected" -> mount = "none"
    [] DriveRule = "content" -> mount = "none" \/ ~KnownPhotosThere
    [] DriveRule = "anyphoto" -> mount = "none" \/ ~AnyPhotoThere
    [] DriveRule = "identity" ->
         \/ mount = "none"
         \/ IF photoDrive = "none" THEN ~KnownPhotosThere ELSE Drive # photoDrive
    [] OTHER -> FALSE

\* MountWatch.check (Guard "identity"), the paths-only check of the second
\* version, or the sentinel check of the first. After a change of folder only
\* the rule for drives sees the drive.
Check ==
  /\ Active
  /\ step = "check"
  /\ down' = CASE FolderChanged -> DriveAway
               [] Guard = "identity" ->
                    \/ (Current = "none" /\ known # "none")
                    \/ (Changed /\ ~Relearned)
                    \/ mount = "stale"
               [] Guard = "path" ->
                    \/ (Current = "none" /\ known # "none")
                    \/ mount = "stale"
               [] Guard = "sentinel" -> ~(sentinel # 0 /\ Exists(sentinel))
               [] OTHER -> FALSE
  /\ known' = IF Current # "none" /\ (known = "none" \/ Guard # "identity" \/ Relearned)
              THEN Current ELSE known
  /\ pending' = FALSE
  /\ step' = IF CheckAfterStat THEN "write" ELSE "stat"
  /\ UNCHANGED <<mount, seenUnder, onDisk, pass, todo, gone, evidence, sentinel,
                 flagged, deleted, flaps, restores, backAtStart, bad, badLinked,
                 badRestored>>

Held(p) == Guard \in {"identity", "path"} /\ down /\ p \in Nas

TooMany(S) == Cardinality(S) > Floor /\ Cardinality(S) * FracDen > FracNum * N

\* Start the next pass over the photos T.
Begin(next, T) ==
  /\ pass' = next
  /\ step' = FirstStep
  /\ todo' = T
  /\ gone' = IF next = "delete" /\ ~DeleteStats THEN T ELSE {}
  /\ evidence' = IF next = "delete" /\ ~DeleteStats THEN evidence ELSE NoEvidence
  /\ sentinel' = IF Guard = "sentinel" /\ next = "delete"
                 THEN LET present == {p \in Photos \ flagged : Exists(p)} IN
                        IF present = {} THEN 0 ELSE Min(present)
                 ELSE sentinel
  /\ seenUnder' = IF next = "detach" THEN seenUnder ELSE {}
  /\ backAtStart' = IF next = "delete" THEN {p \in flagged : OnShare(p)} ELSE backAtStart

\* leave_out_unmounted, then too_many_missing.
Decide ==
  /\ pass = "tally"
  /\ step = "write"
  /\ LET kept == {p \in gone : ~Held(p)} IN
       IF (Guard = "sentinel" /\ down /\ gone # {}) \/ TooMany(kept)
       THEN /\ pass' = "failed"
            /\ UNCHANGED <<step, todo, gone, evidence, sentinel, seenUnder,
                           backAtStart>>
       ELSE Begin("detach", kept)
  /\ UNCHANGED <<mount, known, onDisk, down, flagged, deleted, flaps, restores,
                 pending, bad, badLinked, badRestored>>

NextPass ==
  CASE pass = "detach" -> Begin("watch", Photos \ flagged)
    [] pass = "watch" -> Begin("delete", flagged)
    [] OTHER -> /\ pass' = "done"
                /\ UNCHANGED <<step, todo, gone, evidence, sentinel, seenUnder,
                               backAtStart>>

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
          /\ badRestored' = (badRestored \/ (p \in backAtStart /\ OnShare(p)))
          /\ UNCHANGED pass

Write ==
  /\ pass \in {"detach", "watch", "delete"}
  /\ step = "write"
  /\ IF todo = {}
     THEN /\ NextPass
          /\ UNCHANGED <<flagged, deleted, bad, badLinked, badRestored>>
     ELSE /\ WriteOne(Min(todo))
          /\ UNCHANGED <<step, gone, evidence, sentinel, seenUnder, backAtStart>>
  /\ UNCHANGED <<mount, known, onDisk, down, flaps, restores, pending>>

Drop(s) ==
  /\ Active
  /\ mount \in {"real", "remount"}
  /\ flaps < MaxFlaps
  /\ mount' = s
  /\ flaps' = flaps + 1
  /\ UNCHANGED <<known, seenUnder, onDisk, pass, step, todo, gone, evidence,
                 down, sentinel, flagged, deleted, restores, pending,
                 backAtStart, bad, badLinked, badRestored>>

Return ==
  /\ Active
  /\ mount # "real"
  /\ ~pending
  /\ flaps < MaxFlaps
  /\ mount' = "real"
  /\ flaps' = flaps + 1
  /\ UNCHANGED <<known, seenUnder, onDisk, pass, step, todo, gone, evidence,
                 down, sentinel, flagged, deleted, restores, pending,
                 backAtStart, bad, badLinked, badRestored>>

\* The user puts a file back.
Restore(p) ==
  /\ Active
  /\ restores < MaxRestores
  /\ ~onDisk[p]
  /\ onDisk' = [onDisk EXCEPT ![p] = TRUE]
  /\ restores' = restores + 1
  /\ UNCHANGED <<mount, known, seenUnder, pass, step, todo, gone, evidence,
                 down, sentinel, flagged, deleted, flaps, pending, backAtStart,
                 bad, badLinked, badRestored>>

\* Another scan finds the file of a flagged photo on disk and relinks it.
Relink(p) ==
  /\ Active
  /\ p \in flagged
  /\ Exists(p)
  /\ flagged' = flagged \ {p}
  /\ UNCHANGED <<mount, known, seenUnder, onDisk, pass, step, todo, gone,
                 evidence, down, sentinel, deleted, flaps, restores, pending,
                 backAtStart, bad, badLinked, badRestored>>

\* LibraryDrives.counted and remember: which drive the files are counted on,
\* and at the end of the tally the drive that becomes the photo drive.
Confirmed ==
  CASE LearnDrive = "all" -> gone \cap Nas = {}
    [] LearnDrive = "half" ->
         KnownNas = {} \/ 2 * Cardinality(KnownNas \ gone) > Cardinality(KnownNas)
    [] OTHER -> FALSE

DriveLearned == Drive # "none" /\ Drive = countedOn /\ Confirmed

DriveMemory ==
  /\ countedOn' = IF pass = "tally" /\ step = "stat" /\ countedOn = "none"
                      /\ todo # {} /\ Min(todo) \in Nas
                   THEN Drive ELSE countedOn
  /\ photoDrive' = IF pass = "tally" /\ pass' # "tally" /\ DriveLearned
                    THEN Drive ELSE photoDrive

Finished == ~Active /\ UNCHANGED vars

Step ==
  \/ Stat \/ StatsDone \/ Check \/ Decide \/ Write \/ Return
  \/ \E s \in DropsTo : Drop(s)
  \/ \E p \in Photos : Restore(p) \/ Relink(p)
  \/ Finished

Next == Step /\ DriveMemory

Spec == Init /\ [][Next]_vars

\* Nothing is detached or deleted on a check that saw a dropped share.
NoFalseMissing == ~bad

\* The delete removes only photos still flagged missing when it locks them.
NoDeleteOfLinked == ~badLinked

\* The delete keeps a photo whose file was back before it started.
NoDeleteOfRestored == ~badRestored

\* With the share up and no drop or restore, the job ends, and the photos
\* deleted on purpose are removed, unless too_many_missing refuses them.
DeliberateDeleteFlagged ==
  (InitMount \in {"real", "remount"} /\ Fresh = {} /\ ~Active /\ flaps = 0
   /\ restores = 0) =>
    IF TooMany(Deliberate)
    THEN pass = "failed"
    ELSE pass = "done" /\ deleted = Deliberate

\* The same share on a new device, with its files there, is learned again.
RemountLearned ==
  (InitMount = "remount" /\ pass = "done" /\ flaps = 0 /\ restores = 0) =>
    known = "real2"
====
