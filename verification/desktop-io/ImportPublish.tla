---------------------------- MODULE ImportPublish ----------------------------
(* First start of the packaged (MSIX) build: packaged::import::import_once
   (src-tauri/src/packaged/import.rs:49) copies settings.json and the library
   database from the installer build's folder into a staging folder (stage, :77,
   marker written last), then renames each file into the packaged folder (publish,
   :121: settings.json, library db, marker, then removes staging).
   The next start skips the import when has_data(root) (:37): any of marker,
   settings.json or the library db exists. The app can be killed at any step.
   Promise: the import is applied once, and whole: the packaged folder ends with
   both files or the import is tried again.                                      *)
EXTENDS Naturals

CONSTANTS Fix, MaxCrash

Files == <<"settings", "db", "marker">>

VARIABLES root, staging, pc, crashes, outcome

vars == <<root, staging, pc, crashes, outcome>>

Init == root = {} /\ staging = {} /\ pc = "start" /\ crashes = 0 /\ outcome = "none"

HasData == root \cap {"settings", "db", "marker"} # {}

\* import_once: with Fix, finish_publish first finishes a publish whose staging holds the marker.
Start ==
  /\ pc = "start"
  /\ IF Fix /\ "marker" \in staging
       THEN pc' = "publish" /\ UNCHANGED outcome
       ELSE IF HasData
         THEN pc' = "stopped" /\ outcome' = "HasData"
         ELSE pc' = "stage" /\ UNCHANGED outcome
  /\ UNCHANGED <<root, staging, crashes>>

\* stage(): clear staging, copy settings and db, settle the db, write the marker last.
Stage ==
  /\ pc = "stage"
  /\ \/ staging' = {"settings"}
     \/ staging' = {"settings", "db"}
     \/ staging' = {"settings", "db", "marker"}
  /\ pc' = IF staging' = {"settings", "db", "marker"} THEN "publish" ELSE "stage"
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

\* The app is killed; on the next start import_once runs again.
Crash ==
  /\ pc \in {"stage", "publish"} /\ crashes < MaxCrash
  /\ pc' = "start" /\ crashes' = crashes + 1
  /\ UNCHANGED <<root, staging, outcome>>

Next == Start \/ Stage \/ Publish \/ Crash

Spec == Init /\ [][Next]_vars

TypeOK == root \subseteq {"settings", "db", "marker"} /\ staging \subseteq {"settings", "db", "marker"}

WholeOrRetried == pc = "stopped" => {"settings", "db"} \subseteq root
=============================================================================
