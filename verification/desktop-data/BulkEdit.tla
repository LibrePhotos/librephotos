------------------------------ MODULE BulkEdit ------------------------------
(* A bulk edit of the library's selection racing a single edit of the same *)
(* picture in the viewer, and another app that saves the picture.          *)
(* Code (apps/desktop/src/edits):                                          *)
(*  Start    photoEdits.ts inPhotoLane: with Lane the save starts only     *)
(*           after every earlier save of the same path finished; the bulk  *)
(*           edit (planPhotoEdit) then reads the current value             *)
(*           (currentEditable: image_info + local edits) and plans its     *)
(*           change from it (bulkEdits.ts shiftPlan: the date + a delta)   *)
(*  WriteFile  writeMetadata -> write_metadata, whole under the file's     *)
(*           lock (its inside is the WriteBack model); FailFile: Rust      *)
(*           refuses (file changed meanwhile, unreadable sidecar): the     *)
(*           save throws, runBounded reports the picture as failed        *)
(*  WriteDb  setLocalAssetEdits (local_asset)                              *)
(*  Enqueue  queueServerEdit: outbox entry keyed by server, md5, user and  *)
(*           field, so the newest enqueue replaces a waiting one           *)
(*  ExtSave  another app saves the picture's date                          *)
(* Values are dates modulo 3; the single edit sets 2, the bulk edit shifts *)
(* by +1.                                                                  *)
EXTENDS Naturals
CONSTANTS Lane, Ext, MaxSingle

Writers == {"single", "bulk"}
Vals == 0..2
Pcs == {"idle", "file", "db", "outbox", "done", "failed"}

VARIABLES file, db, outbox, pc, want, read, runs, last, stale, extDone
vars == <<file, db, outbox, pc, want, read, runs, last, stale, extDone>>

TypeOK == /\ file \in Vals /\ db \in Vals /\ outbox \in Vals
          /\ pc \in [Writers -> Pcs] /\ want \in [Writers -> Vals] /\ read \in Vals
          /\ runs \in 0..MaxSingle /\ last \in Writers \cup {"ext", "none"}
          /\ stale \in BOOLEAN /\ extDone \in BOOLEAN

Init == /\ file = 0 /\ db = 0 /\ outbox = 0
        /\ pc = [w \in Writers |-> "idle"] /\ want = [w \in Writers |-> 0]
        /\ read = 0 /\ runs = 0 /\ last = "none" /\ stale = FALSE /\ extDone = FALSE

Saving(w) == pc[w] \in {"file", "db", "outbox"}

Start(w) == /\ pc[w] \in {"idle", "done", "failed"}
            /\ IF w = "single" THEN runs < MaxSingle ELSE pc[w] = "idle"
            /\ Lane => \A v \in Writers \ {w} : ~Saving(v)
            /\ IF w = "bulk"
               THEN /\ read' = file
                    /\ want' = [want EXCEPT ![w] = (file + 1) % 3]
                    /\ UNCHANGED runs
               ELSE /\ want' = [want EXCEPT ![w] = 2]
                    /\ runs' = runs + 1
                    /\ UNCHANGED read
            /\ pc' = [pc EXCEPT ![w] = "file"]
            /\ UNCHANGED <<file, db, outbox, last, stale, extDone>>

WriteFile(w) == /\ pc[w] = "file"
                /\ file' = want[w]
                /\ last' = w
                /\ stale' = (stale \/ (w = "bulk" /\ file # read))
                /\ pc' = [pc EXCEPT ![w] = "db"]
                /\ UNCHANGED <<db, outbox, want, read, runs, extDone>>

FailFile(w) == /\ pc[w] = "file"
               /\ pc' = [pc EXCEPT ![w] = "failed"]
               /\ UNCHANGED <<file, db, outbox, want, read, runs, last, stale, extDone>>

WriteDb(w) == /\ pc[w] = "db"
              /\ db' = want[w]
              /\ pc' = [pc EXCEPT ![w] = "outbox"]
              /\ UNCHANGED <<file, outbox, want, read, runs, last, stale, extDone>>

Enqueue(w) == /\ pc[w] = "outbox"
              /\ outbox' = want[w]
              /\ pc' = [pc EXCEPT ![w] = "done"]
              /\ UNCHANGED <<file, db, want, read, runs, last, stale, extDone>>

ExtSave == /\ Ext /\ ~extDone
           /\ \E v \in Vals : file' = v
           /\ last' = "ext" /\ extDone' = TRUE
           /\ UNCHANGED <<db, outbox, pc, want, read, runs, stale>>

Next == \/ \E w \in Writers : Start(w) \/ WriteFile(w) \/ FailFile(w) \/ WriteDb(w) \/ Enqueue(w)
        \/ ExtSave
Spec == Init /\ [][Next]_vars

Quiet == \A w \in Writers : ~Saving(w)

(* When no save runs and the app saved the picture last, the file, the     *)
(* library and the change waiting for the server say the same.            *)
Agree == (Quiet /\ last \in Writers) => (file = db /\ db = outbox)

(* A shift moves the date the picture has when it is written.             *)
NoStaleShift == ~stale
=============================================================================
