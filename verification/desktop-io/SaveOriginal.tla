---------------------------- MODULE SaveOriginal ----------------------------
(* Download of a server photo's original to a path the user picked
   (src-tauri/src/server/download.rs Server::save_original), against an account
   switch or sign-out while the bytes arrive, a lost connection and a full disk.
   The request names the account that asked (A). The body arrives in Chunks parts.
   Direct: the parts are written straight into the target; the code writes them to a
     hidden part file next to it and renames that over the target at the end.
   CheckEachChunk: is_account is checked before each part is written.
   CheckAtCommit: is_account is checked once more right before the rename.
   Promise: the target holds its old content or the whole original, asked for and
     committed while account A was signed in (TargetWhole, SavedForAsker), and no part
     file is left once the download ended (NoPartLeft).                          *)
EXTENDS Integers

CONSTANTS Direct, CheckEachChunk, CheckAtCommit, Chunks, MaxSwitch

Accounts == {"A", "B", "none"}

VARIABLES signedIn, switches, phase, got, part, target, committedAs

vars == <<signedIn, switches, phase, got, part, target, committedAs>>

Init ==
  /\ signedIn = "A" /\ switches = 0
  /\ phase = "idle" /\ got = 0 /\ part = 0
  /\ target = "old" /\ committedAs = "none"

Switch ==
  /\ switches < MaxSwitch
  /\ signedIn' \in Accounts \ {signedIn}
  /\ switches' = switches + 1
  /\ UNCHANGED <<phase, got, part, target, committedAs>>

Start ==
  /\ phase = "idle"
  /\ IF signedIn = "A" THEN phase' = "writing" ELSE phase' = "failed"
  /\ UNCHANGED <<signedIn, switches, got, part, target, committedAs>>

Write ==
  /\ phase = "writing" /\ got < Chunks
  /\ IF CheckEachChunk /\ signedIn # "A"
       THEN /\ phase' = "failed" /\ part' = 0
            /\ UNCHANGED <<got, target>>
       ELSE /\ got' = got + 1
            /\ IF Direct THEN target' = "partial" /\ part' = 0
                         ELSE part' = got + 1 /\ target' = target
            /\ phase' = phase
  /\ UNCHANGED <<signedIn, switches, committedAs>>

Lost ==
  /\ phase = "writing"
  /\ phase' = "failed" /\ part' = 0
  /\ UNCHANGED <<signedIn, switches, got, target, committedAs>>

Commit ==
  /\ phase = "writing" /\ got = Chunks
  /\ IF CheckAtCommit /\ signedIn # "A"
       THEN phase' = "failed" /\ part' = 0 /\ UNCHANGED <<target, committedAs>>
       ELSE /\ phase' = "done" /\ part' = 0
            /\ target' = "full" /\ committedAs' = signedIn
  /\ UNCHANGED <<signedIn, switches, got>>

Next == Switch \/ Start \/ Write \/ Lost \/ Commit

Spec == Init /\ [][Next]_vars

TypeOK ==
  /\ signedIn \in Accounts /\ switches \in 0..MaxSwitch
  /\ phase \in {"idle", "writing", "done", "failed"}
  /\ got \in 0..Chunks /\ part \in 0..Chunks
  /\ target \in {"old", "partial", "full"} /\ committedAs \in Accounts

TargetWhole == phase \in {"done", "failed"} => target \in {"old", "full"}

SavedForAsker == target = "full" => committedAs = "A"

NoPartLeft == phase \in {"done", "failed"} => part = 0
=============================================================================
