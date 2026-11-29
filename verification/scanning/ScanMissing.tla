---- MODULE ScanMissing ----
\* Promise (missing_guard.py docstring, #2195): a library whose storage is
\* unavailable (NAS unmounted, the mount point left as an empty folder) never
\* gets its photos flagged missing. Stated per photo: a file that is really on
\* the share is never detached by scan_missing_photos.
\*
\* scan_missing_photos (scan_jobs.py:931): library_root_problem once (952),
\* then a page-by-page tally of os.path.exists for every photo (975-981,
\* missing_files -> _on_disk), then too_many_missing (983), then
\* _detach_missing (994, 1003) which detaches what the tally found without
\* looking at the disk again. The share can drop and come back at any moment.
\*
\* Recheck = TRUE models the fix: before each detach, library_root_problem and
\* os.path.exists are asked again (one step, fails the job when unmounted).
EXTENDS Naturals, FiniteSets

CONSTANTS N, Floor, FracNum, FracDen, MaxFlaps, Recheck

VARIABLES mounted, onDisk, phase, checked, gone, detached, flaps, bad

vars == <<mounted, onDisk, phase, checked, gone, detached, flaps, bad>>

Photos == 1..N
Phases == {"guard", "tally", "decide", "detach", "done", "failed"}

TypeOK ==
  /\ mounted \in BOOLEAN
  /\ onDisk \in [Photos -> BOOLEAN]
  /\ phase \in Phases
  /\ checked \subseteq Photos
  /\ gone \subseteq Photos
  /\ detached \subseteq Photos
  /\ flaps \in 0..MaxFlaps
  /\ bad \in BOOLEAN

\* What os.path.exists(file.path) answers.
Exists(p) == mounted /\ onDisk[p]

Init ==
  /\ mounted = TRUE
  /\ onDisk \in [Photos -> BOOLEAN]
  /\ phase = "guard"
  /\ checked = {}
  /\ gone = {}
  /\ detached = {}
  /\ flaps = 0
  /\ bad = FALSE

Min(S) == CHOOSE x \in S : \A y \in S : x <= y

\* library_root_problem(user, user.scan_directory): an empty root while the
\* user has photos in it fails the job. Mounted, the root has entries.
Guard ==
  /\ phase = "guard"
  /\ phase' = IF mounted THEN "tally" ELSE "failed"
  /\ UNCHANGED <<mounted, onDisk, checked, gone, detached, flaps, bad>>

\* _MissingTally.check for the next photo in image_hash order.
Tally ==
  /\ phase = "tally"
  /\ checked # Photos
  /\ LET p == Min(Photos \ checked) IN
       /\ checked' = checked \cup {p}
       /\ gone' = IF Exists(p) THEN gone ELSE gone \cup {p}
  /\ UNCHANGED <<mounted, onDisk, phase, detached, flaps, bad>>

\* too_many_missing: refuse when more than Floor and more than Frac * N.
TooMany == Cardinality(gone) > Floor /\ Cardinality(gone) * FracDen > FracNum * N

Decide ==
  /\ phase = "tally"
  /\ checked = Photos
  /\ phase' = IF TooMany THEN "failed" ELSE "detach"
  /\ UNCHANGED <<mounted, onDisk, checked, gone, detached, flaps, bad>>

\* _detach_missing -> detach_missing_files(photo, files): one photo per step.
\* Current code writes the detach with no look at the disk; with Recheck the
\* root and the file are asked again first.
DetachOne(p) ==
  IF Recheck /\ ~mounted
  THEN /\ phase' = "failed"
       /\ UNCHANGED <<gone, detached, bad>>
  ELSE IF Recheck /\ Exists(p)
  THEN /\ gone' = gone \ {p}
       /\ UNCHANGED <<phase, detached, bad>>
  ELSE /\ detached' = detached \cup {p}
       /\ bad' = (bad \/ onDisk[p])
       /\ UNCHANGED <<phase, gone>>

Detach ==
  /\ phase = "detach"
  /\ IF gone \ detached = {}
     THEN /\ phase' = "done"
          /\ UNCHANGED <<gone, detached, bad>>
     ELSE DetachOne(Min(gone \ detached))
  /\ UNCHANGED <<mounted, onDisk, checked, flaps>>

\* The share drops or comes back (bounded number of changes).
Flap ==
  /\ flaps < MaxFlaps
  /\ phase \notin {"done", "failed"}
  /\ mounted' = ~mounted
  /\ flaps' = flaps + 1
  /\ UNCHANGED <<onDisk, phase, checked, gone, detached, bad>>

Finished == phase \in {"done", "failed"} /\ UNCHANGED vars

Next == Guard \/ Tally \/ Decide \/ Detach \/ Flap \/ Finished

Spec == Init /\ [][Next]_vars

NoFalseMissing == ~bad
====
