------------------------ MODULE ThumbnailPublishBusy ------------------------
(***************************************************************************)
(* publish_thumbnails (thumbnails/render.py) moves a photo's staged        *)
(* thumbnails over the published ones, file by file, inside a transaction  *)
(* that holds the Photo and Thumbnail row locks (on SQLite: the write lock *)
(* every other writer waits for). Another program may hold one of the      *)
(* files open: the web server sending it, a virus scanner, the indexer.    *)
(* On Windows a replace onto or from a file held open without delete       *)
(* sharing fails.                                                          *)
(*                                                                         *)
(* Early         a program has a file open when the publish starts.        *)
(* Open, Close   another program opens a file later (at most LateOpens     *)
(*               times) and lets it go. A program keeps a file open for at *)
(*               most Hold of the publisher's waits.                       *)
(* WaitFree      _wait_until_free, before the transaction: each file is    *)
(*               renamed onto itself, refused while it is held; a sleep    *)
(*               and another try, up to Retries tries after the first; out *)
(*               of tries, ThumbnailFileBusyError and nothing is replaced. *)
(* Replace       _replace_all, inside the transaction: os.replace of the   *)
(*               next file, tried once (WaitInLock: with the waits of      *)
(*               WaitFree, the first version of the fix). A refusal rolls  *)
(*               back.                                                     *)
(* Restore       _restore: the backup of each file already replaced goes   *)
(*               back, tried once; a held file leaves it mixed (an error). *)
(*                                                                         *)
(* Probe = FALSE /\ WaitInLock = FALSE is the code up to 1.8.0.            *)
(* Rollback = FALSE drops the restore of the files already replaced.       *)
(***************************************************************************)
EXTENDS Naturals

CONSTANTS Files, Retries, Hold, Early, LateOpens, Probe, WaitInLock, Rollback

VARIABLES final, pc, next, replaced, tries, held, heldFor, opens, sleptLocked

vars == <<final, pc, next, replaced, tries, held, heldFor, opens, sleptLocked>>

Nobody == 0

Locked == {"publishing", "restoring"}

TypeOK ==
  /\ final \in [1..Files -> {"old", "new"}]
  /\ pc \in {"waiting", "publishing", "restoring", "published", "busy", "failed", "mixed"}
  /\ next \in 1..(Files + 1)
  /\ replaced \subseteq 1..Files
  /\ tries \in 0..Retries
  /\ held \in 0..Files
  /\ heldFor \in 0..Hold
  /\ opens \in 0..LateOpens
  /\ sleptLocked \in Nat

Init ==
  /\ final = [f \in 1..Files |-> "old"]
  /\ pc = IF Probe THEN "waiting" ELSE "publishing"
  /\ next = 1
  /\ replaced = {}
  /\ tries = 0
  /\ held \in IF Early THEN 0..Files ELSE {Nobody}
  /\ heldFor = 0
  /\ opens = 0
  /\ sleptLocked = 0

Open(f) ==
  /\ pc \in {"waiting"} \cup Locked
  /\ held = Nobody
  /\ opens < LateOpens
  /\ held' = f
  /\ heldFor' = 0
  /\ opens' = opens + 1
  /\ UNCHANGED <<final, pc, next, replaced, tries, sleptLocked>>

Close ==
  /\ held # Nobody
  /\ held' = Nobody
  /\ heldFor' = 0
  /\ UNCHANGED <<final, pc, next, replaced, tries, opens, sleptLocked>>

Wait ==
  /\ tries' = tries + 1
  /\ sleptLocked' = IF pc \in Locked THEN sleptLocked + 1 ELSE sleptLocked
  /\ IF heldFor + 1 >= Hold
       THEN held' = Nobody /\ heldFor' = 0
       ELSE held' = held /\ heldFor' = heldFor + 1

WaitFree ==
  /\ pc = "waiting"
  /\ IF held = next
       THEN IF tries < Retries
              THEN Wait /\ UNCHANGED <<final, pc, next, replaced, opens>>
              ELSE /\ pc' = "busy"
                   /\ UNCHANGED <<final, next, replaced, tries, held, heldFor, opens, sleptLocked>>
       ELSE /\ next' = IF next = Files THEN 1 ELSE next + 1
            /\ pc' = IF next = Files THEN "publishing" ELSE "waiting"
            /\ tries' = 0
            /\ UNCHANGED <<final, replaced, held, heldFor, opens, sleptLocked>>

Replace ==
  /\ pc = "publishing"
  /\ IF held = next
       THEN IF WaitInLock /\ tries < Retries
              THEN Wait /\ UNCHANGED <<final, pc, next, replaced, opens>>
              ELSE /\ pc' = IF Rollback THEN "restoring" ELSE "failed"
                   /\ tries' = 0
                   /\ UNCHANGED <<final, next, replaced, held, heldFor, opens, sleptLocked>>
       ELSE /\ final' = [final EXCEPT ![next] = "new"]
            /\ replaced' = replaced \cup {next}
            /\ next' = next + 1
            /\ tries' = 0
            /\ pc' = IF next = Files THEN "published" ELSE "publishing"
            /\ UNCHANGED <<held, heldFor, opens, sleptLocked>>

Restore ==
  /\ pc = "restoring"
  /\ IF replaced = {}
       THEN /\ pc' = "failed"
            /\ UNCHANGED <<final, next, replaced, tries, held, heldFor, opens, sleptLocked>>
       ELSE LET f == CHOOSE g \in replaced : TRUE IN
            IF held = f
              THEN /\ pc' = "mixed"
                   /\ UNCHANGED <<final, next, replaced, tries, held, heldFor, opens, sleptLocked>>
              ELSE /\ final' = [final EXCEPT ![f] = "old"]
                   /\ replaced' = replaced \ {f}
                   /\ UNCHANGED <<pc, next, tries, held, heldFor, opens, sleptLocked>>

Publisher == WaitFree \/ Replace \/ Restore

Next ==
  \/ Publisher
  \/ \E f \in 1..Files : Open(f)
  \/ Close

Spec == Init /\ [][Next]_vars /\ WF_vars(Publisher)

AllOrNothing ==
  pc \in {"published", "busy", "failed"} =>
    \/ \A f \in 1..Files : final[f] = "new"
    \/ \A f \in 1..Files : final[f] = "old"

NoSleepUnderLock == sleptLocked = 0

Ends == <>(pc \in {"published", "busy", "failed", "mixed"})

PublishedThroughAShortHold == <>(pc = "published")
=============================================================================
