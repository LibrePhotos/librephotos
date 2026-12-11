------------------------------ MODULE BulkEdit ------------------------------
(* A bulk edit of the library's selection racing a single edit of the same *)
(* picture in the viewer, and another app that saves the picture.          *)
(* Code (apps/desktop/src/edits):                                          *)
(*  Start    photoEdits.ts inPhotoLane: with Lane the save starts only     *)
(*           after every earlier save of the same path finished; the bulk  *)
(*           edit (planPhotoEdit) then reads the current value and the     *)
(*           picture's and sidecar's mtimes (currentEditable: image_info + *)
(*           local edits) and plans its change from it (bulkEdits.ts       *)
(*           shiftPlan: the date + a delta). A bulk edit starts again only *)
(*           for the photos it left selected: failed or not started        *)
(*           (selection.ts leftToDo), never one it wrote                   *)
(*  WriteFile  writeMetadata -> write_metadata, whole under the file's     *)
(*           lock; with Guard the bulk edit passes the mtimes it read and  *)
(*           Rust refuses if they changed (files.rs write_unless_changed); *)
(*           each write stamps the field's generation (stampWrite)         *)
(*  FailFile Rust refuses (changed since read, unreadable sidecar): the    *)
(*           save throws, runBounded reports the picture as failed         *)
(*  WriteDb  setLocalAssetEdits (local_asset)                              *)
(*  Enqueue  queueServerEdit: outbox entry keyed by server, md5, user and  *)
(*           field, so the newest enqueue replaces a waiting one           *)
(*  FailSync setLocalAssetEdits or queueServerEdit throws after the write: *)
(*           PartialFailure, reported apart and not selected again         *)
(*  Resync   resyncLater -> finishSync in the lane; with GenCheck it sends *)
(*           only fields no later write stamped (unsupersededPart)         *)
(*  ExtSave  another app saves the picture's date                          *)
(* Values are dates modulo 3; the single edit sets 2, the bulk edit shifts *)
(* by +1. A writer that is waiting to resync does not start again itself.  *)
EXTENDS Naturals
CONSTANTS Lane, Ext, MaxSingle, Guard, GenCheck, RetryWritten

Writers == {"single", "bulk"}
Vals == 0..2
Pcs == {"idle", "file", "db", "outbox", "done", "failed", "unsynced"}

VARIABLES file, db, outbox, pc, want, read, runs, last, stale, extDone,
          ver, readVer, gen, sgen, at, shifts
vars == <<file, db, outbox, pc, want, read, runs, last, stale, extDone,
          ver, readVer, gen, sgen, at, shifts>>

TypeOK == /\ file \in Vals /\ db \in Vals /\ outbox \in Vals
          /\ pc \in [Writers -> Pcs] /\ want \in [Writers -> Vals] /\ read \in Vals
          /\ runs \in 0..MaxSingle /\ last \in Writers \cup {"ext", "none"}
          /\ stale \in BOOLEAN /\ extDone \in BOOLEAN
          /\ ver \in Nat /\ readVer \in Nat /\ gen \in Nat
          /\ sgen \in [Writers -> Nat] /\ at \in [Writers -> {"db", "outbox"}]
          /\ shifts \in 0..2

Init == /\ file = 0 /\ db = 0 /\ outbox = 0
        /\ pc = [w \in Writers |-> "idle"] /\ want = [w \in Writers |-> 0]
        /\ read = 0 /\ runs = 0 /\ last = "none" /\ stale = FALSE /\ extDone = FALSE
        /\ ver = 0 /\ readVer = 0 /\ gen = 0 /\ sgen = [w \in Writers |-> 0]
        /\ at = [w \in Writers |-> "db"] /\ shifts = 0

Saving(w) == pc[w] \in {"file", "db", "outbox"}

Startable(w) ==
  IF w = "single"
  THEN pc[w] \in {"idle", "done", "failed"} /\ runs < MaxSingle
  ELSE /\ shifts < 2
       /\ pc[w] \in (IF RetryWritten THEN {"idle", "failed", "done", "unsynced"} ELSE {"idle", "failed"})

Start(w) == /\ Startable(w)
            /\ Lane => \A v \in Writers \ {w} : ~Saving(v)
            /\ IF w = "bulk"
               THEN /\ read' = file
                    /\ readVer' = ver
                    /\ want' = [want EXCEPT ![w] = (file + 1) % 3]
                    /\ UNCHANGED runs
               ELSE /\ want' = [want EXCEPT ![w] = 2]
                    /\ runs' = runs + 1
                    /\ UNCHANGED <<read, readVer>>
            /\ pc' = [pc EXCEPT ![w] = "file"]
            /\ UNCHANGED <<file, db, outbox, last, stale, extDone, ver, gen, sgen, at, shifts>>

WriteFile(w) == /\ pc[w] = "file"
                /\ (Guard /\ w = "bulk") => ver = readVer
                /\ file' = want[w]
                /\ last' = w
                /\ stale' = (stale \/ (w = "bulk" /\ file # read))
                /\ ver' = ver + 1
                /\ gen' = gen + 1
                /\ sgen' = [sgen EXCEPT ![w] = gen + 1]
                /\ shifts' = IF w = "bulk" THEN shifts + 1 ELSE shifts
                /\ pc' = [pc EXCEPT ![w] = "db"]
                /\ UNCHANGED <<db, outbox, want, read, runs, extDone, readVer, at>>

FailFile(w) == /\ pc[w] = "file"
               /\ pc' = [pc EXCEPT ![w] = "failed"]
               /\ UNCHANGED <<file, db, outbox, want, read, runs, last, stale, extDone,
                              ver, readVer, gen, sgen, at, shifts>>

WriteDb(w) == /\ pc[w] = "db"
              /\ db' = want[w]
              /\ pc' = [pc EXCEPT ![w] = "outbox"]
              /\ UNCHANGED <<file, outbox, want, read, runs, last, stale, extDone,
                             ver, readVer, gen, sgen, at, shifts>>

Enqueue(w) == /\ pc[w] = "outbox"
              /\ outbox' = want[w]
              /\ pc' = [pc EXCEPT ![w] = "done"]
              /\ UNCHANGED <<file, db, want, read, runs, last, stale, extDone,
                             ver, readVer, gen, sgen, at, shifts>>

FailSync(w) == /\ pc[w] \in {"db", "outbox"}
               /\ at' = [at EXCEPT ![w] = pc[w]]
               /\ pc' = [pc EXCEPT ![w] = "unsynced"]
               /\ UNCHANGED <<file, db, outbox, want, read, runs, last, stale, extDone,
                              ver, readVer, gen, sgen, shifts>>

Resync(w) == /\ pc[w] = "unsynced"
             /\ Lane => \A v \in Writers \ {w} : ~Saving(v)
             /\ pc' = [pc EXCEPT ![w] = IF GenCheck /\ sgen[w] # gen THEN "done" ELSE at[w]]
             /\ UNCHANGED <<file, db, outbox, want, read, runs, last, stale, extDone,
                            ver, readVer, gen, sgen, at, shifts>>

ExtSave == /\ Ext /\ ~extDone
           /\ \E v \in Vals : file' = v
           /\ ver' = ver + 1
           /\ last' = "ext" /\ extDone' = TRUE
           /\ UNCHANGED <<db, outbox, pc, want, read, runs, stale, readVer, gen, sgen, at, shifts>>

Next == \/ \E w \in Writers : \/ Start(w) \/ WriteFile(w) \/ FailFile(w) \/ WriteDb(w)
                              \/ Enqueue(w) \/ FailSync(w) \/ Resync(w)
        \/ ExtSave
Spec == Init /\ [][Next]_vars

Quiet == \A w \in Writers : pc[w] \notin {"file", "db", "outbox", "unsynced"}

(* When no save runs or waits to resync and the app saved the picture      *)
(* last, the file, the library and the change waiting for the server say   *)
(* the same.                                                               *)
Agree == (Quiet /\ last \in Writers) => (file = db /\ db = outbox)

(* A shift moves the date the picture has when it is written.             *)
NoStaleShift == ~stale

(* One bulk edit shifts a picture at most once, however often it is tried *)
(* again.                                                                  *)
NoDoubleShift == shifts <= 1
=============================================================================
