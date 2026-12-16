------------------------------ MODULE BulkEdit ------------------------------
(* A bulk edit of the library's selection racing a single edit in the      *)
(* viewer and another app, over one storage file (the sidecar, else the    *)
(* photo) that NPhotos selected photos share, as IMG_1.CR2 and IMG_1.JPG   *)
(* share IMG_1.xmp.                                                        *)
(* Code (apps/desktop/src/edits):                                          *)
(*  Pick     bulkEdits.ts bulkEdit -> photoEdits.ts planPhotoEdit, in the  *)
(*           lane of the photos' shared name (laneKey). It reads the value *)
(*           and the mtimes (currentEditable) and plans from them          *)
(*           (shiftPlan: the date + a delta). With Once a storage file     *)
(*           this run already wrote is not shifted again: the photo only  *)
(*           gets the written value in its library row and outbox, and    *)
(*           only if the file still has the mtime of that write. With      *)
(*           InFile every photo also keeps the details in its own file     *)
(*           (two JPEGs beside one sidecar, edits "into the file"): its    *)
(*           file gets the value already written, unless SkipOwn treats    *)
(*           the shared sidecar as enough                                  *)
(*  Reclaim  with Reclassify a photo that failed in a run that wrote its   *)
(*           storage file counts as done and gets the written value the    *)
(*           same way (bulkEdit after runBounded)                          *)
(*  NewRun   trying again: only the failed photos stay selected           *)
(*           (selection.ts leftToDo); with RetryWritten all of them        *)
(*  WriteFile  write_metadata -> write_unless_changed under the file lock; *)
(*           with Guard it refuses when the mtimes read changed; stamps    *)
(*           the field's generation (stampWrite)                           *)
(*  FailFile Rust refuses; the photo is reported as failed. With InFile a  *)
(*           photo whose shared sidecar the run already wrote is reported  *)
(*           as partly saved and gets the value in its row and outbox      *)
(*  WriteDb, Enqueue  setLocalAssetEdits, queueServerEdit (newest enqueue  *)
(*           of a key replaces a waiting one)                              *)
(*  FailSync either throws after the write: PartialFailure, not selected   *)
(*           again. A file without a known MD5 takes the same way at       *)
(*           "outbox": it waits for hashFor and then syncs (resyncAfter)   *)
(*  Resync   resyncLater -> resync in the lane: with FreshCheck it drops   *)
(*           the sync when the file's mtimes are not those of the app's    *)
(*           last write (changedElsewhere); with GenCheck it keeps only    *)
(*           fields no later write stamped (unsupersededPart)              *)
(*  GiveUp   the last try failed: the user is told (onLateSyncProblem);    *)
(*           told holds until a later save is sent in full                 *)
(*  ExtSave  another app saves the date; Rescan  the library reads the     *)
(*           file again after it changed (watcher + indexer)               *)
(* Values are dates modulo 3; the single edit sets 2, the bulk edit shifts *)
(* by +1. The rows and outbox entries of the photos that share the file    *)
(* are one value. A writer that waits to resync does not start again.      *)
EXTENDS Naturals, FiniteSets
CONSTANTS Lane, Ext, MaxSingle, Guard, GenCheck, RetryWritten, NPhotos, Once, Reclassify, FreshCheck, InFile, SkipOwn

Writers == {"single", "bulk"}
Photos == 1..NPhotos
Vals == 0..2
Pcs == {"idle", "file", "db", "outbox", "done", "failed", "unsynced", "gaveup"}

VARIABLES file, db, outbox, pc, want, read, runs, last, stale, extDone,
          ver, readVer, gen, sgen, at, shifts, appVer, rescanPending,
          todo, cur, failedRun, wroteRun, runVer, runVal, bulkRuns, told, ownFile, doneRun
vars == <<file, db, outbox, pc, want, read, runs, last, stale, extDone,
          ver, readVer, gen, sgen, at, shifts, appVer, rescanPending,
          todo, cur, failedRun, wroteRun, runVer, runVal, bulkRuns, told, ownFile, doneRun>>
bulkVars == <<todo, cur, failedRun, wroteRun, runVer, runVal, bulkRuns, ownFile, doneRun>>

TypeOK == /\ file \in Vals /\ db \in Vals /\ outbox \in Vals
          /\ pc \in [Writers -> Pcs] /\ want \in [Writers -> Vals] /\ read \in Vals
          /\ runs \in 0..MaxSingle /\ last \in Writers \cup {"ext", "none"}
          /\ stale \in BOOLEAN /\ extDone \in BOOLEAN
          /\ ver \in Nat /\ readVer \in Nat /\ gen \in Nat /\ appVer \in Nat
          /\ sgen \in [Writers -> Nat] /\ at \in [Writers -> {"db", "outbox"}]
          /\ shifts \in 0..2 /\ rescanPending \in BOOLEAN
          /\ todo \subseteq Photos /\ cur \in Photos /\ failedRun \subseteq Photos
          /\ wroteRun \in BOOLEAN /\ runVer \in Nat /\ runVal \in Vals /\ bulkRuns \in 1..2
          /\ told \in BOOLEAN /\ ownFile \subseteq Photos /\ doneRun \subseteq Photos

Init == /\ file = 0 /\ db = 0 /\ outbox = 0
        /\ pc = [w \in Writers |-> "idle"] /\ want = [w \in Writers |-> 0]
        /\ read = 0 /\ runs = 0 /\ last = "none" /\ stale = FALSE /\ extDone = FALSE
        /\ ver = 0 /\ readVer = 0 /\ gen = 0 /\ sgen = [w \in Writers |-> 0]
        /\ at = [w \in Writers |-> "db"] /\ shifts = 0 /\ appVer = 0 /\ rescanPending = FALSE
        /\ todo = Photos /\ cur = 1 /\ failedRun = {} /\ wroteRun = FALSE
        /\ runVer = 0 /\ runVal = 0 /\ bulkRuns = 1 /\ told = FALSE
        /\ ownFile = {} /\ doneRun = {}

Saving(w) == pc[w] \in {"file", "db", "outbox"}
LaneFree(w) == Lane => \A v \in Writers \ {w} : ~Saving(v)
Ready(w) == pc[w] \in {"idle", "done", "failed", "gaveup"}

Unchanged1 == UNCHANGED <<file, db, outbox, runs, last, stale, extDone, ver, gen, sgen, at,
                          shifts, appVer, rescanPending, told>>

StartSingle == /\ Ready("single") /\ runs < MaxSingle /\ LaneFree("single")
               /\ want' = [want EXCEPT !["single"] = 2]
               /\ pc' = [pc EXCEPT !["single"] = "file"]
               /\ runs' = runs + 1
               /\ UNCHANGED <<file, db, outbox, read, last, stale, extDone, ver, readVer, gen, sgen,
                              at, shifts, appVer, rescanPending>>
               /\ UNCHANGED bulkVars /\ UNCHANGED told

SyncWritten(p) == IF ver = runVer
                  THEN /\ want' = [want EXCEPT !["bulk"] = runVal]
                       /\ IF InFile /\ ~SkipOwn
                          THEN /\ pc' = [pc EXCEPT !["bulk"] = "file"]
                               /\ read' = file /\ readVer' = ver
                               /\ UNCHANGED doneRun
                          ELSE /\ pc' = [pc EXCEPT !["bulk"] = "db"]
                               /\ doneRun' = doneRun \cup {p}
                               /\ UNCHANGED <<read, readVer>>
                  ELSE /\ pc' = [pc EXCEPT !["bulk"] = "done"]
                       /\ UNCHANGED <<want, read, readVer, doneRun>>

Pick(p) == /\ Ready("bulk") /\ LaneFree("bulk") /\ p \in todo /\ shifts < 2
           /\ todo' = todo \ {p}
           /\ cur' = p
           /\ IF Once /\ wroteRun
              THEN SyncWritten(p)
              ELSE /\ read' = file
                   /\ readVer' = ver
                   /\ want' = [want EXCEPT !["bulk"] = (file + 1) % 3]
                   /\ pc' = [pc EXCEPT !["bulk"] = "file"]
                   /\ UNCHANGED doneRun
           /\ Unchanged1
           /\ UNCHANGED <<failedRun, wroteRun, runVer, runVal, bulkRuns, ownFile>>

Reclaim(p) == /\ Reclassify /\ wroteRun /\ todo = {} /\ p \in failedRun
              /\ Ready("bulk") /\ LaneFree("bulk")
              /\ failedRun' = failedRun \ {p}
              /\ cur' = p
              /\ SyncWritten(p)
              /\ Unchanged1
              /\ UNCHANGED <<todo, wroteRun, runVer, runVal, bulkRuns, ownFile>>

NextSet == IF RetryWritten THEN Photos ELSE failedRun

NewRun == /\ Ready("bulk") /\ todo = {} /\ bulkRuns < 2
          /\ (Reclassify /\ wroteRun) => failedRun = {}
          /\ NextSet # {}
          /\ todo' = NextSet
          /\ failedRun' = {}
          /\ wroteRun' = FALSE
          /\ bulkRuns' = bulkRuns + 1
          /\ Unchanged1
          /\ UNCHANGED <<pc, want, read, readVer, cur, runVer, runVal, ownFile, doneRun>>

WriteFile(w) == /\ pc[w] = "file"
                /\ (Guard /\ w = "bulk") => ver = readVer
                /\ file' = want[w]
                /\ last' = w
                /\ stale' = (stale \/ (w = "bulk" /\ file # read))
                /\ ver' = ver + 1
                /\ appVer' = ver + 1
                /\ gen' = gen + 1
                /\ sgen' = [sgen EXCEPT ![w] = gen + 1]
                /\ shifts' = IF w = "bulk" /\ want[w] # file THEN shifts + 1 ELSE shifts
                /\ pc' = [pc EXCEPT ![w] = "db"]
                /\ IF w = "bulk"
                   THEN /\ wroteRun' = TRUE /\ runVer' = ver + 1 /\ runVal' = want[w]
                        /\ ownFile' = ownFile \cup {cur} /\ doneRun' = doneRun \cup {cur}
                   ELSE UNCHANGED <<wroteRun, runVer, runVal, ownFile, doneRun>>
                /\ UNCHANGED <<db, outbox, want, read, runs, extDone, readVer, at, rescanPending,
                               todo, cur, failedRun, bulkRuns, told>>

FailFile(w) == /\ pc[w] = "file"
               /\ LET beside == w = "bulk" /\ InFile /\ wroteRun /\ ver = runVer
                  IN /\ pc' = [pc EXCEPT ![w] = IF beside THEN "db" ELSE "failed"]
                     /\ failedRun' = IF w = "bulk" /\ ~beside THEN failedRun \cup {cur} ELSE failedRun
               /\ Unchanged1
               /\ UNCHANGED <<want, read, readVer, todo, cur, wroteRun, runVer, runVal, bulkRuns, ownFile, doneRun>>

WriteDb(w) == /\ pc[w] = "db"
              /\ db' = want[w]
              /\ pc' = [pc EXCEPT ![w] = "outbox"]
              /\ UNCHANGED <<file, outbox, want, read, runs, last, stale, extDone, ver, readVer, gen,
                             sgen, at, shifts, appVer, rescanPending>>
              /\ UNCHANGED bulkVars /\ UNCHANGED told

Enqueue(w) == /\ pc[w] = "outbox"
              /\ outbox' = want[w]
              /\ pc' = [pc EXCEPT ![w] = "done"]
              /\ told' = FALSE
              /\ UNCHANGED <<file, db, want, read, runs, last, stale, extDone, ver, readVer, gen,
                             sgen, at, shifts, appVer, rescanPending>>
              /\ UNCHANGED bulkVars

FailSync(w) == /\ pc[w] \in {"db", "outbox"}
               /\ at' = [at EXCEPT ![w] = pc[w]]
               /\ pc' = [pc EXCEPT ![w] = "unsynced"]
               /\ UNCHANGED <<file, db, outbox, want, read, runs, last, stale, extDone, ver, readVer,
                              gen, sgen, shifts, appVer, rescanPending>>
               /\ UNCHANGED bulkVars /\ UNCHANGED told

Resync(w) == /\ pc[w] = "unsynced" /\ LaneFree(w)
             /\ pc' = [pc EXCEPT ![w] = IF FreshCheck /\ ver # appVer THEN "done"
                                         ELSE IF GenCheck /\ sgen[w] # gen THEN "done"
                                         ELSE at[w]]
             /\ UNCHANGED <<file, db, outbox, want, read, runs, last, stale, extDone, ver, readVer,
                            gen, sgen, at, shifts, appVer, rescanPending>>
             /\ UNCHANGED bulkVars /\ UNCHANGED told

GiveUp(w) == /\ pc[w] = "unsynced"
             /\ pc' = [pc EXCEPT ![w] = "gaveup"]
             /\ told' = TRUE
             /\ UNCHANGED <<file, db, outbox, want, read, runs, last, stale, extDone, ver, readVer,
                            gen, sgen, at, shifts, appVer, rescanPending>>
             /\ UNCHANGED bulkVars

ExtSave == /\ Ext /\ ~extDone
           /\ \E v \in Vals : file' = v
           /\ ver' = ver + 1
           /\ last' = "ext" /\ extDone' = TRUE /\ rescanPending' = TRUE
           /\ UNCHANGED <<db, outbox, pc, want, read, runs, stale, readVer, gen, sgen, at, shifts, appVer>>
           /\ UNCHANGED bulkVars /\ UNCHANGED told

Rescan == /\ rescanPending
          /\ \A w \in Writers : ~Saving(w)
          /\ db' = file
          /\ rescanPending' = FALSE
          /\ UNCHANGED <<file, outbox, pc, want, read, runs, last, stale, extDone, ver, readVer, gen,
                         sgen, at, shifts, appVer>>
          /\ UNCHANGED bulkVars /\ UNCHANGED told

Next == \/ StartSingle
        \/ \E p \in Photos : Pick(p) \/ Reclaim(p)
        \/ NewRun
        \/ \E w \in Writers : \/ WriteFile(w) \/ FailFile(w) \/ WriteDb(w) \/ Enqueue(w)
                              \/ FailSync(w) \/ Resync(w) \/ GiveUp(w)
        \/ ExtSave \/ Rescan
Spec == Init /\ [][Next]_vars

Quiet == \A w \in Writers : pc[w] \notin {"file", "db", "outbox", "unsynced"}

(* When no save runs or waits to resync, the app saved the file last and   *)
(* the user was not told a sync gave up, the file, the library and the     *)
(* change waiting for the server say the same.                             *)
Agree == (Quiet /\ last \in Writers /\ ~told) => (file = db /\ db = outbox)

(* When another app saved last and the library read the file again, no     *)
(* late write of the app puts an older value back into the library.        *)
LibraryFollowsFile == (Quiet /\ last = "ext" /\ ~rescanPending) => db = file

(* A shift moves the date the picture has when it is written.             *)
NoStaleShift == ~stale

(* A bulk edit shifts a storage file at most once, however many selected  *)
(* photos share it and however often it is tried again.                    *)
NoDoubleShift == shifts <= 1

(* A photo reported as done has the change in its own file too, when edits *)
(* are saved into the file.                                                *)
OwnFileWritten == InFile => doneRun \subseteq ownFile
=============================================================================
