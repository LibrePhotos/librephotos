---------------------------- MODULE SaveOriginal ----------------------------
(* Download of a server photo's original to a path the user picked
   (src-tauri/src/server/download.rs Server::save_original), against an account
   switch or sign-out while the bytes arrive, a lost connection, a failed remove of
   the part file and a quit of the app.
   The request names the account that asked (A). The body arrives in Chunks parts.
   Direct: the parts are written straight into the target; the code writes them to a
     hidden part file next to it and renames that over the target at the end.
   CheckEachChunk: is_account is checked before each part is written.
   CheckAtCommit: is_account is checked once more before the rename starts. The check
     and the rename are separate steps, so a switch can land between them.
   Sweep: a later download into the same folder removes part files another run left.
   Promise: the target holds its old content or the whole original (TargetWhole); no
     part is written and no rename starts while another account or none is signed in
     (SavedForAsker); a part file outlives its download only when removing it failed
     or the app quit, and then only until a later download sweeps it (NoPartLeft).  *)
EXTENDS Integers

CONSTANTS Direct, CheckEachChunk, CheckAtCommit, Sweep, Chunks, MaxSwitch

Accounts == {"A", "B", "none"}

VARIABLES signedIn, switches, phase, got, part, stale, target, startedAs, wroteAs

vars == <<signedIn, switches, phase, got, part, stale, target, startedAs, wroteAs>>

Init ==
  /\ signedIn = "A" /\ switches = 0
  /\ phase = "idle" /\ got = 0 /\ part = 0 /\ stale = FALSE
  /\ target = "old" /\ startedAs = "none" /\ wroteAs = {}

Switch ==
  /\ switches < MaxSwitch
  /\ signedIn' \in Accounts \ {signedIn}
  /\ switches' = switches + 1
  /\ UNCHANGED <<phase, got, part, stale, target, startedAs, wroteAs>>

Start ==
  /\ phase = "idle"
  /\ phase' = IF signedIn = "A" THEN "writing" ELSE "failed"
  /\ stale' = IF Sweep THEN FALSE ELSE stale
  /\ UNCHANGED <<signedIn, switches, got, part, target, startedAs, wroteAs>>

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
  /\ UNCHANGED <<signedIn, switches, stale, startedAs>>

Lost ==
  /\ phase = "writing"
  /\ phase' = "failing"
  /\ UNCHANGED <<signedIn, switches, got, part, stale, target, startedAs, wroteAs>>

CheckCommit ==
  /\ phase = "writing" /\ got = Chunks
  /\ IF CheckAtCommit /\ signedIn # "A"
       THEN phase' = "failing" /\ UNCHANGED startedAs
       ELSE phase' = "renaming" /\ startedAs' = signedIn
  /\ UNCHANGED <<signedIn, switches, got, part, stale, target, wroteAs>>

Rename ==
  /\ phase = "renaming"
  /\ phase' = "done" /\ part' = 0 /\ target' = "full"
  /\ UNCHANGED <<signedIn, switches, got, stale, startedAs, wroteAs>>

RenameFails ==
  /\ phase = "renaming"
  /\ phase' = "failing"
  /\ UNCHANGED <<signedIn, switches, got, part, stale, target, startedAs, wroteAs>>

Remove ==
  /\ phase = "failing"
  /\ phase' = "failed"
  /\ \/ part' = 0 /\ stale' = stale
     \/ part > 0 /\ part' = 0 /\ stale' = TRUE
  /\ UNCHANGED <<signedIn, switches, got, target, startedAs, wroteAs>>

Quit ==
  /\ phase \in {"writing", "failing", "renaming"}
  /\ phase' = "quit" /\ part' = 0 /\ stale' = (stale \/ part > 0)
  /\ UNCHANGED <<signedIn, switches, got, target, startedAs, wroteAs>>

Again ==
  /\ phase \in {"done", "failed", "quit"}
  /\ phase' = "idle" /\ got' = 0
  /\ UNCHANGED <<signedIn, switches, part, stale, target, startedAs, wroteAs>>

Next == Switch \/ Start \/ Write \/ Lost \/ CheckCommit \/ Rename \/ RenameFails \/ Remove \/ Quit \/ Again

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ signedIn \in Accounts /\ switches \in 0..MaxSwitch
  /\ phase \in {"idle", "writing", "failing", "renaming", "done", "failed", "quit"}
  /\ got \in 0..Chunks /\ part \in 0..Chunks /\ stale \in BOOLEAN
  /\ target \in {"old", "partial", "full"} /\ startedAs \in Accounts /\ wroteAs \subseteq Accounts

TargetWhole == phase \in {"idle", "done", "failed", "quit"} => target \in {"old", "full"}

SavedForAsker == /\ wroteAs \subseteq {"A"}
                 /\ target = "full" => startedAs = "A"

NoPartLeft == phase \in {"idle", "done", "failed", "quit"} => part = 0

SweptBeforeWriting == phase = "writing" => ~stale
=============================================================================
