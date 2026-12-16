----------------------------- MODULE RepairWalk -----------------------------
(***************************************************************************)
(* How the repair after a scan (directory_watcher/repair_jobs.py) walks    *)
(* the photos whose main file is a RAW file, while scans and the user add, *)
(* change and delete photos.                                               *)
(*                                                                         *)
(* Born(p)    a scan adds photo p, with a RAW main file.                   *)
(* Promote(p) p gets an image as its main file elsewhere.                  *)
(* Remove(p)  p is deleted elsewhere.                                      *)
(* Start      the job takes the ids and sets the progress target.          *)
(* Read       the job loads the next chunk of photos.                      *)
(* Visit(p)   the job promotes or merges p, or leaves it.                  *)
(* Count      the chunk is done and the progress moves.                    *)
(*                                                                         *)
(* Walk = "ids": a list of ids, read in chunks that load only the RAW     *)
(* photos still there. "whole": every photo loaded at once (1.8.0).        *)
(* "silent": chunks, but the progress never moves (1.8.0). "cursor": a     *)
(* cursor over the live table, which also returns photos added since.     *)
(***************************************************************************)
EXTENDS Naturals, FiniteSets

CONSTANTS Photos, Chunk, Walk

VARIABLES main, job, todo, held, chunk, target, done, visited

vars == <<main, job, todo, held, chunk, target, done, visited>>

Raw == {p \in Photos : main[p] = "raw"}

Init ==
  /\ main \in [Photos -> {"later", "raw", "image"}]
  /\ job = "idle" /\ todo = {} /\ held = {} /\ chunk = 0
  /\ target = 0 /\ done = 0 /\ visited = {}

Born(p) ==
  /\ main[p] = "later"
  /\ main' = [main EXCEPT ![p] = "raw"]
  /\ UNCHANGED <<job, todo, held, chunk, target, done, visited>>

Promote(p) ==
  /\ main[p] = "raw"
  /\ main' = [main EXCEPT ![p] = "image"]
  /\ UNCHANGED <<job, todo, held, chunk, target, done, visited>>

Remove(p) ==
  /\ main[p] \in {"raw", "image"}
  /\ main' = [main EXCEPT ![p] = "gone"]
  /\ UNCHANGED <<job, todo, held, chunk, target, done, visited>>

Start ==
  /\ job = "idle"
  /\ job' = "walking"
  /\ target' = Cardinality(Raw)
  /\ IF Walk = "whole"
       THEN todo' = {} /\ held' = Raw /\ chunk' = 0
       ELSE todo' = Raw /\ held' = {} /\ chunk' = 0
  /\ UNCHANGED <<main, done, visited>>

Source == IF Walk = "cursor" THEN Raw \ visited ELSE todo

Read ==
  /\ job = "walking" /\ held = {} /\ chunk = 0
  /\ \E c \in SUBSET Source :
       /\ c # {}
       /\ Cardinality(c) = Chunk \/ c = Source
       /\ Cardinality(c) <= Chunk
       /\ held' = {p \in c : main[p] = "raw"}
       /\ chunk' = Cardinality(c)
       /\ todo' = todo \ c
  /\ UNCHANGED <<main, job, target, done, visited>>

Visit(p) ==
  /\ job = "walking" /\ p \in held
  /\ held' = held \ {p}
  /\ visited' = visited \cup {p}
  /\ \E after \in IF main[p] = "raw" THEN {"raw", "image", "gone"} ELSE {main[p]} :
       main' = [main EXCEPT ![p] = after]
  /\ UNCHANGED <<job, todo, chunk, target, done>>

Count ==
  /\ job = "walking" /\ held = {} /\ chunk > 0
  /\ done' = IF Walk = "silent" THEN done ELSE done + chunk
  /\ chunk' = 0
  /\ UNCHANGED <<main, job, todo, held, target, visited>>

Finish ==
  /\ job = "walking" /\ held = {} /\ chunk = 0 /\ Source = {}
  /\ job' = "finished"
  /\ UNCHANGED <<main, todo, held, chunk, target, done, visited>>

Next ==
  \/ Start \/ Read \/ Count \/ Finish
  \/ \E p \in Photos : Born(p) \/ Promote(p) \/ Remove(p) \/ Visit(p)

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ main \in [Photos -> {"later", "raw", "image", "gone"}]
  /\ job \in {"idle", "walking", "finished"}
  /\ held \subseteq Photos /\ todo \subseteq Photos

Light == Cardinality(held) <= Chunk

Follows == Cardinality(visited) <= done + Chunk

Bounded == done <= target
=============================================================================
