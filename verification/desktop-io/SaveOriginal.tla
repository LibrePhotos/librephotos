---------------------------- MODULE SaveOriginal ----------------------------
(* Download of a server photo's original to a path the user picked
   (src-tauri/src/server/download.rs Server::save_original), against an account
   switch or sign-out while the bytes arrive, a lost connection, a failed rename, a
   failed remove of the part file, a quit and a new start of the app.
   The request names the account that asked (A). The body arrives in Chunks parts.
   All downloads go to one target; part files of other targets are out of scope.
   Direct: the parts are written straight into the target; the code writes them to a
     hidden part file next to it and renames that over the target at the end.
   CheckEachChunk: is_account is checked before each part is written.
   CheckAtCommit: is_account is checked once more before the rename starts. The check
     and the rename are separate steps, so a switch can land between them.
   Sweep: once the server answered, sweep_stale_parts removes the part files of this
     target that an earlier run of the app (another pid) left at least 10 minutes ago.
     A part left by the running app, or one that is not old yet, stays.
   Leftover parts are kept in left as [run, old]; Restart starts a new run (pid) and
   Age makes a leftover part old.
   Promise: the target holds its old content or the whole original (TargetWhole); no
     part is written and no rename starts while another account or none is signed in
     (SavedForAsker); the download's own part file is gone when it ends (NoPartLeft);
     an old part of an earlier run never survives a successful start (OldPartsSwept). *)
EXTENDS Integers

CONSTANTS Direct, CheckEachChunk, CheckAtCommit, Sweep, Chunks, MaxSwitch, MaxRuns

Accounts == {"A", "B", "none"}
Parts == [run : 1..MaxRuns, old : BOOLEAN]

VARIABLES signedIn, switches, phase, got, part, run, left, survived, target, startedAs, wroteAs

vars == <<signedIn, switches, phase, got, part, run, left, survived, target, startedAs, wroteAs>>

Init ==
  /\ signedIn = "A" /\ switches = 0
  /\ phase = "idle" /\ got = 0 /\ part = 0
  /\ run = 1 /\ left = {} /\ survived = FALSE
  /\ target = "old" /\ startedAs = "none" /\ wroteAs = {}

Switch ==
  /\ switches < MaxSwitch
  /\ signedIn' \in Accounts \ {signedIn}
  /\ switches' = switches + 1
  /\ UNCHANGED <<phase, got, part, run, left, survived, target, startedAs, wroteAs>>

Stale(p) == p.old /\ p.run # run

Start ==
  /\ phase = "idle"
  /\ \/ /\ signedIn = "A"
        /\ phase' = "writing"
        /\ left' = IF Sweep THEN {p \in left : ~Stale(p)} ELSE left
        /\ survived' = \E p \in left' : Stale(p)
     \/ /\ phase' = "failed"
        /\ UNCHANGED <<left, survived>>
  /\ UNCHANGED <<signedIn, switches, got, part, run, target, startedAs, wroteAs>>

Write ==
  /\ phase = "writing" /\ got < Chunks
  /\ IF CheckEachChunk /\ signedIn # "A"
       THEN /\ phase' = "failing"
            /\ UNCHANGED <<got, part, target, wroteAs>>
       ELSE /\ got' = got + 1
            /\ wroteAs' = wroteAs \cup {signedIn}
            /\ IF Direct THEN target' = "partial" /\ part' = part
                         ELSE part' = got + 1 /\ target' = target
            /\ phase' = phase
  /\ UNCHANGED <<signedIn, switches, run, left, survived, startedAs>>

Lost ==
  /\ phase = "writing"
  /\ phase' = "failing"
  /\ UNCHANGED <<signedIn, switches, got, part, run, left, survived, target, startedAs, wroteAs>>

CheckCommit ==
  /\ phase = "writing" /\ got = Chunks
  /\ IF CheckAtCommit /\ signedIn # "A"
       THEN phase' = "failing" /\ UNCHANGED startedAs
       ELSE phase' = "renaming" /\ startedAs' = signedIn
  /\ UNCHANGED <<signedIn, switches, got, part, run, left, survived, target, wroteAs>>

Rename ==
  /\ phase = "renaming"
  /\ phase' = "done" /\ part' = 0 /\ target' = "full"
  /\ UNCHANGED <<signedIn, switches, got, run, left, survived, startedAs, wroteAs>>

RenameFails ==
  /\ phase = "renaming"
  /\ phase' = "failing"
  /\ UNCHANGED <<signedIn, switches, got, part, run, left, survived, target, startedAs, wroteAs>>

Leave == IF part > 0 THEN left \cup {[run |-> run, old |-> FALSE]} ELSE left

Remove ==
  /\ phase = "failing"
  /\ phase' = "failed" /\ part' = 0
  /\ \/ left' = left
     \/ part > 0 /\ left' = Leave
  /\ UNCHANGED <<signedIn, switches, got, run, survived, target, startedAs, wroteAs>>

Quit ==
  /\ phase \in {"writing", "failing", "renaming"}
  /\ phase' = "quit" /\ part' = 0 /\ left' = Leave
  /\ UNCHANGED <<signedIn, switches, got, run, survived, target, startedAs, wroteAs>>

Restart ==
  /\ phase \in {"idle", "done", "failed", "quit"}
  /\ run < MaxRuns
  /\ run' = run + 1 /\ phase' = "idle" /\ got' = 0
  /\ UNCHANGED <<signedIn, switches, part, left, survived, target, startedAs, wroteAs>>

Age ==
  /\ \E p \in left : ~p.old /\ left' = (left \ {p}) \cup {[p EXCEPT !.old = TRUE]}
  /\ UNCHANGED <<signedIn, switches, phase, got, part, run, survived, target, startedAs, wroteAs>>

Again ==
  /\ phase \in {"done", "failed"}
  /\ phase' = "idle" /\ got' = 0
  /\ UNCHANGED <<signedIn, switches, part, run, left, survived, target, startedAs, wroteAs>>

Next == Switch \/ Start \/ Write \/ Lost \/ CheckCommit \/ Rename \/ RenameFails
        \/ Remove \/ Quit \/ Restart \/ Age \/ Again

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ signedIn \in Accounts /\ switches \in 0..MaxSwitch
  /\ phase \in {"idle", "writing", "failing", "renaming", "done", "failed", "quit"}
  /\ got \in 0..Chunks /\ part \in 0..Chunks
  /\ run \in 1..MaxRuns /\ left \subseteq Parts /\ survived \in BOOLEAN
  /\ target \in {"old", "partial", "full"} /\ startedAs \in Accounts /\ wroteAs \subseteq Accounts

TargetWhole == phase \in {"idle", "done", "failed", "quit"} => target \in {"old", "full"}

SavedForAsker == /\ wroteAs \subseteq {"A"}
                 /\ target = "full" => startedAs = "A"

NoPartLeft == phase \in {"idle", "done", "failed", "quit"} => part = 0

OldPartsSwept == ~survived
=============================================================================
