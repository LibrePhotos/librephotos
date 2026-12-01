---------------------------- MODULE ImportPublish ----------------------------
(* First start of the packaged (MSIX) build: packaged::import::import_once copies
   settings.json and the library database from the installer build's folder into a
   staging folder (stage, the marker written last), then renames each file into the
   packaged folder (publish: settings.json, library db, marker, then removes staging).
   A start skips the import when has_data(root): any of marker, settings.json or the
   library db exists. The app can be killed at any step.
   Fix: import_once first finishes a publish whose staging folder holds a marker
     (finish_publish).
   AtomicMarker: the marker is written to <marker>.tmp, synced and renamed (write_marker);
     without it a kill while it is written leaves a torn marker ("torn").
   CheckMarker: only a marker that parses and names the files counts (staged_files); a
     torn one means the import is staged again. Without it a torn marker is published
     as an import of no files (FinishTorn).
   Promise: the import is applied once, and whole: the packaged folder ends with both
   files or the import is tried again.                                           *)
EXTENDS Naturals

CONSTANTS Fix, AtomicMarker, CheckMarker, MaxCrash

Files == <<"settings", "db", "marker">>

VARIABLES root, staging, pc, crashes, outcome

vars == <<root, staging, pc, crashes, outcome>>

Init == root = {} /\ staging = {} /\ pc = "start" /\ crashes = 0 /\ outcome = "none"

HasData == root \cap {"settings", "db", "marker"} # {}

Start ==
  /\ pc = "start"
  /\ IF Fix /\ "marker" \in staging
       THEN pc' = "publish" /\ UNCHANGED outcome
       ELSE IF Fix /\ ~CheckMarker /\ "torn" \in staging
         THEN pc' = "finishTorn" /\ UNCHANGED outcome
         ELSE IF HasData
           THEN pc' = "stopped" /\ outcome' = "HasData"
           ELSE pc' = "stage" /\ UNCHANGED outcome
  /\ UNCHANGED <<root, staging, crashes>>

\* stage(): clear staging, copy settings and db, settle and sync them, write the marker last.
Stage ==
  /\ pc = "stage"
  /\ \/ staging' = {"settings"}
     \/ staging' = {"settings", "db"}
     \/ ~AtomicMarker /\ staging' = {"settings", "db", "torn"}
     \/ staging' = {"settings", "db", "marker"}
  /\ pc' = IF "marker" \in staging' THEN "publish" ELSE "stage"
  /\ UNCHANGED <<root, crashes, outcome>>

\* publish(): one fs::rename per file, in this order.
Publish ==
  /\ pc = "publish"
  /\ \E i \in 1..3 :
       /\ Files[i] \in staging
       /\ \A j \in 1..(i - 1) : Files[j] \notin staging
       /\ staging' = staging \ {Files[i]}
       /\ root' = root \cup {Files[i]}
  /\ pc' = IF staging' = {} THEN "stopped" ELSE "publish"
  /\ outcome' = IF staging' = {} THEN "Imported" ELSE outcome
  /\ UNCHANGED crashes

\* finish_publish of an unreadable marker: no files, the torn marker renamed, staging removed.
FinishTorn ==
  /\ pc = "finishTorn"
  /\ root' = root \cup {"marker"}
  /\ staging' = {}
  /\ pc' = "stopped" /\ outcome' = "Imported"
  /\ UNCHANGED crashes

\* The app is killed; on the next start import_once runs again.
Crash ==
  /\ pc \in {"stage", "publish"} /\ crashes < MaxCrash
  /\ pc' = "start" /\ crashes' = crashes + 1
  /\ UNCHANGED <<root, staging, outcome>>

Next == Start \/ Stage \/ Publish \/ FinishTorn \/ Crash

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ root \subseteq {"settings", "db", "marker"}
  /\ staging \subseteq {"settings", "db", "marker", "torn"}

WholeOrRetried == pc = "stopped" => {"settings", "db"} \subseteq root
=============================================================================
